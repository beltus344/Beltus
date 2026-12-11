import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';

const mongoUri = process.env.EMPLOYEE_TEST_MONGO_URI;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) {
  throw new Error('Use a disposable loopback MongoDB server for this test.');
}

test('birthday notices respect Kolkata midnight, staff access, and profile privacy', { skip: !mongoUri }, async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: mongoUri,
    JWT_ACCESS_SECRET: 'birthday-test-access-secret-with-more-than-32-characters',
    JWT_REFRESH_SECRET: 'birthday-test-refresh-secret-with-more-than-32-characters',
    REDIS_URL: '',
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { User } = await import('../src/models/user.model.js');
  const { Role } = await import('../src/models/role.model.js');
  const { EmployeeDetails } = await import('../src/models/employee-details.model.js');
  const { readEmployeeBirthdays } = await import('../src/services/employee-birthday.service.js');
  await mongoose.connect(mongoUri, { dbName: `employee_birthdays_test_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const [employeeRole, adminRole, clientRole] = await Role.create([
      { name: 'Employee' }, { name: 'Super Admin', permissions: ['employees.manage'] }, { name: 'Client' },
    ]);
    async function addUser(firstName, role, { dob, legacyDob, isActive = true, deletedAt = null } = {}) {
      const user = await User.create({
        employeeId: `TEST-${firstName}`, email: `${firstName}@example.invalid`,
        passwordHash: 'test', firstName, lastName: 'Test', roles: [role._id],
        employeeProfile: legacyDob ? { dob: legacyDob } : {}, isActive, deletedAt,
      });
      if (dob !== undefined) {
        await EmployeeDetails.create({ userId: user._id, employeeId: user.employeeId, email: user.email, name: `${firstName} Test`, details: { dob } });
      }
      return user;
    }
    const birthdayEmployee = await addUser('Asha', employeeRole, { dob: '1995-12-10' });
    await addUser('Neel', employeeRole, { legacyDob: '1990-12-10' });
    await addUser('Inactive', employeeRole, { dob: '1990-12-10', isActive: false });
    await addUser('Deleted', employeeRole, { dob: '1990-12-10', deletedAt: new Date() });
    await addUser('Cleared', employeeRole, { dob: '', legacyDob: '1990-12-10' });
    await addUser('Invalid', employeeRole, { dob: 'invalid' });
    await addUser('Future', employeeRole, { dob: '2100-12-10' });
    await addUser('Leap', employeeRole, { dob: '2000-02-29' });
    const admin = await addUser('Admin', adminRole);
    const client = await addUser('Client', clientRole);
    const viewer = (user) => ({ id: String(user._id), roleIds: user.roles.map(String) });
    const before = new Date('2026-12-09T18:29:59.999Z');
    const midnight = new Date('2026-12-09T18:30:00.000Z');

    assert.deepEqual(await readEmployeeBirthdays(viewer(admin), before), { personal: null, colleagues: [], refreshAfterMs: 1 });
    assert.deepEqual(await readEmployeeBirthdays(viewer(birthdayEmployee), midnight), {
      personal: 'Asha', colleagues: ['Neel Test'], refreshAfterMs: 86400000,
    });
    assert.deepEqual(await readEmployeeBirthdays(viewer(admin), midnight), {
      personal: null, colleagues: ['Asha Test', 'Neel Test'], refreshAfterMs: 86400000,
    });
    assert.deepEqual((await readEmployeeBirthdays(viewer(admin), new Date('2028-02-29T03:00Z'))).colleagues, ['Leap Test']);
    assert.deepEqual((await readEmployeeBirthdays(viewer(admin), new Date('2027-02-28T03:00Z'))).colleagues, []);

    const url = `http://127.0.0.1:${server.address().port}/api/v1/employees/birthdays`;
    function getBirthdays(user) {
      const token = jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
        subject: String(user._id), issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
      });
      return fetch(url, { headers: { authorization: `Bearer ${token}` } });
    }
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await getBirthdays(client)).status, 403);
    const response = await getBirthdays(birthdayEmployee);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const data = (await response.json()).data;
    assert.deepEqual(Object.keys(data).sort(), ['colleagues', 'personal', 'refreshAfterMs']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
