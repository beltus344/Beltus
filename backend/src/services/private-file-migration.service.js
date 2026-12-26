import mongoose from 'mongoose';
import { cloudinary, cloudinaryConfigured } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  checksum, downloadPrivateFile, fileCollections, queueFileCleanup, sweepFileCleanup, withPrivateFiles,
} from './private-file.service.js';

const rollout = () => mongoose.connection.db.collection('storage_rollout');
const deployment = () => ({ _id: 'private-files-v1', cloud: cloudinary.config().cloud_name });
const nonempty = { $type: 'binData', $ne: Buffer.alloc(0) };

export async function legacyFileCounts() {
  const counts = {};
  for (const [field, name] of Object.entries(fileCollections)) {
    counts[field] = await mongoose.connection.db.collection(name).countDocuments({ [field]: nonempty });
  }
  return counts;
}

// Never unset a value read before a concurrent change. A new or replaced file written by an
// older server is picked up on the next pass. Raw driver writes leave business timestamps alone.
async function migrateOne(collection, field, row, finalize) {
  const key = field + 'File';
  const bytes = row[field];
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new Error('Invalid source file');
  const previous = row[key];
  return withPrivateFiles(async (store) => {
    const ref = previous?.sha256 === checksum(bytes) ? previous : await store(field, bytes);
    const remote = await downloadPrivateFile(ref, field);
    if (!remote.equals(bytes)) throw new Error('Private file verification failed');
    const filter = { _id: row._id, [field]: bytes, [key]: previous ?? null };
    const update = { $set: { [key]: ref }, ...(finalize && { $unset: { [field]: '' } }) };
    const applied = await mongoose.connection.transaction(async (session) => {
      const result = await collection.updateOne(filter, update, { session });
      if (result.matchedCount && previous && previous.publicId !== ref.publicId) {
        await queueFileCleanup([previous.publicId], session);
      }
      return result.matchedCount;
    });
    return applied ? ref.publicId : null;
  });
}

async function migrateFiles(finalize) {
  const verified = {};
  const ids = [];
  for (const [field, name] of Object.entries(fileCollections)) {
    const collection = mongoose.connection.db.collection(name);
    const cursor = collection.find({ [field]: nonempty }, {
      projection: { [field]: 1, [field + 'File']: 1 }, promoteBuffers: true, batchSize: 8,
    });
    verified[field] = 0;
    for await (const row of cursor) {
      const id = await migrateOne(collection, field, row, finalize);
      if (!id) throw new Error('Record changed during file migration. Retry the migration.');
      ids.push(id);
      verified[field]++;
    }
  }
  return { verified, ids };
}

// Explicit staging is the only way to authorize a later production cutover in this database.
export async function stageLegacyFiles() {
  if (!cloudinaryConfigured) throw new Error('Storage is not configured');
  const current = await rollout().findOne({ _id: deployment()._id });
  if (current && current.cloud !== deployment().cloud) throw new Error('Storage environment mismatch');
  const { verified, ids } = await migrateFiles(false);
  if (ids.length) {
    await rollout().updateOne(deployment(), {
      $set: { pending: true, stagedAt: new Date() }, $unset: { workerReadyAt: 1, completedAt: 1 },
      $addToSet: { stagedIds: { $each: ids } },
    }, { upsert: true });
  }
  return verified;
}

// Only the upgraded production worker advertises readiness, with working storage credentials.
export async function reportFileWorkerReady() {
  if (env.NODE_ENV !== 'production' || !cloudinaryConfigured) return;
  const pending = { ...deployment(), pending: true };
  if (!await rollout().findOne(pending, { projection: { _id: 1 } })) return;
  const result = await cloudinary.api.ping({ timeout: 10_000 });
  if (result.status === 'ok') await rollout().updateOne(pending, { $set: { workerReadyAt: new Date() } });
}

export async function finishStagedFiles() {
  if (env.NODE_ENV !== 'production' || !cloudinaryConfigured) return;
  const state = await rollout().findOne({
    ...deployment(), pending: true, workerReadyAt: { $gte: new Date(Date.now() - 90_000) },
  });
  if (!state) return;
  const { verified } = await migrateFiles(true);
  if (Object.values(await legacyFileCounts()).some(Boolean)) throw new Error('Legacy files remain');
  await mongoose.connection.transaction(async (session) => {
    const result = await rollout().updateOne({ ...deployment(), pending: true, stagedAt: state.stagedAt }, {
      $set: { pending: false, completedAt: new Date() }, $unset: { stagedIds: 1, workerReadyAt: 1 },
    }, { session });
    // The earlier API may have deleted an account during rollout. Recheck each staged reference.
    if (result.modifiedCount) await queueFileCleanup(state.stagedIds, session);
  });
  logger.info('Private file migration verified and completed', { verified });
}

// Run independently of Redis so failed cleanups also recover on API-only installations.
export function startFileMaintenance() {
  let running;
  const run = () => {
    running ??= Promise.allSettled([finishStagedFiles(), sweepFileCleanup()]).then((results) => {
      if (results.some(({ status }) => status === 'rejected')) logger.warn('Private file maintenance deferred for retry.');
    }).finally(() => { running = undefined; });
  };
  const timer = setInterval(run, 60_000);
  timer.unref();
  run();
  return async () => {
    clearInterval(timer);
    await running;
  };
}
