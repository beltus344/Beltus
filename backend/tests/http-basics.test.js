import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { requestContext } from '../src/middleware/request-context.js';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/beltuz_crm';
process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-with-more-than-32-characters';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-with-more-than-32-characters';
const { notFound } = await import('../src/middleware/error-handler.js');
const { uploadProfileImage } = await import('../src/services/cloudinary.service.js');
const { cloudinaryConfigured } = await import('../src/config/cloudinary.js');
const { User } = await import('../src/models/user.model.js');
const { Role } = await import('../src/models/role.model.js');

test('request context attaches a request id and response header', () => {
  const request = {};
  const headers = {};
  let continued = false;
  requestContext(request, { setHeader: (name, value) => { headers[name] = value; } }, () => { continued = true; });

  assert.match(request.id, /^[0-9a-f-]{36}$/i);
  assert.equal(headers['X-Request-Id'], request.id);
  assert.equal(continued, true);
});

test('unknown routes return a consistent not found envelope', () => {
  const request = { id: randomUUID() };
  let statusCode;
  let payload;
  notFound(request, {
    status(code) { statusCode = code; return this; },
    json(body) { payload = body; return this; },
  });

  assert.equal(statusCode, 404);
  assert.equal(payload.ok, false);
  assert.equal(payload.error.code, 'NOT_FOUND');
  assert.equal(payload.error.requestId, request.id);
});

test('Cloudinary uploads fail clearly when storage credentials are not configured', async () => {
  if (cloudinaryConfigured) return;
  await assert.rejects(uploadProfileImage(Buffer.from('not-an-image')), (error) => {
    assert.equal(error.code, 'FILE_STORAGE_UNAVAILABLE');
    assert.equal(error.statusCode, 503);
    return true;
  });
});

test('MongoDB user and role models validate without connecting to Atlas', async () => {
  const user = new User({ employeeId: 'EMP-0001', email: 'ADMIN@example.com', passwordHash: 'hashed-value', firstName: 'Admin', lastName: 'User' });
  const role = new Role({ name: 'Sales Manager', permissions: ['leads.read'] });

  await user.validate();
  assert.equal(user.email, 'admin@example.com');
  assert.equal(user.employeeId, 'EMP-0001');
  await role.validate();
});
