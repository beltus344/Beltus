import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

const mongoUri = process.env.PROJECT_TEST_MONGO_URI;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) {
  throw new Error('Use a disposable loopback MongoDB server for this test.');
}

test('only workspace admins can permanently delete the selected project', { skip: !mongoUri }, async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test', MONGODB_URI: mongoUri, REDIS_URL: '',
    JWT_ACCESS_SECRET: 'project-deletion-test-access-secret-only',
    JWT_REFRESH_SECRET: 'project-deletion-test-refresh-secret-only',
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { Role } = await import('../src/models/role.model.js');
  const { User } = await import('../src/models/user.model.js');
  const { Project } = await import('../src/models/project.model.js');
  await mongoose.connect(mongoUri, { dbName: `project_deletion_test_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const [admin, sales, client, limited] = await Promise.all(
      ['Super Admin', 'Employee', 'Client', 'Admin'].map(async (name, i) => {
        const role = await Role.create({ name, permissions: name === 'Admin' ? ['clients.manage'] : [] });
        return User.create({
          firstName: name, lastName: 'Test', employeeId: `TEST-${i}`, email: `user${i}@example.invalid`,
          roles: [role.id], passwordHash: 'fixture', employeeProfile: { designation: 'Sales Team' },
        });
      }),
    );
    const common = {
      title: 'Same name', dueDate: new Date(), serviceType: 'Web Development',
      clientId: client.id, clientName: 'Client Test', createdBy: { userId: sales.id },
      assignedTo: { userId: sales.id }, events: [{ action: 'assigned', actor: { userId: admin.id } }],
    };
    const [target, other] = await Project.create([
      { ...common, status: 'Completed', submission: { notes: 'Final version' } },
      { ...common, status: 'Assigned' },
    ]);
    const url = `http://127.0.0.1:${server.address().port}/api/v1/projects`;
    const request = (user, path = '/' + target.id, method = 'DELETE') => fetch(url + path, {
      method,
      headers: user ? { authorization: 'Bearer ' + jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
        subject: user.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
      }) } : {},
    });

    assert.equal((await request(null)).status, 401);
    for (const user of [client, sales, limited]) assert.equal((await request(user)).status, 403);
    assert.equal((await request(admin, '/invalid')).status, 422);
    assert.equal(await Project.countDocuments(), 2);
    const response = await request(admin);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { id: target.id });
    assert.equal(await Project.findById(target.id), null);
    assert.equal((await request(admin)).status, 404);
    for (const user of [admin, sales]) {
      const list = await request(user, '', 'GET');
      assert.deepEqual((await list.json()).data.projects.map((item) => item._id), [other.id]);
    }
    assert.equal(await User.countDocuments(), 4);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
