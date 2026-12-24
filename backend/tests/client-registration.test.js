import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { Writable } from 'node:stream';
import sharp from 'sharp';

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
    CLOUDINARY_URL: 'cloudinary://test-key:test-secret@test-cloud',
    CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '',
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
        ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }),
        ...(user && {
          authorization: `Bearer ${jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
            subject: user.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
          })}`,
        }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });

    assert.equal((await request('/clients', 'POST', null, input)).status, 401);
    assert.equal((await request('/clients', 'POST', inactive, input)).status, 401);
    assert.equal((await request('/clients', 'POST', client, input)).status, 403);
    assert.equal((await request('/clients', 'POST', employee, { ...input, password: 'short' })).status, 422);

    const registration = await request('/clients', 'POST', employee, { ...input, roles: [adminRole.id] });
    assert.equal(registration.status, 201);
    const { client: created } = (await registration.json()).data;
    assert.match(created.clientId, /^CLI\d{2}[A-Z]{3}\d{2}$/);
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

    await t.test('only managers control directory photos and personal uploads stay independent', async (t) => {
      const { cloudinary } = await import('../src/config/cloudinary.js');
      const assets = new Set();
      let count = 0;
      t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => new Writable({
        write(chunk, _, done) {
          const id = options.folder + '/photo-' + (++count);
          assets.add(id);
          callback(null, { public_id: id, secure_url: 'https://example.invalid/' + id, bytes: chunk.length });
          done();
        },
      }));
      t.mock.method(cloudinary.uploader, 'destroy', async (id) => ({ result: assets.delete(id) ? 'ok' : 'not found' }));
      const png = await sharp({ create: { width: 700, height: 500, channels: 3, background: '#332277' } }).png().toBuffer();
      function photoForm(data, bytes = png) {
        const form = new FormData();
        if (data) form.append('profile', JSON.stringify(data));
        form.append(data ? 'profileImage' : 'file', new Blob([bytes], { type: 'image/png' }), 'portrait.png');
        return form;
      }
      const values = { ...input, email: 'portrait@example.invalid' };
      assert.equal((await request('/clients', 'POST', employee, photoForm(values))).status, 403);
      assert.equal((await request('/clients', 'POST', admin, photoForm(values, 'invalid image'))).status, 415);
      const response = await request('/clients', 'POST', admin, photoForm(values));
      assert.equal(response.status, 201);
      const account = (await response.json()).data.client;
      const endpoint = '/clients/' + account.id;
      const directory = async () => (await (await request('/clients', 'GET', admin)).json()).data.clients.find((row) => row.id === account.id);
      const personal = async () => (await (await request('/auth/me', 'GET', account)).json()).data.user.profileImage;
      const first = account.profileImage;
      assert.match(first.secureUrl, /client-photos/);
      assert.equal(await personal(), null);
      assert.equal((await request(endpoint, 'PATCH', employee, photoForm({}))).status, 403);
      assert.equal((await request('/clients/me', 'PATCH', account, { ...values, directoryPhoto: {} })).status, 422);
      assert.equal((await (await request('/clients/me', 'GET', account)).json()).data.client.profileImage, undefined);
      assert.equal((await request('/uploads/profile-image', 'POST', account, photoForm())).status, 201);
      const own = await personal();
      assert.deepEqual((await directory()).profileImage, first);
      assert.equal((await request(endpoint, 'PATCH', admin, photoForm({ email: admin.email }))).status, 409);
      assert.deepEqual((await directory()).profileImage, first);
      assert.equal(assets.size, 2);
      assert.equal((await request(endpoint, 'PATCH', admin, photoForm({ removeProfileImage: true }))).status, 422);
      assert.equal((await request(endpoint, 'PATCH', admin, photoForm({ phone: '01234' }))).status, 200);
      const edited = await directory();
      assert.equal(edited.phone, '01234');
      assert.notDeepEqual(edited.profileImage, first);
      assert.equal(assets.size, 2);
      assert.deepEqual(await personal(), own);
      assert.equal((await request(endpoint, 'PATCH', admin, { removeProfileImage: true })).status, 200);
      assert.equal((await directory()).profileImage, undefined);
      assert.deepEqual(assets, new Set([own.publicId]));
      assert.equal((await request(endpoint, 'PATCH', admin, photoForm({}))).status, 200);
      assert.equal((await request('/uploads/profile-image', 'DELETE', account)).status, 200);
      assert.equal(assets.size, 1);
      assert.ok((await directory()).profileImage.secureUrl);
      assert.equal((await request('/uploads/profile-image', 'POST', account, photoForm())).status, 201);
      assert.equal((await request(endpoint, 'DELETE', admin)).status, 200);
      assert.equal(assets.size, 0);
    });

    await t.test('registration dates migrate once, retain old logins, and keep linked records on the same accounts', async () => {
      const { migrateClientIds } = await import('../src/services/client-id-migration.service.js');
      const { Quote } = await import('../src/models/quote.model.js');
      const { Invoice } = await import('../src/models/invoice.model.js');
      const { clientIdBase } = await import('../src/services/client-id.service.js');
      assert.equal(clientIdBase(new Date('2026-12-23T18:30:00Z')), 'CLI24DEC26');
      assert.equal(clientIdBase(new Date('2026-09-02T18:29:59Z')), 'CLI02SEP26');
      const records = [];
      for (const [i, date] of ['2024-12-23T18:30:00Z', '2024-12-24T14:00:00Z'].entries()) {
        const user = await User.create({
          employeeId: 'CLI-000' + (i + 1), email: 'legacy-' + i + '@example.invalid', firstName: 'Old', lastName: 'Client',
          roles: [clientRole.id], passwordHash: record.passwordHash, createdAt: new Date(date),
        });
        await ClientDetails.create({ userId: user._id, name: 'Old Client', email: user.email, clientId: user.employeeId });
        records.push(user);
      }
      const link = { clientId: records[1]._id, clientCode: records[1].employeeId };
      await Quote.collection.insertOne({ ...link, quoteNumber: 'QUOTE-MIGRATION' });
      await Invoice.collection.insertOne({ ...link, invoiceNumber: 'INVOICE-MIGRATION' });
      const preview = { clients: 2, details: 2, quotes: 1, invoices: 1, suffixed: 1 };
      assert.deepEqual(await migrateClientIds(), preview);
      await assert.rejects(migrateClientIds({ apply: true, expected: 3 }), /count changed/);
      assert.deepEqual(await migrateClientIds({ apply: true, expected: 2 }), preview);
      assert.equal((await migrateClientIds()).clients, 0);
      const expected = ['CLI24DEC24', 'CLI24DEC24-02'];
      for (const [index, user] of records.entries()) {
        assert.equal((await ClientDetails.findOne({ userId: user._id })).clientId, expected[index]);
        for (const identifier of [user.employeeId, expected[index].toLowerCase(), user.email]) {
          const login = await request('/auth/login', 'POST', null, { identifier, password: input.password, loginType: 'client' });
          assert.equal(login.status, 200);
          const { data } = await login.json();
          assert.equal(data.user.id, user.id);
          assert.equal(data.user.clientId, expected[index]);
        }
      }
      for (const Model of [Quote, Invoice]) {
        const saved = await Model.findOne({ clientId: records[1]._id }).lean();
        assert.equal(saved.clientCode, expected[1]);
      }
      const list = (await (await request('/clients', 'GET', admin)).json()).data.clients;
      assert.equal(list.find(({ id }) => id === records[0].id).clientId, expected[0]);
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
