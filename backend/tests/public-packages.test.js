import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { generatePackageCatalogPdf } from '../src/services/package-catalog-pdf.service.js';

test('the package PDF keeps long plans together across pages and links each category', async () => {
  const plan = {
    name: 'Complete package', category: 'websites', price: '₹29,999', priceType: 'One-time', taxRate: 0,
    delivery: '20 days', minimumDuration: '6 months', support: '1 year', completionTime: '2 weeks',
    suitableFor: 'Business owners', reporting: 'Monthly', note: 'পরিষেবা ও সহায়তা', badge: 'Recommended',
    features: Array.from({ length: 40 }, (_, i) => `Feature ${i + 1} ${'W'.repeat(140)}`),
    benefits: Array.from({ length: 20 }, (_, i) => `Benefit ${i + 1}`),
    termsAndConditions: 'A'.repeat(5000),
  };
  const pdf = await generatePackageCatalogPdf([
    plan,
    { ...plan, category: 'Photography', name: 'Studio', features: ['Editing'], termsAndConditions: '' },
  ]);
  const source = pdf.toString('latin1');
  assert.ok(source.startsWith('%PDF-'));
  assert.ok(source.endsWith('%%EOF\n'));
  assert.ok(source.match(/\/Type \/Page\b/g).length > 3);
  for (const title of ['Contents', 'Website development', 'Complete package', 'Photography', 'Studio']) {
    assert.ok(source.includes(`/Title (${title})`));
  }
  assert.ok(source.includes('/D (category-1)'));
  assert.ok(source.includes('/D (contents)'));
});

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

    async function accountHeaders(name, permissions = []) {
      const role = await Role.create({ name, permissions });
      const user = await User.create({
        employeeId: `${name}-PACKAGES`, firstName: name, lastName: 'Tester', email: `${name}@example.invalid`,
        passwordHash: 'fixture', roles: [role.id],
      });
      const token = jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
        subject: user.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
      });
      return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    }
    const headers = await accountHeaders('Admin', ['system.manage']);
    const employeeHeaders = await accountHeaders('Employee');
    const clientHeaders = await accountHeaders('Client');

    assert.deepEqual(await publicPackages(), []);
    assert.equal((await fetch(base)).status, 401);
    const exportUrl = `${base}/export.pdf`;
    assert.equal((await fetch(exportUrl)).status, 401);
    assert.equal((await fetch(exportUrl, { headers: clientHeaders })).status, 403);
    const adminList = await fetch(base, { headers });
    assert.equal(adminList.status, 200);
    const { packages } = (await adminList.json()).data;
    const existing = packages.find((plan) => plan.category === 'websites');
    assert.ok((await publicPackages()).some(({ _id, price }) => _id === existing._id && price === existing.price));

    for (const [category, creator] of [['websites', headers], ['Consulting Services', employeeHeaders]]) {
      const newPackage = {
        category, name: 'Newly added package', price: '₹42,500', priceType: 'One-time',
        delivery: '14 days', features: ['Project planning'],
      };
      const response = await fetch(base, { method: 'POST', headers: creator, body: JSON.stringify(newPackage) });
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
    assert.equal((await fetch(recordUrl, { method: 'PATCH', headers: employeeHeaders, body: JSON.stringify(update) })).status, 403);
    assert.equal((await fetch(recordUrl, { method: 'DELETE', headers: employeeHeaders })).status, 403);
    const edited = await fetch(recordUrl, { method: 'PATCH', headers, body: JSON.stringify(update) });
    assert.equal(edited.status, 200);
    const { package: updatedPackage } = (await edited.json()).data;
    for (const [key, value] of Object.entries(update)) assert.deepEqual(updatedPackage[key], value);

    const current = (await publicPackages()).find(({ _id }) => _id === existing._id);
    for (const key of ['category', 'name', 'price', 'priceType', 'delivery', 'features']) {
      assert.deepEqual(current[key], update[key]);
    }
    assert.equal(current.termsAndConditions, undefined);
    assert.equal(current.taxRate, undefined);
    const savedPackages = await publicPackages();
    for (const staffHeaders of [headers, employeeHeaders]) {
      const exported = await fetch(exportUrl, { headers: staffHeaders });
      assert.equal(exported.status, 200);
      assert.equal(exported.headers.get('content-type'), 'application/pdf');
      assert.match(exported.headers.get('content-disposition'), /^attachment; filename=("?)Beltus-Packages\.pdf\1$/);
      assert.equal(exported.headers.get('cache-control'), 'private, no-store');
      const pdf = Buffer.from(await exported.arrayBuffer()).toString('latin1');
      assert.ok(pdf.startsWith('%PDF-'));
      for (const { name } of savedPackages) assert.ok(pdf.includes(`/Title (${name})`), name);
      assert.equal(pdf.split('/Title (Newly added package)').length - 1, 2);
      assert.ok(!pdf.includes(`/Title (${existing.name})`));
    }
    assert.equal((await fetch(recordUrl, { method: 'DELETE', headers })).status, 200);
    assert.ok((await publicPackages()).every(({ _id }) => _id !== existing._id));
    const afterDelete = await fetch(exportUrl, { headers });
    assert.equal(afterDelete.status, 200);
    assert.ok(!Buffer.from(await afterDelete.arrayBuffer()).toString('latin1').includes('/Title (Updated package)'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
