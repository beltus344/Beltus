import { privateStorage, storageEnv } from './private-storage.fixture.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { designationKey, pageLevels } from '../src/config/page-access.mjs';
import { permits, employeeOnly } from '../src/services/page-access.service.js';

test('designation grants match exact normalized titles and default to read access', () => {
  assert.equal(designationKey('  UI/UX   developer '), designationKey('UI/UX Developer'));
  assert.notEqual(designationKey('HR'), designationKey('HR Manager'));
  for (const [id, levels] of Object.entries(pageLevels)) {
    assert.equal(levels[0], 'view');
    assert.equal(permits({}, id, 'GET'), false);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal(permits({ [id]: 'view' }, id, method), false);
    }
  }
  assert.equal(employeeOnly([{ name: 'Employee' }, { name: 'Client' }]), false);
  assert.equal(employeeOnly([{ name: 'Employee' }, { name: 'Super Admin' }]), false);
});

const uri = process.env.EMPLOYEE_TEST_MONGO_URI;
test('a grant, level change, designation edit and revocation take effect on existing sessions', {
  skip: !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(uri || '') && 'Requires an isolated local MongoDB replica set',
}, async (t) => {
  Object.assign(process.env, {
    MONGODB_URI: uri, REDIS_URL: '', FRONTEND_ORIGIN: 'http://127.0.0.1:39874',
    ...storageEnv,
    JWT_ACCESS_SECRET: 'test-only-access-secret-for-page-permission-tests',
    JWT_REFRESH_SECRET: 'test-only-refresh-secret-for-page-permission-tests',
    BREVO_API_KEY: 'fixture-only', BREVO_SENDER_EMAIL: 'sender@example.invalid',
  });
  const { app } = await import('../src/app.js');
  const { Role } = await import('../src/models/role.model.js');
  const { User } = await import('../src/models/user.model.js');
  const { EmployeeDetails, EmployeeDesignation } = await import('../src/models/employee-details.model.js');
  const { ActivityLog } = await import('../src/models/activity-log.model.js');
  await privateStorage(t);
  await mongoose.connect(uri, { dbName: 'test_page_access_' + process.pid + '_' + Date.now() });
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  const roles = await Role.create(['Super Admin', 'Admin', 'Employee', 'Client'].map((name, i) => ({
    name, permissions: i === 0 ? ['employees.manage', 'clients.manage', 'system.manage'] : [],
  })));
  async function account(index, role, designation = 'Studio Lead', isActive = true) {
    const user = await User.create({
      employeeId: 'TEST-' + index, email: 'user' + index + '@example.invalid', passwordHash: 'fixture',
      firstName: 'Test', lastName: 'Person', roles: [roles[role]._id], isActive,
      employeeProfile: { designation },
    });
    const token = jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
      subject: user.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
    });
    async function request(path, status = 200, method = 'GET', body) {
      const response = await fetch(base + path, {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      assert.equal(response.status, status, method + ' ' + path + ' ' + (result.error?.message || ''));
      return result.data;
    }
    return { user, request };
  }
  const { request: admin } = await account(1, 0);
  const { request: limited } = await account(2, 1);
  const { request: staff, user } = await account(3, 2, 'Unrelated');
  const { request: client } = await account(4, 3);
  const { request: other, user: colleague } = await account(5, 2, 'Designer');
  const { request: suspended } = await account(6, 2, 'Studio Lead', false);
  const record = await EmployeeDetails.create({
    userId: user.id, employeeId: user.employeeId, email: user.email, name: 'Test Person',
    details: { designation: 'Studio   Lead' },
  });
  await EmployeeDesignation.create({ _id: 'archivist', name: 'Archivist' });
  const path = '/page-access';
  const policy = (revision, pages, share) => ({ designation: 'studio lead', revision, pages, share });
  for (const request of [staff, limited, client]) {
    await request(path, 403);
    await request(path, 403, 'PUT', policy(0, { employees: 'manage' }));
  }
  await suspended(path + '/me', 401);
  await staff('/employees', 403);
  const { designations } = await admin(path);
  assert.ok(designations.some(({ name }) => name === 'Archivist'));
  assert.ok(designations.some(({ name }) => name === 'Human Resources'));
  const entry = designations.find(({ name }) => name === 'Studio Lead');
  assert.equal(entry.active, 1);
  assert.equal(entry.count, 2);
  await admin(path, 422, 'PUT', policy(0, { permissions: 'manage' }));
  await admin(path, 422, 'PUT', policy(0, { blog: 'owner' }));
  await admin(path, 422, 'PUT', { ...policy(0, {}), designation: 'Unknown' });
  await admin(path, 409, 'PUT', policy(0, { contacts: 'view' }));
  const pages = Object.fromEntries(Object.keys(pageLevels).map((key) => [key, 'view']));
  await admin(path, 200, 'PUT', policy(0, pages, { contacts: [], tasks: [] }));
  await admin(path, 409, 'PUT', policy(0, {}));
  assert.deepEqual((await staff('/auth/me')).user.pageAccess, pages);
  assert.deepEqual((await staff(path + '/me')).pages, pages);
  assert.deepEqual((await client(path + '/me')).pages, {});
  await other('/employees', 403);
  const { employees } = await staff('/employees');
  assert.ok(employees.find((item) => item.id === user.id)?.protectedAccount);
  for (const endpoint of ['/blogs/admin', '/clients', '/projects', '/quotes', '/attendance/admin/overview',
    '/payroll/payslips', path + '/workspace', path + '/overview']) await staff(endpoint);
  for (const endpoint of ['/blogs', '/employees', '/payroll/payslips', '/uploads/blog-image', '/attendance/admin/corrections']) {
    await staff(endpoint, 403, 'POST', {});
  }
  await staff('/employees/' + colleague.id, 403, 'PATCH', { designation: 'Studio Lead' });
  await staff('/projects/assignees', 403);
  await staff('/clients/' + user.id, 403, 'PATCH', {});
  await staff('/packages/' + user.id, 403, 'DELETE');
  const workspace = path + '/workspace/contacts';
  const change = { revision: 1, rows: [] };
  await staff(workspace, 403, 'PUT', change);
  const manage = { employees: 'manage', contacts: 'manage', payroll: 'manage', leads: 'manage' };
  await admin(path, 200, 'PUT', policy(1, manage));
  await staff(path, 403, 'PUT', policy(2, {}));
  await staff('/blogs/admin', 403);
  await staff('/projects/assignees');
  assert.equal((await staff('/payroll/access')).page, 'manage');
  await staff('/payroll/settings', 403);
  const issue = {
    employee: colleague.id, period: '2026-04',
    structure: { basic: 100000, currency: 'INR', allowances: [], deductions: [], method: 'Bank transfer' },
  };
  await staff('/payroll/payslips', 403, 'POST', { ...issue, employee: user.id });
  const slip = await staff('/payroll/payslips', 200, 'POST', issue);
  const { items } = await staff('/payroll/payslips');
  assert.equal(items[0]._id, slip.id);
  assert.equal(items[0].snapshot.employeeId, colleague.employeeId);
  assert.equal(items[0].snapshot.payable, 100000);
  await other('/payroll/payslips', 403);
  await staff('/employees/' + user.id, 403, 'PATCH', { designation: 'Designer' });
  await staff('/employees/' + colleague.id, 403, 'PATCH', { designation: 'Studio Lead' });
  assert.equal((await staff(workspace, 200, 'PUT', change)).revision, 2);
  await staff(workspace, 409, 'PUT', change);
  assert.deepEqual(Object.keys(await staff(path + '/workspace')), ['contacts']);
  await EmployeeDetails.updateOne({ _id: record.id }, { $set: { 'details.designation': 'Designer' } });
  await staff('/employees', 403);
  await EmployeeDetails.updateOne({ _id: record.id }, { $set: { 'details.designation': 'STUDIO LEAD' } });
  await staff('/employees');
  await admin(path, 200, 'PUT', policy(2, {}));
  await staff('/employees', 403);
  await staff(path + '/workspace', 403);
  await staff('/payroll/payslips', 403);
  assert.deepEqual((await staff(path + '/me')).pages, {});
  assert.equal(await ActivityLog.countDocuments({ action: 'designation.access.updated' }), 3);
});
