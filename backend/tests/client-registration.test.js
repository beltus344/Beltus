import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

const mongoUri = process.env.CLIENT_TEST_MONGO_URI;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) {
  throw new Error('Use a disposable loopback MongoDB server for this test.');
}

test('employees can register client logins while client management remains restricted', { skip: !mongoUri }, async (t) => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: mongoUri,
    JWT_ACCESS_SECRET: 'client-registration-test-secret-for-access',
    JWT_REFRESH_SECRET: 'client-registration-test-secret-for-refresh',
    FRONTEND_ORIGIN: 'http://localhost:3000',
    REDIS_URL: '',
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { User } = await import('../src/models/user.model.js');
  const { Role } = await import('../src/models/role.model.js');
  const { ClientDetails } = await import('../src/models/client-details.model.js');
  const { PasswordResetToken } = await import('../src/models/password-reset-token.model.js');
  const { RefreshSession } = await import('../src/models/refresh-session.model.js');

  await mongoose.connect(mongoUri, { dbName: `client_registration_test_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await Promise.all([User.init(), Role.init(), ClientDetails.init()]);
    const [adminRole, employeeRole, clientRole] = await Role.create([
      { name: 'Super Admin', permissions: ['clients.manage'] },
      { name: 'Employee' },
      { name: 'Client' },
    ]);
    const makeUser = (id, role, isActive = true) => User.create({
      employeeId: id, email: `${id}@example.invalid`, firstName: id,
      lastName: 'Fixture', passwordHash: 'fixture', roles: [role._id], isActive,
    });
    const [admin, employee, inactive, client] = await Promise.all([
      makeUser('ADMIN-TEST', adminRole), makeUser('EMP-TEST', employeeRole),
      makeUser('EMP-INACTIVE', employeeRole, false), makeUser('CLIENT-TEST', clientRole),
    ]);
    const input = {
      name: 'Client Fixture', company: 'Fixture Company', email: 'new-client@example.invalid',
      password: 'client-test-initial-password', phone: '+91 90000 12345', service: 'Web development', notes: 'Test registration',
    };
    const api = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = (path, method, user, body) => fetch(api + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(user && {
          authorization: `Bearer ${jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
            subject: user.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
          })}`,
        }),
      },
      body: JSON.stringify(body),
    });

    assert.equal((await request('/clients', 'POST', null, input)).status, 401);
    assert.equal((await request('/clients', 'POST', inactive, input)).status, 401);
    assert.equal((await request('/clients', 'POST', client, input)).status, 403);
    assert.equal((await request('/clients', 'POST', employee, { ...input, password: 'short' })).status, 422);

    const registration = await request('/clients', 'POST', employee, { ...input, roles: [adminRole.id] });
    assert.equal(registration.status, 201);
    const { client: created } = (await registration.json()).data;
    assert.match(created.clientId, /^CLI-\d+$/);
    assert.equal(created.password, undefined);
    assert.equal(created.passwordHash, undefined);
    const record = await User.findById(created.id).select('+passwordHash');
    assert.deepEqual(record.roles.map(String), [clientRole.id]);
    assert.notEqual(record.passwordHash, input.password);
    assert.equal((await ClientDetails.findOne({ userId: created.id })).details.company, input.company);

    const duplicate = await request('/clients', 'POST', employee, input);
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'CLIENT_EXISTS');
    assert.equal((await request('/clients', 'GET', employee)).status, 403);
    assert.equal((await request(`/clients/${created.id}`, 'PATCH', employee, { status: 'Inactive' })).status, 403);
    assert.equal((await request(`/clients/${created.id}`, 'DELETE', employee)).status, 403);
    assert.equal((await request('/clients/me', 'GET', employee)).status, 403);

    const logIn = await request('/auth/login', 'POST', null, {
      identifier: created.clientId, password: input.password, loginType: 'client',
    });
    assert.equal(logIn.status, 200);
    assert.equal((await logIn.json()).data.user.role, 'client');
    const list = await request('/clients', 'GET', admin);
    assert.equal(list.status, 200);
    assert.ok((await list.json()).data.clients.some(({ id }) => id === created.id));
    assert.equal((await request('/clients', 'POST', admin, { ...input, email: 'admin-created@example.invalid' })).status, 201);

    const path = `/clients/${created.id}`;
    const update = async (changes) => {
      const response = await request(path, 'PATCH', admin, changes);
      assert.equal(response.status, 200);
      return (await response.json()).data.client;
    };
    await t.test('deactivation blocks access and reactivation keeps both copies of the client profile', async () => {
      const profile = { company: input.company, phone: input.phone, service: input.service, notes: input.notes };
      const disabled = await update({ status: 'Inactive' });
      assert.equal((await request('/clients/me', 'GET', created)).status, 401);
      const enabled = await update({ status: 'Active' });
      assert.deepEqual(disabled, { ...created, status: 'Inactive' });
      assert.deepEqual(enabled, created);
      assert.deepEqual((await User.findById(created.id)).clientProfile, profile);
      assert.deepEqual((await ClientDetails.findOne({ userId: created.id })).details, profile);
      assert.equal((await request('/clients/me', 'GET', created)).status, 200);
    });

    await t.test('client and admin edits preserve a single name and fields omitted from the form', async () => {
      const edit = await request('/clients/me', 'PATCH', created, { name: 'Riya', company: 'Updated Company' });
      assert.equal(edit.status, 200);
      const expected = { ...created, name: 'Riya', company: 'Updated Company' };
      assert.deepEqual((await edit.json()).data.client, expected);
      const account = { userId: created.id };
      await PasswordResetToken.create({ ...account, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) });
      assert.equal((await request(path, 'PATCH', admin, { email: admin.email })).status, 409);
      assert.ok(await PasswordResetToken.exists(account));
      assert.equal((await request('/clients/me', 'PATCH', created, { ...expected, status: 'Inactive' })).status, 422);
      const email = 'edited-client@example.invalid';
      assert.deepEqual(await update({ email, notes: '' }), { ...expected, email, notes: '' });
      assert.equal(await PasswordResetToken.exists(account), null);
      const stored = await User.findById(created.id);
      assert.equal(stored.clientProfile.company, expected.company);
      assert.equal(stored.clientProfile.notes, '');
      const login = await request('/auth/login', 'POST', null, { identifier: email, password: input.password, loginType: 'client' });
      assert.equal(login.status, 200);
      assert.equal((await login.json()).data.user.name, expected.name);
      assert.equal((await ClientDetails.findOne({ userId: created.id })).email, email);
    });

    await t.test('replacing a client password retires earlier reset links and refresh sessions', async () => {
      const account = { userId: created.id };
      const credentials = { identifier: created.clientId, password: input.password, loginType: 'client' };
      assert.equal((await request('/auth/login', 'POST', null, credentials)).status, 200);
      await PasswordResetToken.create({ ...account, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) });
      const password = 'replacement-test-password';
      await update({ password });
      assert.equal(await PasswordResetToken.exists(account), null);
      assert.equal(await RefreshSession.exists({ ...account, revokedAt: null }), null);
      assert.equal((await request('/auth/login', 'POST', null, credentials)).status, 401);
      assert.equal((await request('/auth/login', 'POST', null, { ...credentials, password })).status, 200);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
