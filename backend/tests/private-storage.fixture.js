import assert from 'node:assert/strict';
import { Writable } from 'node:stream';

export const storageEnv = {
  CLOUDINARY_URL: 'cloudinary://test-key:test-secret@test-cloud',
  CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '',
};

export async function privateStorage(t) {
  const { cloudinary } = await import('../src/config/cloudinary.js');
  const files = new Map();
  const network = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (!String(url).startsWith('https://api.cloudinary.com/')) return network(url, options);
    const { searchParams, pathname } = new URL(url);
    assert.match(pathname, /\/raw\/download$/);
    assert.equal(searchParams.get('type'), 'authenticated');
    assert.ok(searchParams.get('signature'));
    assert.ok(Number(searchParams.get('expires_at')) > Date.now() / 1000);
    const bytes = files.get(searchParams.get('public_id'));
    return bytes ? new Response(bytes) : new Response(null, { status: 404 });
  });
  t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => new Writable({
    write(chunk, _, done) {
      const { public_id, resource_type, type, overwrite } = options;
      assert.equal(resource_type, 'raw');
      assert.equal(type, 'authenticated');
      assert.equal(overwrite, false);
      assert.ok(!files.has(public_id));
      files.set(public_id, Buffer.from(chunk));
      callback(null, { public_id, resource_type, type, bytes: chunk.length });
      done();
    },
  }));
  t.mock.method(cloudinary.uploader, 'destroy', async (id, options) => {
    assert.equal(options.resource_type, 'raw');
    assert.equal(options.type, 'authenticated');
    return { result: files.delete(id) ? 'ok' : 'not found' };
  });
  return files;
}
