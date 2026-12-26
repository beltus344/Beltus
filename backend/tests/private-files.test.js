import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { privateStorage, storageEnv } from './private-storage.fixture.js';

const uri = process.env.PRIVATE_FILES_TEST_MONGO_URI;
if (uri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=[a-zA-Z0-9-]+$/.test(uri)) {
  throw new Error('Use a disposable loopback replica set.');
}

test('private storage cutover, ownership, transaction rollback and retry', { skip: !uri }, async (t) => {
  Object.assign(process.env, {
    ...storageEnv, NODE_ENV: 'test', MONGODB_URI: uri, REDIS_URL: '',
    JWT_ACCESS_SECRET: 'private-files-test-only-access-secret',
    JWT_REFRESH_SECRET: 'private-files-test-only-refresh-secret',
  });
  const { default: mongoose } = await import('mongoose');
  const { env } = await import('../src/config/env.js');
  const { cloudinary } = await import('../src/config/cloudinary.js');
  const files = await privateStorage(t);
  t.mock.method(cloudinary.api, 'ping', async () => ({ status: 'ok' }));
  const { stageLegacyFiles, finishStagedFiles, reportFileWorkerReady, legacyFileCounts } =
    await import('../src/services/private-file-migration.service.js');
  const { fileCollections, withPrivateFiles, sweepFileCleanup, claimQualifications, stageQualification,
    queueFileCleanup, readFileBytes, cleanFiles } = await import('../src/services/private-file.service.js');
  const db = mongoose.connection;
  await mongoose.connect(uri, { dbName: 'private_files_test_' + randomUUID().replaceAll('-', '') });
  t.after(async () => {
    await db.dropDatabase();
    await mongoose.disconnect();
  });

  const fields = Object.keys(fileCollections);
  for (const field of fields) {
    await db.collection(fileCollections[field]).insertOne({ _id: field, [field]: Buffer.from('original-' + field) });
  }
  const record = (field) => db.collection(fileCollections[field]).findOne({ _id: field }, { promoteBuffers: true });
  await stageLegacyFiles();
  assert.equal(files.size, fields.length);
  await stageLegacyFiles();
  assert.equal(files.size, fields.length, 'staging twice must reuse verified content');
  await reportFileWorkerReady();
  env.NODE_ENV = 'production';
  await finishStagedFiles();
  assert.deepEqual(Object.values(await legacyFileCounts()), fields.map(() => 1), 'no production worker yet');
  await reportFileWorkerReady();
  const original = await record('checkInPhoto');
  const id = original.checkInPhotoFile.publicId;
  files.set(id, Buffer.from('tampered'));
  await assert.rejects(finishStagedFiles(), { code: 'FILE_DOWNLOAD_FAILED' });
  assert.deepEqual((await record('checkInPhoto')).checkInPhoto, original.checkInPhoto);
  files.set(id, original.checkInPhoto);
  const oldLetter = (await record('offerLetterPdf')).offerLetterPdfFile.publicId;
  await db.collection('employee_details').updateOne({ _id: 'offerLetterPdf' }, { $set: { offerLetterPdf: Buffer.from('reissued') } });
  await finishStagedFiles();
  await sweepFileCleanup();
  assert.ok(!files.has(oldLetter));
  assert.deepEqual(Object.values(await legacyFileCounts()), fields.map(() => 0));
  for (const field of fields) {
    const row = await record(field);
    assert.equal(row[field], undefined);
    assert.equal((await readFileBytes(row, field)).toString(), field === 'offerLetterPdf' ? 'reissued' : 'original-' + field);
  }
  const existing = files.size;
  await assert.rejects(withPrivateFiles(async (store) => {
    await store('content', Buffer.from('aborted'));
    throw new Error('write failed');
  }), /write failed/);
  assert.equal(files.size, existing);
  const abandoned = await stageQualification(Buffer.from('unsaved form'), 'admin');
  await db.collection('file_cleanup').updateOne({ _id: abandoned.publicId }, { $set: { due: new Date(0) } });
  await sweepFileCleanup();
  assert.ok(!files.has(abandoned.publicId));
  const pending = await stageQualification(Buffer.from('private'), 'admin');
  const rows = [{ documentPublicId: pending.publicId }];
  const attach = (owner) => db.transaction((session) => claimQualifications(rows, [], owner, session));
  await assert.rejects(attach('other'), { code: 'DOCUMENT_EXPIRED' });
  await attach('admin');
  await assert.rejects(attach('admin'), { code: 'DOCUMENT_EXPIRED' });
  await queueFileCleanup([pending.publicId]);
  const destroy = cloudinary.uploader.destroy;
  destroy.mock.mockImplementationOnce(async () => { throw new Error('temporary outage'); });
  assert.equal(await cleanFiles([pending.publicId]), false);
  assert.ok(files.has(pending.publicId));
  await db.collection('file_cleanup').updateOne({ _id: pending.publicId }, { $set: { due: new Date(0) } });
  await sweepFileCleanup();
  assert.equal(files.size, existing);
  assert.equal(await db.collection('file_cleanup').countDocuments(), 0);
});
