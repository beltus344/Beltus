import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

const mongoUri = process.env.PACKAGES_TEST_MONGO_URI;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) {
  throw new Error('Use a disposable loopback MongoDB server for this test.');
}

test('public catalogue reflects saved package changes and keeps management fields private', { skip: !mongoUri }, async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test', MONGODB_URI: mongoUri, REDIS_URL: '',
    JWT_ACCESS_SECRET: 'package-test-credentials-access-longer-than-32-characters',
    JWT_REFRESH_SECRET: 'package-test-credentials-refresh-longer-than-32-characters',
  });

  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { Role } = await import('../src/models/role.model.js');
  const { User } = await import('../src/models/user.model.js');
  await mongoose.connect(mongoUri, { dbName: `packages_test_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const base = `http://127.0.0.1:${server.address().port}/api/v1/packages`;
    async function publicPackages() {
      const response = await fetch(`${base}/public`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return (await response.json()).data.packages;
    }

    const role = await Role.create({ name: 'Admin', permissions: ['system.manage'] });
    const admin = await User.create({
      employeeId: 'TEST-PACKAGES', firstName: 'Package', lastName: 'Tester', email: 'packages@example.invalid', passwordHash: 'fixture', roles: [role.id],
    });
    const token = jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
      subject: admin.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
    });
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

    assert.deepEqual(await publicPackages(), []);
    assert.equal((await fetch(base)).status, 401);
    const adminList = await fetch(base, { headers });
    assert.equal(adminList.status, 200);
    const { packages } = (await adminList.json()).data;
    const existing = packages.find((plan) => plan.category === 'websites');
    assert.ok((await publicPackages()).some(({ _id, price }) => _id === existing._id && price === existing.price));

    for (const category of ['websites', 'Consulting Services']) {
      const newPackage = {
        category, name: 'Newly added package', price: '₹42,500', priceType: 'One-time',
        delivery: '14 days', features: ['Project planning'],
      };
      const response = await fetch(base, { method: 'POST', headers, body: JSON.stringify(newPackage) });
      assert.equal(response.status, 201);
      const { package: savedPackage } = (await response.json()).data;
      const published = (await publicPackages()).find(({ _id }) => _id === savedPackage._id);
      assert.ok(published);
      for (const [key, value] of Object.entries(newPackage)) {
        assert.deepEqual(published[key], value);
      }
    }

    const update = {
      category: 'Consulting Services', name: 'Updated package', price: '₹35,999',
      priceType: 'One-time', delivery: '12 days', features: ['Scope review'],
      termsAndConditions: 'Internal quote terms', taxRate: 5,
    };
    const recordUrl = `${base}/${existing._id}`;
    assert.equal((await fetch(recordUrl, { method: 'PATCH' })).status, 401);
    assert.equal((await fetch(recordUrl, { method: 'PATCH', headers, body: JSON.stringify(update) })).status, 200);

    const current = (await publicPackages()).find(({ _id }) => _id === existing._id);
    for (const key of ['category', 'name', 'price', 'priceType', 'delivery', 'features']) {
      assert.deepEqual(current[key], update[key]);
    }
    assert.equal(current.termsAndConditions, undefined);
    assert.equal(current.taxRate, undefined);
    assert.equal((await fetch(recordUrl, { method: 'DELETE', headers })).status, 200);
    assert.ok((await publicPackages()).every(({ _id }) => _id !== existing._id));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
