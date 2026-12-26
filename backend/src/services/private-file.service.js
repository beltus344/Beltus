import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { HttpError } from '../utils/http-error.js';
import { createPrivateDownloadUrl, deleteCloudinaryAsset, uploadPrivateDocument } from './cloudinary.service.js';

// Each generated ID is used for one immutable object, including separate thumbnail files.
export const fileCollections = {
  checkInPhoto: 'attendance_records',
  checkInThumbnail: 'attendance_records',
  offerLetterPdf: 'employee_details',
  previousSalarySlip: 'employee_details',
  content: 'employeeprevioussalaryslips',
  pdf: 'payrollitems',
  receipt: 'payrollentries',
};
const prefix = 'beltuz-crm/private-documents/';
const imageId = /^beltuz-crm\/(?:profile-images|employee-photos|client-photos)\/[\w.-]+$/;
const qualificationId = /^beltuz-crm\/private-documents\/(?:qualification\/)?[\w.-]+$/;
const cleanupSchema = new mongoose.Schema({
  _id: String, due: { type: Date, index: true }, uploader: String,
}, { versionKey: false, collection: 'file_cleanup' });
const Cleanup = mongoose.model('FileCleanup', cleanupSchema);

export const checksum = (data) => createHash('sha256').update(data).digest('hex');
export const hasFile = (record, field) => Boolean(record?.[field]?.length || record?.[field + 'File']?.publicId);

export async function downloadPrivateFile(ref, field) {
  if (!Object.hasOwn(fileCollections, field) || !ref?.publicId?.startsWith(prefix + field + '/')) {
    throw new HttpError(502, 'FILE_REFERENCE_INVALID', 'The stored file reference is invalid.');
  }
  const url = createPrivateDownloadUrl(ref.publicId, undefined, { expiresInSeconds: 90 });
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(25_000), redirect: 'error' });
    if (response.ok) {
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length === ref.bytes && checksum(bytes) === ref.sha256) return bytes;
    }
  } catch {
    // Never log the signed URL or forward a provider error to the browser or email worker.
  }
  throw new HttpError(502, 'FILE_DOWNLOAD_FAILED', 'Could not retrieve the verified private file. Try again.');
}

export async function readFileBytes(record, field) {
  // A pre-upgrade API can still replace a staged file. The legacy copy is authoritative until cutover.
  if (record?.[field]?.length) return Buffer.from(record[field]);
  const ref = record?.[field + 'File'];
  return ref ? downloadPrivateFile(ref, field) : null;
}

async function inUse(id) {
  const db = mongoose.connection;
  const exists = (collection, key) => db.collection(collection).findOne({ [key]: id }, { projection: { _id: 1 } });
  if (imageId.test(id)) {
    return await exists('users', 'profileImage.publicId') || await exists('employee_details', 'directoryPhoto.publicId')
      || await exists('client_details', 'directoryPhoto.publicId');
  }
  if (qualificationId.test(id)) {
    return await exists('employee_details', 'details.qualifications.documentPublicId')
      || await exists('users', 'employeeProfile.qualifications.documentPublicId');
  }
  const field = id.slice(prefix.length).split('/')[0];
  if (!id.startsWith(prefix) || !Object.hasOwn(fileCollections, field)
    || !/^[a-zA-Z]+\/[a-f0-9-]{36}$/.test(id.slice(prefix.length))) throw new Error('Unknown file namespace');
  return exists(fileCollections[field], field + 'File.publicId');
}

const unique = (ids) => [...new Set(ids.filter(Boolean))];

// Write deletion intent in the same transaction that removes the reference. A failed destroy
// or a process exit after commit leaves the job available to another API process.
export async function queueFileCleanup(ids, session) {
  const operations = unique(ids).map((_id) => ({
    updateOne: { filter: { _id }, update: { $set: { due: new Date() }, $unset: { uploader: 1 } }, upsert: true },
  }));
  if (operations.length) await Cleanup.bulkWrite(operations, { session, ordered: true });
}

async function cleanOne(_id) {
  const retry = new Date(Date.now() + 5 * 60_000);
  const job = await Cleanup.findOneAndUpdate({ _id, due: { $lte: new Date() } },
    { $set: { due: retry }, $unset: { uploader: 1 } }, { returnDocument: 'after' }).lean();
  if (!job) return true;
  if (!await inUse(_id)) {
    const options = imageId.test(_id) ? {} : { resourceType: 'raw', visibility: 'authenticated' };
    if (!await deleteCloudinaryAsset(_id, options)) return false;
  }
  await Cleanup.deleteOne({ _id, due: retry });
  return true;
}

export async function cleanFiles(ids) {
  const pending = unique(ids);
  let success = true;
  for (let i = 0; i < pending.length; i += 5) {
    const results = await Promise.allSettled(pending.slice(i, i + 5).map(cleanOne));
    if (results.some((result) => result.status === 'rejected' || !result.value)) success = false;
  }
  if (!success) logger.warn('Cloudinary file cleanup deferred for retry.');
  return success;
}

export async function sweepFileCleanup() {
  const jobs = await Cleanup.find({ due: { $lte: new Date() } }).sort({ due: 1 }).select('_id').limit(50).lean();
  return cleanFiles(jobs.map(({ _id }) => _id));
}

// Register before upload so failed writes and abandoned qualification forms have a bounded lifetime.
async function stage(field, buffer, uploader) {
  if (!Object.hasOwn(fileCollections, field) && field !== 'qualification') throw new Error('Unknown file type');
  const publicId = prefix + field + '/' + randomUUID();
  const due = new Date(Date.now() + (uploader ? 24 : 1) * 3600_000);
  await Cleanup.create({ _id: publicId, uploader, due });
  const ref = { publicId, bytes: buffer.length, sha256: checksum(buffer) };
  try {
    await uploadPrivateDocument(buffer, publicId);
  } catch (error) {
    // The provider may have committed the immutable upload before the response timed out.
    if (error.code !== 'FILE_STORAGE_CONNECTION_FAILED' || uploader) throw error;
    const restored = await downloadPrivateFile(ref, field).catch(() => null);
    if (!restored?.equals(buffer)) throw error;
  }
  return ref;
}

export async function withPrivateFiles(work) {
  const pending = [];
  const store = async (field, buffer) => {
    const ref = await stage(field, buffer);
    pending.push(ref.publicId);
    return ref;
  };
  try {
    return await work(store);
  } catch (error) {
    // A late commit can still attach the file. Let the delayed job check after the uncertainty clears.
    if (error.hasErrorLabel?.('UnknownTransactionCommitResult')) pending.length = 0;
    throw error;
  } finally {
    // Recheck ownership only after the outer transaction settled, including after transaction retries.
    // The original delayed jobs remain available if MongoDB goes offline.
    if (pending.length) {
      try {
        await Cleanup.updateMany({ _id: { $in: pending } }, { $set: { due: new Date() } });
        await cleanFiles(pending);
      } catch {
        logger.warn('Private upload reconciliation deferred.');
      }
    }
  }
}

export async function stageQualification(buffer, userId) {
  const { publicId, bytes } = await stage('qualification', buffer, String(userId));
  return { publicId, bytes, resourceType: 'raw' };
}

export const documentIds = (rows) => unique((rows || []).map((row) => row?.documentPublicId));

export async function abandonedUploads(userId, session) {
  const pending = await Cleanup.find({ uploader: String(userId) }).select('_id').session(session).lean();
  return pending.map((row) => row._id);
}

export async function claimQualifications(rows, previousIds, uploader, session) {
  const ids = documentIds(rows);
  for (const _id of ids) {
    if (previousIds.includes(_id)) continue;
    const claimed = qualificationId.test(_id) && await Cleanup.findOneAndDelete({
      _id, uploader: String(uploader), due: { $gt: new Date() },
    }, { session });
    if (!claimed) throw new HttpError(422, 'DOCUMENT_EXPIRED', 'Select the qualification document again before saving.');
  }
  return previousIds.filter((id) => !ids.includes(id) && qualificationId.test(id));
}
