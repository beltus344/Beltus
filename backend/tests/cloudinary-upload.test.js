import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import test from 'node:test';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/beltuz_crm';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-with-more-than-32-characters';
process.env.CLOUDINARY_URL = 'cloudinary://test-key:test-secret@test-cloud';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';

const { cloudinary } = await import('../src/config/cloudinary.js');
const { logger } = await import('../src/config/logger.js');
const { uploadBlogImage } = await import('../src/services/cloudinary.service.js');

test('blog uploads return the Cloudinary asset and use callback-only streaming', async (t) => {
  const image = Buffer.from('test image');
  const asset = { secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/sample.png', public_id: 'blogs/sample', format: 'png', bytes: image.length };
  t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => {
    assert.equal(options.disable_promises, true);
    assert.equal(options.folder, 'blogs');
    return new Writable({
      write(chunk, _encoding, done) {
        assert.deepEqual(chunk, image);
        callback(null, asset);
        done();
      },
    });
  });

  assert.deepEqual(await uploadBlogImage(image), { url: asset.secure_url, publicId: asset.public_id, format: 'png', bytes: image.length });
});

test('blog upload failures report a safe error and correlate it to the request', async (t) => {
  const cases = [
    [{ http_code: 401 }, 'FILE_STORAGE_AUTH_FAILED', 401, undefined],
    [{ http_code: 403 }, 'FILE_STORAGE_UPLOAD_DENIED', 403, undefined],
    [{ http_code: 499 }, 'FILE_STORAGE_CONNECTION_FAILED', 499, undefined],
    [{ code: 'ECONNRESET' }, 'FILE_STORAGE_CONNECTION_FAILED', undefined, 'ECONNRESET'],
    [{ http_code: 400, code: 'provider-specific-value' }, 'FILE_UPLOAD_FAILED', 400, undefined],
  ];

  for (const [failure, code, providerStatus, connectionCode] of cases) {
    await t.test(code, async (t) => {
      const warn = t.mock.method(logger, 'warn', () => {});
      t.mock.method(cloudinary.uploader, 'upload_stream', (_options, callback) => new Writable({
        write(_chunk, _encoding, done) {
          callback({ ...failure, message: 'Provider detail that must stay private' });
          done();
        },
      }));

      await assert.rejects(uploadBlogImage(Buffer.from('test image'), { requestId: 'test-request' }), (error) => {
        assert.equal(error.statusCode, 502);
        assert.equal(error.code, code);
        assert.doesNotMatch(error.message, /must stay private/);
        return true;
      });
      assert.deepEqual(warn.mock.calls[0].arguments, [
        'Cloudinary upload failed',
        { requestId: 'test-request', folder: 'blogs', providerStatus, connectionCode },
      ]);
    });
  }
});
