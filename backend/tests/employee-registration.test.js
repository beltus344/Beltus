import { privateStorage, storageEnv } from './private-storage.fixture.js';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { latestEmployeeBirthDate } from '../src/config/employee-birth-date.mjs';
import { employeeEmailSuggestion } from '../src/config/employee-email.mjs';

const mongoUri = process.env.EMPLOYEE_TEST_MONGO_URI;
const redisUrl = process.env.EMPLOYEE_TEST_REDIS_URL;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) {
  throw new Error('Use a disposable loopback MongoDB server for this test.');
}
if (redisUrl && !/^redis:\/\/127\.0\.0\.1:\d+\/?$/.test(redisUrl)) {
  throw new Error('Use a disposable loopback Redis server for this test.');
}

test('work email suggests Gmail for lookalike domains without rewriting normal addresses', () => {
  assert.equal(employeeEmailSuggestion(' Sample+work@GMAI.com '), 'sample+work@gmail.com');
  assert.equal(employeeEmailSuggestion('employee@gmial.com'), 'employee@gmail.com');
  assert.equal(employeeEmailSuggestion('employee@gmail.com'), '');
  assert.equal(employeeEmailSuggestion('employee@company.in'), '');
});

test('the API ships the original signed offer letter template inside its own source directory', async () => {
  const bundled = await readFile(new URL('../src/templates/offer-letter.png', import.meta.url));
  const original = new URL('../../public/offer%20Letter.png', import.meta.url);
  assert.ok(bundled.length > 0);
  if (existsSync(original)) {
    assert.ok(bundled.equals(await readFile(original)), 'Update the bundled offer letter when the public template changes.');
  }
});

test('the employee birth-date cutoff follows Kolkata midnight and handles leap day', () => {
  assert.equal(latestEmployeeBirthDate(new Date('2026-12-16T18:29:59Z')), '2008-12-16');
  assert.equal(latestEmployeeBirthDate(new Date('2026-12-16T18:30:00Z')), '2008-12-17');
  assert.equal(latestEmployeeBirthDate(new Date('2028-02-29T10:00:00Z')), '2010-02-28');
});

test('employee registration generates unique joining-date IDs for the profile and sign-in', { skip: !mongoUri }, async (t) => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: mongoUri,
    JWT_ACCESS_SECRET: 'employee-test-access-secret-with-more-than-32-characters',
    JWT_REFRESH_SECRET: 'employee-test-refresh-secret-with-more-than-32-characters',
    FRONTEND_ORIGIN: 'http://localhost:3000',
    REDIS_URL: redisUrl || '',
    BREVO_API_KEY: redisUrl ? '' : 'test-only',
    BREVO_SENDER_EMAIL: redisUrl ? '' : 'sender@example.invalid',
    ...storageEnv,
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { redis } = await import('../src/config/redis.js');
  const { User } = await import('../src/models/user.model.js');
  const { Role } = await import('../src/models/role.model.js');
  const { EmployeeDetails, EmployeePreviousSalarySlip } = await import('../src/models/employee-details.model.js');
  const { Counter } = await import('../src/models/counter.model.js');
  const { closeQueues, getQueue, QUEUE_NAMES } = await import('../src/jobs/queues/registry.js');
  const { idempotentJobOptions } = await import('../src/jobs/queues/job-options.js');
  const { createEmailProcessor } = await import('../src/jobs/processors/email.processor.js');
  await mongoose.connect(mongoUri, { dbName: `employee_registration_test_${randomUUID().replaceAll('-', '')}` });
  const { setName } = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!setName) {
    await mongoose.disconnect();
    t.skip('Employee registration requires a replica set for ID allocation.');
    return;
  }
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    await Promise.all([User.init(), Role.init(), EmployeeDetails.init()]);
    const role = await Role.create({ name: 'Super Admin', permissions: ['employees.manage'] });
    const admin = await User.create({
      employeeId: 'ADMIN-TEST', email: 'admin@example.invalid', passwordHash: 'test',
      firstName: 'Test', lastName: 'Admin', roles: [role._id],
    });
    const token = jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
      subject: String(admin._id), issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
    });
    const root = `http://127.0.0.1:${server.address().port}/api/v1`;
    // Exercise worker-only deployments with Redis and direct API delivery without it.
    const posted = [];
    let providerStatus = 201;
    const localFetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (url === 'https://api.brevo.com/v3/smtp/email') {
        posted.push(JSON.parse(options.body));
        return Response.json(providerStatus === 201 ? { messageId: 'test' } : { code: 'unauthorized' }, { status: providerStatus });
      }
      assert.ok(url.startsWith(root));
      return localFetch(url, options);
    });
    const files = await privateStorage(t);
    const request = (path, method, body, authenticated = true) => fetch(root + path, {
      method,
      headers: {
        ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }),
        ...(authenticated && { authorization: `Bearer ${token}` }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
    const input = {
      name: 'Test Employee',
      email: 'employee@example.invalid',
      password: 'T3stPw!8',
      designation: 'Full Stack Web Developer',
      department: 'Information Technology',
    };

    assert.equal((await request('/employees', 'POST', { ...input, joiningDate: '2026-11-20' }, false)).status, 401);
    assert.equal((await request('/employees', 'POST', input)).status, 422);
    for (const department of [undefined, '', '   ']) {
      const response = await request('/employees', 'POST', { ...input, joiningDate: '2026-11-20', department });
      assert.equal(response.status, 422);
      assert.equal((await response.json()).error.fields[0].field, 'department');
    }
    const shortPassword = await request('/employees', 'POST', { ...input, joiningDate: '2026-11-20', password: 'T3stPw!' });
    assert.equal(shortPassword.status, 422);
    assert.equal((await shortPassword.json()).error.fields[0].field, 'password');

    const previewPath = '/employees/next-id?joiningDate=2026-11-20';
    assert.equal((await request(previewPath, 'GET', undefined, false)).status, 401);
    assert.equal((await request('/employees/next-id?joiningDate=2026-02-29', 'GET')).status, 422);
    await Counter.create({ _id: 'employee-joining-date', value: 1004 });
    await User.create({
      employeeId: 'BL-100401JAN26', email: 'existing@example.invalid', passwordHash: 'test',
      firstName: 'Existing', lastName: 'Account', roles: [],
    });
    assert.equal((await (await request(previewPath, 'GET')).json()).data.employeeId, 'BL-100120NOV26');
    assert.equal(await Counter.countDocuments({ _id: 'employee-id-allocation' }), 0);
    const offerLetter = {
      fullName: 'Test Employee', address: 'Example Road\nKolkata', issueDate: '2026-12-16',
      designation: input.designation, department: 'Information Technology',
      joiningDate: '2027-01-04', monthlySalary: 45000, annualCtc: 570000, probationMonths: 6,
    };
    const experience = {
      years: 20, employer: 'Previous Company', designation: 'Developer',
      startDate: '2006-11-01', endDate: '2026-11-01',
    };
    const slipBytes = Buffer.from('%PDF-1.4\n% test salary slip\n%%EOF');
    const secondSlip = Buffer.from('%PDF-1.4\n% second salary slip\n%%EOF');
    const withSlip = (profile, ...files) => {
      const form = new FormData();
      form.append('profile', JSON.stringify(profile));
      for (const bytes of files.length ? files : [slipBytes]) {
        form.append('previousSalarySlip', new Blob([bytes], { type: 'application/pdf' }), 'salary-slip.pdf');
      }
      return form;
    };
    const profile = {
      ...input, joiningDate: '2026-11-20', offerLetter, experience,
      address: 'Current address fixture', permanentAddress: 'Permanent address fixture',
      parentOrHusbandName: 'Test Parent', familyRelationship: 'Father', aadhaarNumber: '9999 8888 0000',
    };
    const unspecified = await request('/employees', 'POST', { ...profile, familyRelationship: undefined });
    assert.equal(unspecified.status, 422);
    assert.equal((await unspecified.json()).error.code, 'RELATIONSHIP_REQUIRED');
    const invalidAadhaar = await request('/employees', 'POST', { ...profile, aadhaarNumber: '12345678901' });
    assert.equal(invalidAadhaar.status, 422);
    assert.equal((await invalidAadhaar.json()).error.fields[0].field, 'aadhaarNumber');
    const invalidUan = await request('/employees', 'POST', { ...profile, uan: '12345678901' });
    assert.equal(invalidUan.status, 422);
    assert.equal((await invalidUan.json()).error.fields[0].field, 'uan');
    const adultBirthDate = latestEmployeeBirthDate();
    const nextDay = new Date(`${adultBirthDate}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const underageBirthDate = nextDay.toISOString().slice(0, 10);
    const underage = await request('/employees', 'POST', { ...profile, dob: underageBirthDate });
    assert.equal(underage.status, 422);
    assert.equal((await underage.json()).error.fields[0].field, 'dob');
    assert.equal((await request('/employees', 'POST', { ...profile, dob: '2000-02-30' })).status, 422);
    assert.equal((await request('/employees', 'POST', withSlip({ ...profile, experience: { ...experience, years: 21 } }))).status, 422);
    assert.equal((await request('/employees', 'POST', withSlip({ ...profile, experience: { ...experience, endDate: '2005-01-01' } }))).status, 422);
    assert.equal((await request('/employees', 'POST', withSlip({ ...profile, experience: { years: 0 } }))).status, 422);
    assert.equal((await request('/employees', 'POST', withSlip(profile, 'not a PDF'))).status, 415);
    const typo = { ...profile, email: 'sample@gmai.com' };
    const blocked = await request('/employees', 'POST', typo);
    assert.equal(blocked.status, 422);
    assert.equal((await blocked.json()).error.code, 'EMPLOYEE_EMAIL_CHECK');
    assert.equal(await User.exists({ email: typo.email }), null);
    assert.equal(posted.length, 0);
    const created = await request('/employees', 'POST', withSlip({ ...profile, dob: adultBirthDate }, slipBytes, secondSlip));
    assert.equal(created.status, 201);
    const { employee, accountEmailQueued } = (await created.json()).data;
    assert.equal(accountEmailQueued, Boolean(redisUrl));
    assert.equal(employee.employeeId, 'BL-100120NOV26');
    assert.equal((await request(`/employees/${employee.id}`, 'PATCH', { email: typo.email, confirmWorkEmail: 'other@gmai.com' })).status, 422);
    assert.equal((await User.findById(employee.id)).email, input.email);
    assert.equal(employee.dob, adultBirthDate);
    assert.equal(employee.pfRate, 0);
    assert.equal(employee.esiRate, 0);
    assert.equal(employee.address, profile.address);
    assert.equal(employee.department, profile.department);
    assert.equal(employee.permanentAddress, profile.permanentAddress);
    assert.equal((await EmployeeDetails.findOne({ userId: employee.id })).employeeId, 'BL-100120NOV26');
    assert.equal((await Counter.findById('employee-joining-date')).value, 1004);

    const duplicate = await request('/employees', 'POST', { ...input, joiningDate: '2026-11-20' });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'EMPLOYEE_EXISTS');

    assert.deepEqual(employee.offerLetter, offerLetter);
    const fromProfile = (await (await request(`/employees/${employee.id}`, 'GET')).json()).data.employee;
    assert.deepEqual(fromProfile.offerLetter, offerLetter);
    assert.equal(fromProfile.email, input.email);
    const storedLetter = await EmployeeDetails.findOne({ userId: employee.id }).select('+offerLetterPdf +offerLetterPdfFile');
    assert.equal(storedLetter.offerLetterPdf, undefined);
    assert.ok(files.has(storedLetter.offerLetterPdfFile.publicId));
    assert.equal(employee.offerLetterPdfFile, undefined);
    assert.equal(fromProfile.offerLetterPdf, undefined);
    assert.equal(employee.offerLetterPdf, undefined);
    assert.deepEqual(employee.experience, experience);
    assert.equal(employee.hasPreviousSalarySlip, true);
    assert.equal(employee.previousSalarySlip, undefined);
    assert.equal((await EmployeeDetails.findOne({ userId: employee.id })).previousSalarySlip, undefined);
    const ownPdfPath = '/employees/me/offer-letter/pdf';
    const adminPdfPath = `/employees/${employee.id}/offer-letter/pdf`;
    assert.equal((await request(ownPdfPath, 'GET', undefined, false)).status, 401);
    assert.equal((await request(ownPdfPath, 'GET')).status, 403);
    const signFor = (id) => jwt.sign({}, process.env.JWT_ACCESS_SECRET, {
      subject: String(id), issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '5m',
    });
    const employeeApi = (id, path, method = 'GET', body) => fetch(root + path, {
      method, body, headers: { authorization: `Bearer ${signFor(id)}` },
    });
    assert.equal((await employeeApi(employee.id, adminPdfPath)).status, 403);
    const ownPdf = await employeeApi(employee.id, ownPdfPath);
    assert.equal(ownPdf.status, 200);
    assert.equal(ownPdf.headers.get('cache-control'), 'private, no-store');
    const savedPdf = Buffer.from(await ownPdf.arrayBuffer());
    assert.match(savedPdf.toString('ascii', 0, 5), /^%PDF-/);
    assert.deepEqual(Buffer.from(await (await request(adminPdfPath, 'GET')).arrayBuffer()), savedPdf);
    const availability = await employeeApi(employee.id, '/employees/me/offer-letter');
    assert.equal(availability.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual((await availability.json()).data, { available: true, issueDate: offerLetter.issueDate });
    const employeeRole = await Role.findOne({ name: 'Employee' });
    const otherEmployee = await User.create({
      employeeId: 'EMP-OTHER', email: 'another@example.invalid', passwordHash: 'test',
      firstName: 'Another', lastName: 'Employee', roles: [employeeRole._id],
    });
    assert.equal((await employeeApi(otherEmployee._id, ownPdfPath)).status, 404);
    assert.deepEqual((await (await employeeApi(otherEmployee.id, '/employees/me/offer-letter')).json()).data,
      { available: false, issueDate: null });
    await EmployeeDetails.create({
      userId: otherEmployee.id, employeeId: otherEmployee.employeeId, name: 'Another Employee',
      email: otherEmployee.email, offerLetter: { issueDate: offerLetter.issueDate }, offerLetterPdf: Buffer.alloc(0),
    });
    assert.deepEqual((await (await employeeApi(otherEmployee.id, '/employees/me/offer-letter')).json()).data,
      { available: false, issueDate: null });
    assert.equal((await employeeApi(otherEmployee.id, ownPdfPath)).status, 404);
    assert.equal((await employeeApi(otherEmployee._id, adminPdfPath)).status, 403);
    const slipPath = '/employees/me/previous-salary-slip';
    const adminSlipPath = `/employees/${employee.id}/previous-salary-slip`;
    const employeeMe = (await (await employeeApi(employee.id, '/auth/me')).json()).data.user.employeeProfile;
    await t.test('personal details persist, stay masked, and can be replaced or cleared without affecting other fields', async () => {
      const path = `/employees/${employee.id}`;
      const reveal = path + '/aadhaar';
      const number = profile.aadhaarNumber.replaceAll(' ', '');
      const directory = (await (await request('/employees', 'GET')).json()).data.employees;
      for (const record of [employee, fromProfile, directory.find(({ id }) => id === employee.id), employeeMe]) {
        assert.equal(record.parentOrHusbandName, profile.parentOrHusbandName);
        assert.equal(record.familyRelationship, 'Father');
        assert.equal(record.aadhaarLast4, '0000');
        assert.equal(record.aadhaarNumber, undefined);
        assert.equal(record.aadhaarEncrypted, undefined);
        assert.ok(!JSON.stringify(record).includes(number));
      }
      const stored = await EmployeeDetails.findOne({ userId: employee.id }).select('+aadhaarEncrypted').lean();
      assert.ok(stored.aadhaarEncrypted);
      assert.ok(!JSON.stringify(stored).includes(number));
      assert.equal(stored.details.aadhaarNumber, undefined);
      assert.equal((await request(reveal, 'GET', undefined, false)).status, 401);
      assert.equal((await employeeApi(employee.id, reveal)).status, 403);
      assert.equal((await employeeApi(otherEmployee.id, reveal)).status, 403);
      const revealed = await request(reveal, 'GET');
      assert.equal(revealed.headers.get('cache-control'), 'private, no-store');
      assert.equal((await revealed.json()).data.aadhaarNumber, number);
      for (const invalid of [{ aadhaarNumber: '1234 5678 90ab' }, { aadhaarNumber: '1234567890123' }, { parentOrHusbandName: 'a'.repeat(161) }]) {
        assert.equal((await request(path, 'PATCH', invalid)).status, 422);
      }
      assert.equal((await request(path, 'PATCH', { familyRelationship: 'Invalid' })).status, 422);
      const replacement = await request(path, 'PATCH', { aadhaarNumber: '9999-7777-0012', parentOrHusbandName: '  New Parent  ', familyRelationship: 'Mother' });
      const changed = (await replacement.json()).data.employee;
      assert.equal(changed.aadhaarLast4, '0012');
      assert.equal(changed.parentOrHusbandName, 'New Parent');
      assert.equal(changed.familyRelationship, 'Mother');
      const preserved = await request(path, 'PATCH', { parentOrHusbandName: 'Another Parent' });
      assert.equal((await preserved.json()).data.employee.aadhaarLast4, '0012');
      assert.equal((await (await request(reveal, 'GET')).json()).data.aadhaarNumber, '999977770012');
      const updatedSelf = (await (await employeeApi(employee.id, '/auth/me')).json()).data.user.employeeProfile;
      assert.equal(updatedSelf.parentOrHusbandName, 'Another Parent');
      assert.equal(updatedSelf.familyRelationship, 'Mother');
      assert.equal(updatedSelf.aadhaarLast4, '0012');
      await EmployeeDetails.updateOne({ userId: employee.id }, { $unset: { 'details.familyRelationship': '' } });
      const legacy = (await (await request(path, 'PATCH', { parentOrHusbandName: 'Another Parent' })).json()).data.employee;
      assert.equal(legacy.familyRelationship, undefined);
      assert.equal(legacy.parentOrHusbandName, 'Another Parent');
      const identified = (await (await request(path, 'PATCH', { familyRelationship: 'Husband' })).json()).data.employee;
      assert.equal(identified.familyRelationship, 'Husband');
      assert.equal(identified.parentOrHusbandName, 'Another Parent');
      const cleared = (await (await request(path, 'PATCH', { aadhaarNumber: '', parentOrHusbandName: '' })).json()).data.employee;
      assert.equal(cleared.parentOrHusbandName, '');
      assert.equal(cleared.familyRelationship, '');
      assert.equal(cleared.aadhaarLast4, '');
      assert.equal((await request(reveal, 'GET')).status, 404);
      assert.equal(await EmployeeDetails.exists({ userId: employee.id, aadhaarEncrypted: { $exists: true } }), null);
    });
    assert.deepEqual(employeeMe.experience, experience);
    assert.equal(employeeMe.hasPreviousSalarySlip, true);
    assert.equal(employeeMe.previousSalarySlip, undefined);
    assert.equal(employeeMe.previousSalarySlipIds.length, 2);
    assert.deepEqual(employeeMe.previousSalarySlipIds, employee.previousSalarySlipIds);
    const secondSlipPath = `${slipPath}?slip=${employee.previousSalarySlipIds[1]}`;
    assert.equal((await employeeApi(otherEmployee._id, secondSlipPath)).status, 404);
    assert.deepEqual(Buffer.from(await (await employeeApi(employee.id, secondSlipPath)).arrayBuffer()), secondSlip);
    assert.equal((await request(slipPath, 'GET', undefined, false)).status, 401);
    assert.equal((await employeeApi(otherEmployee._id, slipPath)).status, 404);
    assert.equal((await employeeApi(otherEmployee._id, adminSlipPath)).status, 403);
    const ownSlip = await employeeApi(employee.id, slipPath);
    assert.equal(ownSlip.status, 200);
    assert.equal(ownSlip.headers.get('cache-control'), 'private, no-store');
    assert.match(ownSlip.headers.get('content-disposition'), /^attachment/);
    assert.deepEqual(Buffer.from(await ownSlip.arrayBuffer()), slipBytes);
    assert.deepEqual(Buffer.from(await (await request(adminSlipPath, 'GET')).arrayBuffer()), slipBytes);
    if (!redisUrl) {
      assert.equal(employee.offerLetterEmail.status, 'sent');
      assert.equal(posted.length, 1);
      assert.deepEqual(posted[0].to, [{ email: input.email }]);
      assert.deepEqual(Buffer.from(posted[0].attachment[0].content, 'base64'), savedPdf);
    }
    if (redisUrl) {
      const queue = getQueue(QUEUE_NAMES.email);
      const { jobId } = idempotentJobOptions('email', `employee-account-created:${employee.id}`);
      const job = await queue.getJob(jobId);
      assert.deepEqual(job.data, {
        template: 'employee-account-created',
        userId: employee.id,
        idempotencyKey: `employee-account-created:${employee.id}`,
      });
      const employeeJobs = (await queue.getJobs(['waiting'])).filter(({ data }) => data.userId === employee.id);
      assert.deepEqual(employeeJobs.map(({ name }) => name).sort(), [
        'employee-account-created', 'employee-offer-letter',
      ]);
      const resendPath = `/employees/${employee.id}/offer-letter/resend`;
      const pendingResend = await request(resendPath, 'POST');
      assert.equal(pendingResend.status, 200);
      const pendingDelivery = (await pendingResend.json()).data;
      assert.equal(pendingDelivery.emailWorkerOnline, false);
      assert.equal(pendingDelivery.employee.offerLetterEmail.attempt, 1);
      assert.equal((await queue.getJobs(['waiting'])).filter(({ data, name }) =>
        data.userId === employee.id && name === 'employee-offer-letter').length, 1);
      const messages = [];
      const processEmail = createEmailProcessor({ sendEmail: async (message) => { messages.push(message); } });
      assert.deepEqual(await processEmail(job), { delivered: true });
      assert.equal(messages.length, 1);
      assert.equal(messages[0].to, input.email);
      assert.match(messages[0].text, /Employee ID: BL-100120NOV26/);
      assert.ok(messages[0].text.includes('http://localhost:3000/login'));
      assert.ok(!messages[0].text.includes(input.password));
      const offerJob = await queue.getJob(idempotentJobOptions('email', `employee-offer-letter:${employee.id}:1`).jobId);
      const concurrentSends = await Promise.all([processEmail(offerJob), processEmail(offerJob)]);
      assert.deepEqual(concurrentSends.map(({ delivered }) => delivered).sort(), [false, true]);
      assert.equal(messages.length, 2);
      assert.equal(messages[1].to, input.email);
      assert.deepEqual(messages[1].attachments[0].content, savedPdf);
      assert.deepEqual(await processEmail(offerJob), { delivered: false });
      const resend = await request(resendPath, 'POST');
      assert.equal(resend.status, 200);
      assert.equal((await resend.json()).data.employee.offerLetterEmail.attempt, 2);
      const resendJob = await queue.getJob(idempotentJobOptions('email', `employee-offer-letter:${employee.id}:2`).jobId);
      assert.deepEqual(await processEmail(resendJob), { delivered: true });
      assert.deepEqual(messages[2].attachments[0].content, savedPdf);

    }

    const login = await request('/auth/login', 'POST', { identifier: 'bl-100120nov26', password: input.password, loginType: 'employee' }, false);
    assert.equal(login.status, 200);
    assert.equal((await login.json()).data.user.employeeId, 'BL-100120NOV26');

    const path = `/employees/${employee.id}`;
    await t.test('designation options retain saved job titles across role changes and exclude failed submissions', async () => {
      const list = async () => (await (await request('/employees', 'GET')).json()).data.designations;
      assert.deepEqual(await list(), [input.designation]);
      const update = await request(path, 'PATCH', { designation: '  Product   Designer  ' });
      assert.equal(update.status, 200);
      assert.equal((await update.json()).data.employee.designation, 'Product Designer');
      assert.equal((await request(path, 'PATCH', { designation: 'product designer' })).status, 200);
      assert.equal((await request(path, 'PATCH', { designation: '   ' })).status, 422);
      assert.equal((await request(path, 'PATCH', { designation: input.designation })).status, 200);
      const rejected = await request('/employees', 'POST', { ...input, joiningDate: '2026-11-20', designation: 'Unused title' });
      assert.equal(rejected.status, 409);
      assert.deepEqual((await list()).sort(), [input.designation, 'Product Designer'].sort());
    });
    assert.equal((await request(path, 'PATCH', { uan: '12345678901A' })).status, 422);
    const savedUan = await request(path, 'PATCH', { uan: '012345678901' });
    assert.equal(savedUan.status, 200);
    assert.equal((await savedUan.json()).data.employee.uan, '012345678901');
    assert.equal((await request(path, 'PATCH', { dob: underageBirthDate })).status, 422);
    assert.equal((await request(path, 'PATCH', { department: 'Information Technology', pfRate: 12, esiRate: 0.75 })).status, 200);
    const unrelatedUpdate = await request(path, 'PATCH', { phone: '+91 00000 00000' });
    const updatedEmployee = (await unrelatedUpdate.json()).data.employee;
    assert.equal(updatedEmployee.department, 'Information Technology');
    assert.equal(updatedEmployee.pfRate, 12);
    assert.equal(updatedEmployee.esiRate, 0.75);
    assert.equal(updatedEmployee.dob, adultBirthDate);
    assert.equal(updatedEmployee.address, profile.address);
    assert.equal(updatedEmployee.permanentAddress, profile.permanentAddress);
    const copiedAddress = await request(path, 'PATCH', { permanentAddress: profile.address });
    assert.equal(copiedAddress.status, 200);
    assert.equal((await copiedAddress.json()).data.employee.permanentAddress, profile.address);
    assert.equal(updatedEmployee.uan, '012345678901');
    const clearedUan = await request(path, 'PATCH', { uan: '' });
    assert.equal(clearedUan.status, 200);
    assert.equal((await clearedUan.json()).data.employee.uan, '');
    const cleared = await request(path, 'PATCH', { department: '' });
    assert.equal((await cleared.json()).data.employee.department, '');
    assert.deepEqual(Buffer.from(await (await employeeApi(employee.id, slipPath)).arrayBuffer()), slipBytes);
    const extraSlip = Buffer.from('%PDF-1.4\n% third salary slip\n%%EOF');
    const appended = await request(path, 'PATCH', withSlip({}, extraSlip));
    assert.equal(appended.status, 200);
    const { previousSalarySlipIds: allSlips } = (await appended.json()).data.employee;
    assert.equal(allSlips.length, 3);
    assert.deepEqual(allSlips.slice(0, 2), employee.previousSalarySlipIds);
    assert.deepEqual(Buffer.from(await (await request(`${adminSlipPath}?slip=${allSlips[2]}`, 'GET')).arrayBuffer()), extraSlip);
    assert.equal((await request(path, 'PATCH', withSlip({}, extraSlip))).status, 422);
    const privateSlips = await EmployeePreviousSalarySlip.find({ userId: employee.id }).select('+content +contentFile');
    assert.ok(privateSlips.every((slip) => !slip.content && files.has(slip.contentFile.publicId)));
    const clearedExperience = await request(path, 'PATCH', { experience: { years: 0 } });
    assert.equal(clearedExperience.status, 200);
    assert.ok(privateSlips.every((slip) => !files.has(slip.contentFile.publicId)));
    assert.equal((await clearedExperience.json()).data.employee.hasPreviousSalarySlip, false);
    assert.equal((await employeeApi(employee.id, slipPath)).status, 404);
    assert.equal((await EmployeeDetails.findOne({ userId: employee.id }).select('+previousSalarySlip')).previousSalarySlip, undefined);
    assert.equal(await EmployeePreviousSalarySlip.countDocuments({ userId: employee.id }), 0);
    await EmployeeDetails.updateOne({ userId: employee.id }, {
      $set: { 'details.experience': experience, previousSalarySlip: slipBytes, previousSalarySlipMime: 'application/pdf' },
    });
    const legacy = (await (await employeeApi(employee.id, '/auth/me')).json()).data.user.employeeProfile;
    assert.deepEqual(legacy.previousSalarySlipIds, ['legacy']);
    assert.deepEqual(Buffer.from(await (await employeeApi(employee.id, `${slipPath}?slip=legacy`)).arrayBuffer()), slipBytes);

    assert.deepEqual(Buffer.from(await (await employeeApi(employee.id, ownPdfPath)).arrayBuffer()), savedPdf);
    const existingPath = `/employees/${otherEmployee.id}/offer-letter`;
    const existingOffer = await request(existingPath, 'POST', { ...offerLetter, fullName: 'Another Employee' });
    assert.equal(existingOffer.status, 200);
    assert.equal((await employeeApi(otherEmployee._id, ownPdfPath)).status, 200);

    await t.test('generating a revised letter invalidates the previous queued PDF', { skip: !redisUrl }, async () => {
      const revised = { ...offerLetter, fullName: 'Revised Name', probationMonths: 3 };
      const response = await request(existingPath, 'POST', revised);
      assert.equal(response.status, 200);
      const fresh = (await response.json()).data.employee;
      assert.deepEqual(fresh.offerLetter, revised);
      assert.equal(fresh.offerLetterEmail.attempt, 2);
      const queue = getQueue(QUEUE_NAMES.email);
      const job = (attempt) => queue.getJob(idempotentJobOptions('email', `employee-offer-letter:${otherEmployee.id}:${attempt}`).jobId);
      const messages = [];
      const processEmail = createEmailProcessor({ sendEmail: async (message) => messages.push(message) });
      assert.deepEqual(await processEmail(await job(1)), { delivered: false });
      assert.deepEqual(await processEmail(await job(2)), { delivered: true });
      assert.equal(messages.length, 1);
      assert.equal(messages[0].to, otherEmployee.email);
      assert.match(messages[0].subject, /Revised Name/);
      const pdf = await employeeApi(otherEmployee.id, ownPdfPath);
      assert.deepEqual(messages[0].attachments[0].content, Buffer.from(await pdf.arrayBuffer()));
    });

    await t.test('generate and resend use the registered address and the current PDF without a worker', { skip: !!redisUrl }, async () => {
      const address = 'changed@example.invalid';
      assert.equal((await request(`/employees/${otherEmployee.id}`, 'PATCH', { email: address })).status, 200);
      const revised = { ...offerLetter, fullName: 'Custom Name', annualCtc: 570001.25, probationMonths: 3 };
      posted.length = 0;
      const generated = await request(existingPath, 'POST', { ...revised, email: 'ignored@example.invalid' });
      assert.equal(generated.status, 200);
      assert.equal((await generated.json()).data.employee.offerLetterEmail.status, 'sent');
      const fresh = (await (await request(`/employees/${otherEmployee.id}`, 'GET')).json()).data.employee;
      assert.deepEqual(fresh.offerLetter, revised);
      const pdf = Buffer.from(await (await employeeApi(otherEmployee.id, ownPdfPath)).arrayBuffer());
      const resendPath = `${existingPath}/resend`;
      assert.equal((await employeeApi(otherEmployee.id, resendPath, 'POST')).status, 403);
      const resend = await request(resendPath, 'POST', { to: 'ignored@example.invalid' });
      assert.equal((await resend.json()).data.employee.offerLetterEmail.status, 'sent');
      assert.equal(posted.length, 2);
      for (const message of posted) {
        assert.deepEqual(message.to, [{ email: address }]);
        assert.match(message.subject, /Custom Name/);
        assert.deepEqual(Buffer.from(message.attachment[0].content, 'base64'), pdf);
      }

      providerStatus = 401;
      const rejected = (await (await request(resendPath, 'POST')).json()).data.employee;
      assert.equal(rejected.offerLetterEmail.status, 'failed');
      assert.match(rejected.offerLetterEmail.lastError, /HTTP 401/);
      assert.deepEqual(rejected.offerLetter, revised);
      providerStatus = 201;
      assert.equal((await (await request(resendPath, 'POST')).json()).data.employee.offerLetterEmail.status, 'sent');

      // A pending job from a previous deployment can be retried directly only once.
      const filter = { userId: otherEmployee.id };
      await EmployeeDetails.updateOne(filter, { $set: { 'offerLetterEmail.status': 'pending', 'offerLetterEmail.attempt': 10 } });
      const retried = (await (await request(resendPath, 'POST')).json()).data.employee;
      assert.equal(retried.offerLetterEmail.status, 'sent');
      assert.equal(retried.offerLetterEmail.attempt, 10);
      const delayed = { data: { template: 'employee-offer-letter', userId: otherEmployee.id, attempt: 10, idempotencyKey: 'delayed' } };
      assert.deepEqual(await createEmailProcessor()(delayed), { delivered: false });
      assert.equal(posted.length, 5);

      await EmployeeDetails.updateOne(filter, { $set: { 'offerLetterEmail.status': 'sending', 'offerLetterEmail.startedAt': new Date() } });
      assert.equal((await request(resendPath, 'POST')).status, 409);
      assert.equal(posted.length, 5);
      await EmployeeDetails.updateOne(filter, { $set: { 'offerLetterEmail.startedAt': new Date(0) } });
      const expired = (await (await request(`/employees/${otherEmployee.id}`, 'GET')).json()).data.employee;
      assert.match(expired.offerLetterEmail.lastError, /Check with the recipient/);
      assert.equal((await (await request(resendPath, 'POST')).json()).data.employee.offerLetterEmail.status, 'sent');
      assert.equal(posted.length, 6);
    });

    await t.test('resending a legacy letter updates the portal and email together without changing the offer', async () => {
      const filter = { userId: otherEmployee.id };
      const previous = await EmployeeDetails.findOne(filter).lean();
      const legacyPdf = Buffer.from('%PDF-1.4\n% previous layout\n%%EOF');
      const status = redisUrl ? 'pending' : 'sent';
      await EmployeeDetails.updateOne(filter, {
        $unset: { offerLetterLayoutVersion: 1 },
        $set: { offerLetterPdf: legacyPdf, 'offerLetterEmail.status': status, 'offerLetterEmail.attempt': 20 },
      });
      const portalPdf = async () => Buffer.from(await (await employeeApi(otherEmployee.id, ownPdfPath)).arrayBuffer());
      const read = async () => (await (await request(`/employees/${otherEmployee.id}`, 'GET')).json()).data.employee;
      assert.equal((await read()).offerLetterNeedsRefresh, true);
      assert.deepEqual(await portalPdf(), legacyPdf);
      posted.length = 0;
      const response = await request(`${existingPath}/resend`, 'POST', { annualCtc: 1, email: 'ignored@example.invalid' });
      assert.equal(response.status, 200);
      const refreshed = (await response.json()).data.employee;
      assert.deepEqual(refreshed.offerLetter, previous.offerLetter);
      assert.equal(refreshed.offerLetterNeedsRefresh, false);
      assert.equal(refreshed.offerLetterEmail.attempt, redisUrl ? 20 : 21);
      const updatedPdf = await portalPdf();
      assert.ok(!updatedPdf.equals(legacyPdf));
      assert.equal(updatedPdf.toString('latin1').match(/\/Type \/Page\b/g)?.length, 1);
      assert.deepEqual(Buffer.from(await (await request(`${existingPath}/pdf`, 'GET')).arrayBuffer()), updatedPdf);
      if (redisUrl) {
        const queue = getQueue(QUEUE_NAMES.email);
        const job = await queue.getJob(idempotentJobOptions('email', `employee-offer-letter:${otherEmployee.id}:20`).jobId);
        const processEmail = createEmailProcessor({ sendEmail: async (message) => posted.push(message) });
        assert.deepEqual(await processEmail(job), { delivered: true });
        assert.deepEqual(await processEmail(job), { delivered: false });
      }
      assert.equal(posted.length, 1);
      const [message] = posted;
      assert.equal(redisUrl ? message.to : message.to[0].email, previous.email);
      assert.deepEqual(redisUrl ? message.attachments[0].content : Buffer.from(message.attachment[0].content, 'base64'), updatedPdf);
      assert.equal((await read()).offerLetterEmail.status, 'sent');
    });

    const concurrent = await Promise.all(['first', 'second'].map((name) => request('/employees', 'POST', {
      ...input, email: `${name}@example.invalid`, joiningDate: '2027-01-04',
    })));
    assert.deepEqual(concurrent.map((result) => result.status), [201, 201]);
    const newIds = await Promise.all(concurrent.map(async (result) => (await result.json()).data.employee.employeeId));
    assert.deepEqual(newIds.sort(), ['BL-100204JAN27', 'BL-100304JAN27']);
    await t.test('automatic IDs follow the highest employee number while admins can reuse lower gaps', async () => {
      const old = await User.create({
        employeeId: 'BL-100411DEC26', email: 'old@example.invalid', passwordHash: 'test',
        firstName: 'Old', lastName: 'Account', roles: [employeeRole._id], isActive: false, deletedAt: new Date(),
      });
      const preview = async () => (await (await request('/employees/next-id?joiningDate=2026-12-11', 'GET')).json()).data.employeeId;
      assert.equal(await preview(), 'BL-100411DEC26');
      assert.ok(await User.exists({ _id: old.id, employeeId: old.employeeId }));
      const create = (employeeId) => request('/employees', 'POST', {
        ...input, email: old.email, joiningDate: '2026-12-11', employeeId,
      });
      assert.equal((await create('INVALID-ID')).status, 422);
      assert.equal((await create('BL-100401JAN26')).status, 422);
      const duplicateCreate = await create('BL-100211DEC26');
      assert.equal(duplicateCreate.status, 409);
      assert.match((await duplicateCreate.json()).error.message, /1002 is assigned to BL-100204JAN27/);
      const created = await create('bl-100511dec26');
      assert.equal(created.status, 201);
      assert.equal(await User.exists({ _id: old.id }), null);
      const manual = (await created.json()).data.employee;
      assert.equal(manual.employeeId, 'BL-100511DEC26');
      const editPath = `/employees/${manual.id}`;
      // Older forms also saved a copy of the sign-in ID inside the profile.
      await User.updateOne({ _id: manual.id }, { $set: { 'employeeProfile.employeeId': manual.employeeId } });
      await EmployeeDetails.updateOne({ userId: manual.id }, { $set: { 'details.employeeId': manual.employeeId } });
      assert.equal(await preview(), 'BL-100611DEC26');
      const duplicateEdit = await request(editPath, 'PATCH', { employeeId: 'BL-100311DEC26' });
      assert.equal(duplicateEdit.status, 409);
      const conflict = (await duplicateEdit.json()).error;
      assert.equal(conflict.code, 'EMPLOYEE_ID_EXISTS');
      assert.match(conflict.message, /1003 is assigned to BL-100304JAN27/);
      const directory = await request('/employees', 'GET');
      assert.equal(directory.headers.get('cache-control'), 'private, no-store');
      const { employees } = (await directory.json()).data;
      assert.ok(employees.some((item) => item.employeeId === 'BL-100304JAN27' && item.id !== manual.id));
      assert.ok(employees.some((item) => item.id === manual.id && item.employeeId === manual.employeeId));
      assert.ok(await User.exists({ _id: manual.id, employeeId: manual.employeeId }));
      assert.equal((await request(editPath, 'PATCH', { employeeId: 'BL-100412DEC26' })).status, 422);
      assert.equal((await request(editPath, 'PATCH', { employeeId: manual.employeeId, joiningDate: '2026-12-12' })).status, 422);
      const edited = await request(editPath, 'PATCH', { employeeId: 'BL-100411DEC26' });
      assert.equal(edited.status, 200);
      const result = (await edited.json()).data;
      assert.equal(result.employee.employeeId, 'BL-100411DEC26');
      assert.equal(result.releasedEmployeeNumber, 1005);
      assert.equal(await User.exists({ $or: [{ employeeId: manual.employeeId }, { 'employeeProfile.employeeId': manual.employeeId }] }), null);
      assert.equal(await EmployeeDetails.exists({ $or: [{ employeeId: manual.employeeId }, { 'details.employeeId': manual.employeeId }] }), null);
      assert.equal((await EmployeeDetails.findOne({ userId: manual.id })).employeeId, 'BL-100411DEC26');
      const login = (identifier) => request('/auth/login', 'POST', { identifier, password: input.password, loginType: 'employee' }, false);
      assert.equal((await login(manual.employeeId)).status, 401);
      assert.equal((await login('BL-100411DEC26')).status, 200);
      assert.equal(await preview(), manual.employeeId);
      const replacement = await request('/employees', 'POST', {
        ...input, name: 'Second Employee', email: 'second-owner@example.invalid', password: 'Different-Password2',
        employeeId: manual.employeeId, joiningDate: '2026-12-11',
      });
      assert.equal(replacement.status, 201);
      const second = (await replacement.json()).data.employee;
      assert.notEqual(second.id, manual.id);
      assert.equal(second.employeeId, manual.employeeId);
      assert.equal((await login(manual.employeeId)).status, 401);
      const secondLogin = await request('/auth/login', 'POST', {
        identifier: manual.employeeId, password: 'Different-Password2', loginType: 'employee',
      }, false);
      assert.equal((await secondLogin.json()).data.user.id, second.id);
      assert.equal((await (await login('BL-100411DEC26')).json()).data.user.id, manual.id);
      const reassigned = await request(`/employees/${second.id}`, 'PATCH', { employeeId: 'BL-101211DEC26' });
      assert.equal(reassigned.status, 200);
      assert.equal((await (await request('/employees/next-id?joiningDate=2027-01-02', 'GET')).json()).data.employeeId, 'BL-101302JAN27');
      assert.equal((await request(editPath, 'PATCH', { status: 'Inactive' })).status, 200);
      assert.equal(await preview(), 'BL-101311DEC26');
      assert.equal((await request(`/employees/${second.id}`, 'PATCH', { employeeId: 'BL-100411DEC26' })).status, 409);
      assert.equal((await login('BL-100411DEC26')).status, 401);
      const changedDate = await request(editPath, 'PATCH', { status: 'Active', joiningDate: '2027-01-02' });
      const dateResult = (await changedDate.json()).data;
      assert.equal(dateResult.employee.employeeId, 'BL-100402JAN27');
      assert.equal(dateResult.releasedEmployeeNumber, undefined);
      assert.equal((await login('BL-100402JAN27')).status, 200);
      assert.equal((await request(editPath, 'DELETE')).status, 200);
      assert.equal(await preview(), 'BL-101311DEC26');
      const next = await request('/employees', 'POST', { ...input, email: 'next@example.invalid', joiningDate: '2026-12-11' });
      assert.equal(next.status, 201);
      assert.equal((await next.json()).data.employee.employeeId, 'BL-101311DEC26');
      assert.equal(await preview(), 'BL-101411DEC26');
    });


    await t.test('API sends the sign-in details and saved PDF without a worker and can recover a pending invitation', { skip: !!redisUrl }, async () => {
      posted.length = 0;
      const address = 'offline-invite@example.invalid';
      const response = await request('/employees', 'POST', {
        name: 'Offline Test', email: address, designation: input.designation, joiningDate: '2027-01-04',
        department: input.department, offerLetter: { ...offerLetter, fullName: 'Offline Test' },
      });
      assert.equal(response.status, 201);
      const { employee: created } = (await response.json()).data;
      assert.equal(created.invitationStatus, 'Sent');
      assert.equal(created.offerLetterEmail.status, 'sent');
      assert.equal(posted.length, 2);
      for (const message of posted) assert.equal(message.to[0].email, address);
      assert.ok(posted[0].htmlContent.includes('https://beltus.in/login?type=employee'));
      assert.doesNotMatch(posted[0].htmlContent, /support@beltus\.in/);
      assert.ok(posted[0].htmlContent.includes(created.employeeId));
      const password = posted[0].htmlContent.match(/<code>([a-z0-9]{8})<\/code>/i)?.[1];
      assert.ok(password && !JSON.stringify(created).includes(password));
      const login = await request('/auth/login', 'POST', { identifier: created.employeeId, password, loginType: 'employee' }, false);
      assert.equal(login.status, 200);
      const saved = await request(`/employees/${created.id}/offer-letter/pdf`, 'GET');
      assert.deepEqual(Buffer.from(posted[1].attachment[0].content, 'base64'), Buffer.from(await saved.arrayBuffer()));
      const retryPath = `/employees/${created.id}/retry-invitation`;
      await User.updateOne({ _id: created.id }, { $set: {
        'employeeInvite.status': 'Pending', 'employeeInvite.attempt': 2, employeeInvitePasswordPending: true,
      } });
      const retry = await request(retryPath, 'POST', { retryPending: true });
      assert.equal((await retry.json()).data.invitationStatus, 'Sent');
      assert.equal(posted.length, 3);
      const delayed = await createEmailProcessor()({ data: {
        template: 'employee-invitation', userId: created.id, attempt: 2, idempotencyKey: 'delayed',
      } });
      assert.equal(delayed.delivered, false);
      assert.equal(posted.length, 3);
      await User.updateOne({ _id: created.id }, { $set: { email: 'legacy@gmai.com' } });
      assert.equal((await request(retryPath, 'POST')).status, 409);
      assert.equal((await request(`/employees/${created.id}/offer-letter/resend`, 'POST')).status, 409);
      assert.equal(posted.length, 3);
    });

    await t.test('new employees receive a generated password and signed offer letter', { skip: !redisUrl }, async () => {
      const created = await request('/employees', 'POST', {
        name: 'Generated Password', email: 'generated@example.invalid', designation: input.designation, joiningDate: '2027-01-04',
        department: ' Business Operations ',
        offerLetter: { ...offerLetter, fullName: 'Generated Password' },
      });
      assert.equal(created.status, 201);
      const { employee: generated } = (await created.json()).data;
      assert.equal(generated.department, 'Business Operations');
      assert.equal(generated.invitationStatus, 'Pending');
      assert.equal(generated.offerLetterEmail.status, 'pending');
      const queue = getQueue(QUEUE_NAMES.email);
      const firstJob = await queue.getJob(idempotentJobOptions('email', `employee-invitation-${generated.id}-1`).jobId);
      const pdfJob = await queue.getJob(idempotentJobOptions('email', `employee-offer-letter:${generated.id}:1`).jobId);
      assert.deepEqual(await createEmailProcessor({ sendEmail: async () => {
        throw new Error('Brevo rejected the email (HTTP 400).');
      } })(firstJob), { delivered: false });
      const failed = await User.findById(generated.id).select('+employeeInvite').lean();
      assert.equal(failed.employeeInvite.status, 'Failed');

      const retry = await request(`/employees/${generated.id}/retry-invitation`, 'POST');
      assert.equal(retry.status, 200);
      const { enqueuePendingEmployeeInvitations } = await import('../src/services/client-quote-delivery.service.js');
      await enqueuePendingEmployeeInvitations();
      const secondJob = await queue.getJob(idempotentJobOptions('email', `employee-invitation-${generated.id}-2`).jobId);
      const messages = [];
      const processEmail = createEmailProcessor({ sendEmail: async (message) => { messages.push(message); } });
      assert.deepEqual(await processEmail(secondJob), { delivered: true });
      assert.deepEqual(await processEmail(secondJob), { delivered: false });
      assert.deepEqual(await processEmail(pdfJob), { delivered: true });
      assert.deepEqual(await processEmail(pdfJob), { delivered: false });
      assert.equal(messages.length, 2);
      assert.equal(messages[0].to, generated.email);
      assert.equal(messages[1].to, generated.email);
      const pdfResponse = await request(`/employees/${generated.id}/offer-letter/pdf`, 'GET');
      assert.equal(pdfResponse.status, 200);
      assert.deepEqual(messages[1].attachments[0].content, Buffer.from(await pdfResponse.arrayBuffer()));
      assert.match(messages[0].html, /login\?type=employee/);
      assert.doesNotMatch(messages[0].html, /support@beltus\.in/);
      assert.ok(messages[0].html.includes('src="https://beltus.in/logo.png"'));
      const password = messages[0].html.match(/<code>([a-z0-9]{8})<\/code>/i)?.[1];
      assert.ok(password);
      assert.match(password, /[a-z]/i);
      assert.match(password, /[0-9]/);
      assert.ok(!JSON.stringify(secondJob.data).includes(password));
      const saved = await User.findById(generated.id).select('+passwordHash +employeeInvite').lean();
      assert.ok(saved.passwordHash.startsWith('$2'));
      assert.equal(saved.employeeInvite.status, 'Sent');
      const login = await request('/auth/login', 'POST', { identifier: generated.employeeId, password, loginType: 'employee' }, false);
      assert.equal(login.status, 200);

      const resendPath = `/employees/${generated.id}/retry-invitation`;
      assert.equal((await employeeApi(otherEmployee._id, resendPath, 'POST')).status, 403);
      const requests = await Promise.all([request(resendPath, 'POST'), request(resendPath, 'POST')]);
      assert.deepEqual(requests.map(({ status }) => status).sort(), [200, 409]);
      const thirdJob = await queue.getJob(idempotentJobOptions('email', `employee-invitation-${generated.id}-3`).jobId);
      assert.deepEqual(await createEmailProcessor({ sendEmail: async () => {
        throw new Error('Brevo rejected the email (HTTP 400).');
      } })(thirdJob), { delivered: false });
      const afterRejection = await User.findById(generated.id).select('+passwordHash +employeeInvite').lean();
      assert.equal(afterRejection.passwordHash, saved.passwordHash);
      assert.equal(afterRejection.employeeInvite.status, 'Failed');

      assert.equal((await request(resendPath, 'POST')).status, 200);
      const replacementJob = await queue.getJob(idempotentJobOptions('email', `employee-invitation-${generated.id}-4`).jobId);
      assert.deepEqual(await processEmail(replacementJob), { delivered: true });
      assert.deepEqual(await processEmail(replacementJob), { delivered: false });
      const replacementMessage = messages.at(-1);
      assert.equal(replacementMessage.to, generated.email);
      assert.ok(replacementMessage.html.includes(generated.employeeId));
      assert.ok(replacementMessage.html.includes('src="https://beltus.in/logo.png"'));
      const replacement = replacementMessage.html.match(/<code>([a-z0-9]{8})<\/code>/i)?.[1];
      assert.ok(replacement);
      assert.notEqual(replacement, password);
      assert.equal((await request('/auth/login', 'POST', { identifier: generated.employeeId, password, loginType: 'employee' }, false)).status, 401);
      assert.equal((await request('/auth/login', 'POST', { identifier: generated.email, password: replacement, loginType: 'employee' }, false)).status, 200);
    });

    await t.test('profile edits refresh the next letter and generation publishes the exact email attachment to its owner', async () => {
      const response = await request('/employees', 'POST', {
        ...input, email: 'offer-before@example.invalid', joiningDate: offerLetter.joiningDate,
        basicSalary: 45000, address: 'Home address', offerLetter,
      });
      assert.equal(response.status, 201);
      const created = (await response.json()).data.employee;
      const employeePath = `/employees/${created.id}`;
      const letterPath = `${employeePath}/offer-letter`;
      const read = async () => (await (await request(employeePath, 'GET')).json()).data.employee;
      const portalPdf = async () => Buffer.from(await (await employeeApi(created.id, ownPdfPath)).arrayBuffer());
      const original = await portalPdf();
      const before = await EmployeeDetails.findOne({ userId: created.id }).select('+offerLetterPdfFile');
      assert.deepEqual((await read()).offerLetterUpdates, {});

      const changes = {
        name: 'Revised Employee', email: 'offer-after@example.invalid', joiningDate: '2027-05-02',
        department: 'Product', designation: 'Product Designer', address: '', permanentAddress: 'New address',
        basicSalary: 35000.11,
      };
      const { PasswordResetToken } = await import('../src/models/password-reset-token.model.js');
      await PasswordResetToken.create({ userId: created.id, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) });
      posted.length = 0;
      const edit = await request(employeePath, 'PATCH', changes);
      assert.equal(edit.status, 200);
      assert.equal(await PasswordResetToken.exists({ userId: created.id }), null);
      const fresh = await read();
      assert.deepEqual(fresh.offerLetterUpdates, {
        fullName: changes.name, address: changes.permanentAddress, department: changes.department,
        designation: changes.designation, joiningDate: changes.joiningDate, monthlySalary: changes.basicSalary,
      });
      assert.deepEqual(fresh.offerLetter, offerLetter);
      assert.equal((await request(`${letterPath}/resend`, 'POST')).status, 409);
      assert.deepEqual(await portalPdf(), original);
      assert.equal(posted.length, 0);

      // Older records must also pick up corrections made before profile tracking was added.
      await EmployeeDetails.updateOne({ userId: created.id }, { $unset: { offerLetterProfile: 1 } });
      assert.deepEqual((await read()).offerLetterUpdates, fresh.offerLetterUpdates);
      const revised = { ...offerLetter, ...fresh.offerLetterUpdates, annualCtc: 420001.32 };
      const sent = await request(letterPath, 'POST', { ...revised, email: 'override@example.invalid' });
      assert.equal(sent.status, 200);
      const result = (await sent.json()).data.employee;
      assert.deepEqual(result.offerLetter, revised);
      assert.deepEqual(result.offerLetterUpdates, {});
      if (redisUrl) {
        const queue = getQueue(QUEUE_NAMES.email);
        const job = (attempt) => queue.getJob(idempotentJobOptions('email', `employee-offer-letter:${created.id}:${attempt}`).jobId);
        const process = createEmailProcessor({ sendEmail: async (message) => posted.push(message) });
        assert.deepEqual(await process(await job(1)), { delivered: false });
        assert.deepEqual(await process(await job(2)), { delivered: true });
      }
      assert.equal((await read()).offerLetterEmail.status, 'sent');
      assert.equal(posted.length, 1);
      const message = posted[0];
      assert.equal(redisUrl ? message.to : message.to[0].email, changes.email);
      assert.ok(message.subject.includes(changes.name));
      const attachment = redisUrl ? message.attachments[0].content : Buffer.from(message.attachment[0].content, 'base64');
      assert.ok(!attachment.equals(original));
      assert.ok(!files.has(before.offerLetterPdfFile.publicId));
      assert.deepEqual(await portalPdf(), attachment);
      assert.deepEqual(Buffer.from(await (await request(`${letterPath}/pdf`, 'GET')).arrayBuffer()), attachment);
      assert.equal((await employeeApi(otherEmployee.id, `${letterPath}/pdf`)).status, 403);
      assert.ok((await (await employeeApi(created.id, '/employees/me/offer-letter')).json()).data.available);
      assert.equal((await request(employeePath, 'PATCH', { phone: '+91 00000 11111' })).status, 200);
      const afterPhoneEdit = await read();
      assert.equal(afterPhoneEdit.basicSalary, changes.basicSalary);
      assert.equal(afterPhoneEdit.permanentAddress, changes.permanentAddress);
      assert.deepEqual(afterPhoneEdit.offerLetterUpdates, {});
    });

    await t.test('legacy cleanup only removes records for missing users even when an email has been reused', async () => {
      const { removeOrphanEmployeeRecords } = await import('../src/services/employee-records.service.js');
      const { PayrollAudit, PayrollItem } = await import('../src/models/payroll.model.js');
      const { Project } = await import('../src/models/project.model.js');
      const { AttendanceAudit } = await import('../src/models/attendance.model.js');
      const missing = new mongoose.Types.ObjectId();
      const actor = { userId: missing, name: 'Previous employee', email: input.email };
      const project = await Project.create({
        title: 'Shared work', clientName: 'Client', serviceType: 'Other', dueDate: new Date(), status: 'In Progress',
        assignedTo: actor, createdBy: { userId: admin.id },
        events: [
          { action: 'assigned', message: `Assigned to Previous employee (${input.email}) in Other.`, actor: { userId: admin.id } },
          { action: 'in_progress', actor },
        ],
      });
      await PayrollItem.create({ _id: 'missing-paid', employee: missing, period: '2026-05', status: 'Paid', snapshot: { id: String(missing) } });
      await PayrollAudit.create({ record: 'older-item', updated: { snapshot: { id: String(missing) } } });
      await AttendanceAudit.create({ userId: missing, actorId: admin.id, action: 'test', reason: 'test', occurredAt: new Date() });
      const cleanup = (id) => User.db.transaction((session) => removeOrphanEmployeeRecords(id, session));
      await assert.rejects(cleanup(employee.id), /missing user/);
      await cleanup(missing);
      assert.ok(await User.exists({ _id: employee.id, email: input.email }));
      assert.equal(await PayrollAudit.exists({ record: 'older-item' }), null);
      assert.equal(await PayrollItem.exists({ employee: missing }), null);
      assert.equal(await AttendanceAudit.exists({ userId: missing }), null);
      const preserved = await Project.findById(project.id);
      assert.equal(preserved.assignedTo, null);
      assert.equal(preserved.status, 'Pending Review');
      assert.equal(preserved.events[1].actor.userId, null);
      assert.ok(!JSON.stringify(preserved).includes(input.email));
    });

    const uploadQualification = async () => {
      const form = new FormData();
      form.append('file', new Blob([slipBytes], { type: 'application/pdf' }), 'qualification.pdf');
      const upload = await request('/uploads/employee-document', 'POST', form);
      assert.equal(upload.status, 201);
      const { asset } = (await upload.json()).data;
      assert.ok(files.has(asset.publicId));
      return { documentName: asset.originalName, documentPublicId: asset.publicId };
    };
    const originalQualification = await uploadQualification();
    assert.equal((await request(path, 'PATCH', { qualifications: [originalQualification] })).status, 200);
    const qualification = await uploadQualification();
    assert.equal((await request(path, 'PATCH', { qualifications: [qualification] })).status, 200);
    assert.ok(!files.has(originalQualification.documentPublicId));
    assert.ok(files.has(qualification.documentPublicId));

    await t.test('permanent employee deletion releases the email and sequence', async () => {
      const { PasswordResetToken } = await import('../src/models/password-reset-token.model.js');
      const { RefreshSession } = await import('../src/models/refresh-session.model.js');
      const { PayrollEmailVerification, PayrollItem, PayrollSalary, PayrollEntry, PayrollAdvance, PayrollAudit, PayrollPeriodLock } = await import('../src/models/payroll.model.js');
      const { payrollId } = await import('../src/services/payroll.service.js');
      const { AttendanceRecord, AttendanceLocation, AttendanceAudit, AttendanceException } = await import('../src/models/attendance.model.js');
      const { Quote } = await import('../src/models/quote.model.js');
      const { Project } = await import('../src/models/project.model.js');
      const account = { userId: employee.id };
      const actor = { ...account, employeeId: employee.employeeId, email: input.email, name: input.name };
      const project = await Project.create({
        title: 'Keep project', clientName: 'Client', serviceType: 'Other', status: 'In Progress', dueDate: new Date(),
        createdBy: actor, assignedTo: { userId: otherEmployee._id, name: 'Unrelated employee' },
        events: [{ action: 'created', actor }],
      });
      const assigned = await Project.create({
        title: 'Reassign project', clientName: 'Client', serviceType: 'Other', status: 'Assigned', dueDate: new Date(),
        createdBy: { userId: admin._id }, assignedTo: actor,
        events: [{ action: 'assigned', actor: { userId: admin._id }, message: `Assigned to Test Employee (${input.email}) in Other.` }],
      });
      const createdProject = await request('/projects', 'POST', {
        title: 'New project', serviceType: 'Web Development', clientName: 'Test Client', dueDate: '2099-01-01',
      });
      assert.equal(createdProject.status, 201);
      const newProject = (await createdProject.json()).data.project;
      assert.equal((await request(`/projects/${newProject._id}/assign`, 'PATCH', { employeeId: employee.id })).status, 200);
      const { insertedId: quoteId } = await Quote.collection.insertOne({
        quoteNumber: 'Q1', total: 200, createdById: new mongoose.Types.ObjectId(employee.id),
        createdByEmail: input.email, sentByRole: 'Employee', sentByEmail: input.email,
      });
      const attendance = await AttendanceRecord.create({
        ...account, employeeId: actor.employeeId, attendanceDate: '2026-12-01', department: 'Sales and Marketing',
        timezone: 'Asia/Kolkata', checkInAt: new Date(), checkInMethod: 'browser-face-detection', open: true,
        checkInPhoto: Buffer.from('test'), checkInThumbnail: Buffer.from('test'),
      });
      await AttendanceAudit.create({ ...account, actorId: admin.id, action: 'edit', reason: 'test', occurredAt: new Date() });
      await AttendanceException.create({ ...account, attendanceDate: '2026-12-01', kind: 'leave', reason: 'test' });
      const salary = await PayrollSalary.create({ employee: employee.id, revision: 1, effective: '2026-12-01' });
      await PayrollAudit.create({ record: salary.id, action: 'salary.created' });
      await PayrollEntry.create({ employee: employee.id, period: '2026-12' });
      await PayrollAdvance.create({ employee: employee.id });
      const lock = payrollId(employee.id, '2026-12');
      await PayrollPeriodLock.create({ _id: lock, sequence: 1 });
      const updatedId = 'BL-102020NOV26';
      assert.equal((await request(path, 'PATCH', { employeeId: updatedId })).status, 200);
      assert.equal((await AttendanceRecord.findById(attendance.id)).employeeId, updatedId);
      assert.equal((await Project.findById(project.id)).createdBy.employeeId, updatedId);
      assert.equal((await Project.findById(assigned.id)).assignedTo.employeeId, updatedId);
      assert.equal((await request(path, 'PATCH', { employeeId: employee.employeeId })).status, 200);
      const expiresAt = new Date(Date.now() + 60_000);
      await AttendanceLocation.create({ ...account, recordId: attendance.id, action: 'check-in', point: { latitude: 1 }, expiresAt });
      await PasswordResetToken.create({ ...account, tokenHash: randomUUID(), expiresAt });
      await PayrollEmailVerification.create({ _id: employee.id, address: input.email });
      await PayrollItem.create({ _id: 'historical-payslip', employee: employee.id, period: '2026-12', status: 'Paid', snapshot: { name: input.name } });
      assert.ok(await RefreshSession.exists(account));
      assert.equal((await request(`/employees/${admin.id}`, 'DELETE')).status, 404);
      assert.equal((await request(path, 'DELETE', undefined, false)).status, 401);
      assert.equal((await request(path, 'PATCH', { email: 'updated-before-delete@example.invalid' })).status, 200);
      assert.equal(String((await Quote.findById(quoteId)).sentById), employee.id);
      assert.equal((await request(path, 'DELETE')).status, 200);
      assert.ok(!files.has(qualification.documentPublicId));
      assert.ok(!files.has(storedLetter.offerLetterPdfFile.publicId));
      assert.equal(await User.exists({ _id: employee.id }), null);
      assert.equal(await EmployeeDetails.exists(account), null);
      assert.equal(await PasswordResetToken.exists(account), null);
      assert.equal(await RefreshSession.exists(account), null);
      assert.equal(await PayrollEmailVerification.exists({ _id: employee.id }), null);
      assert.equal(await PayrollItem.exists({ _id: 'historical-payslip' }), null);
      for (const model of [AttendanceRecord, AttendanceLocation, AttendanceAudit, AttendanceException, EmployeePreviousSalarySlip]) {
        assert.equal(await model.exists(account), null);
      }
      for (const model of [PayrollSalary, PayrollAdvance, PayrollEntry]) assert.equal(await model.exists({ employee: employee.id }), null);
      assert.equal(await PayrollAudit.exists({ record: salary.id }), null);
      assert.equal(await PayrollPeriodLock.exists({ _id: lock }), null);
      const preserved = await Project.findById(project.id);
      assert.equal(preserved.status, 'In Progress');
      assert.equal(String(preserved.assignedTo.userId), otherEmployee.id);
      assert.equal(preserved.createdBy.userId, null);
      assert.equal(preserved.events[0].actor.email, '');
      const unassigned = await Project.findById(assigned.id);
      assert.equal(unassigned.assignedTo, null);
      assert.equal(unassigned.status, 'Pending Review');
      assert.ok(!unassigned.events[0].message.includes(input.email));
      const event = (await Project.findById(newProject._id)).events.at(-1);
      assert.equal(event.message, 'Assigned to a former employee.');
      assert.equal(event.assignedUserId, undefined);
      const quote = await Quote.findById(quoteId);
      assert.equal(quote.sentById, null);
      assert.equal(quote.total, 200);
      assert.equal(quote.createdById, null);
      assert.equal(quote.createdByEmail, '');
      assert.equal(quote.sentByEmail, '');
      assert.equal((await employeeApi(employee.id, ownPdfPath)).status, 401);
      assert.equal((await request(path, 'DELETE')).status, 404);
      const recreated = await request('/employees', 'POST', { ...input, joiningDate: '2026-11-20', employeeId: employee.employeeId });
      assert.equal(recreated.status, 201);
      assert.equal((await recreated.json()).data.employee.employeeId, 'BL-100120NOV26');
    });

    await t.test('admin directory photos and employee avatars are independently uploaded, replaced and removed', async (t) => {
      const { cloudinary } = await import('../src/config/cloudinary.js');
      const privateUpload = cloudinary.uploader.upload_stream;
      const privateDestroy = cloudinary.uploader.destroy;
      const uploads = [];
      const removed = [];
      t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => options.type === 'authenticated' ? privateUpload(options, callback) : new Writable({
        write(chunk, _encoding, done) {
          const id = options.folder + '/photo-' + uploads.push(chunk);
          callback(null, { public_id: id, secure_url: 'https://example.invalid/' + id, format: 'webp', bytes: chunk.length });
          done();
        },
      }));
      t.mock.method(cloudinary.uploader, 'destroy', async (id, options) => {
        if (options.type === 'authenticated') return privateDestroy(id, options);
        removed.push(id);
        return { result: 'ok' };
      });
      const png = await sharp({ create: { width: 850, height: 680, channels: 3, background: '#425577' } }).png().toBuffer();
      const withPhoto = (body, bytes = png, type = 'image/png') => {
        const form = body instanceof FormData ? body : new FormData();
        if (form !== body) form.append('profile', JSON.stringify(body));
        form.append('profileImage', new Blob([bytes], { type }), 'portrait.png');
        return form;
      };
      const create = await request('/employees', 'POST', withPhoto(withSlip({
        ...input, email: 'portrait@example.invalid', experience, joiningDate: '2026-11-20',
      }, slipBytes, secondSlip, slipBytes)));
      assert.equal(create.status, 201);
      const saved = (await create.json()).data.employee;
      const url = '/employees/' + saved.id;
      const first = (await EmployeeDetails.findOne({ userId: saved.id })).directoryPhoto;
      assert.equal(saved.previousSalarySlipIds.length, 3);
      assert.equal(saved.profileImage.secureUrl, first.secureUrl);
      assert.equal((await User.findById(saved.id)).profileImage, null);
      assert.equal((await User.findById(admin.id)).profileImage, null);
      assert.equal((await sharp(uploads[0]).metadata()).width, 640);
      const list = async () => (await (await request('/employees', 'GET')).json()).data.employees.find((row) => row.id === saved.id);
      const checkDirectory = async (expected) => {
        assert.deepEqual((await list()).profileImage, expected);
        assert.deepEqual((await (await request(url, 'GET')).json()).data.employee.profileImage, expected);
      };
      const personalPhoto = async () => (await (await employeeApi(saved.id, '/auth/me')).json()).data.user.profileImage;
      const uploadPersonalPhoto = async () => {
        const form = new FormData();
        form.append('file', new Blob([png], { type: 'image/png' }), 'avatar.png');
        const response = await employeeApi(saved.id, '/uploads/profile-image', 'POST', form);
        assert.equal(response.status, 201);
        const { asset } = (await response.json()).data;
        assert.deepEqual(await personalPhoto(), asset);
        return asset;
      };
      await checkDirectory(saved.profileImage);
      assert.equal(await personalPhoto(), null);
      assert.equal((await employeeApi(saved.id, url, 'PATCH', withPhoto({}))).status, 403);
      assert.equal((await request(url, 'PATCH', withPhoto({}, slipBytes))).status, 415);
      assert.equal((await request(url, 'PATCH', withPhoto({}, slipBytes, 'application/pdf'))).status, 415);
      assert.equal(uploads.length, 1);
      assert.equal((await request(url, 'PATCH', withPhoto(withSlip({})))).status, 422);
      assert.deepEqual(removed, ['beltuz-crm/employee-photos/photo-2']);
      const unchanged = await request(url, 'PATCH', { phone: '7000000000', profileImage: { secureUrl: 'bogus' } });
      assert.deepEqual((await unchanged.json()).data.employee.profileImage, saved.profileImage);

      const personal = await uploadPersonalPhoto();
      await checkDirectory(saved.profileImage);
      const replacement = await uploadPersonalPhoto();
      assert.equal(removed.at(-1), personal.publicId);
      assert.equal(removed.includes(first.publicId), false);
      await checkDirectory(saved.profileImage);
      assert.equal((await employeeApi(saved.id, '/uploads/profile-image', 'DELETE')).status, 200);
      assert.equal(removed.at(-1), replacement.publicId);
      assert.equal(await personalPhoto(), null);
      await checkDirectory(saved.profileImage);

      const current = await uploadPersonalPhoto();
      const edit = await request(url, 'PATCH', withPhoto({}));
      const replaced = (await edit.json()).data.employee;
      assert.notEqual(replaced.profileImage.secureUrl, first.secureUrl);
      assert.equal(removed.at(-1), first.publicId);
      await checkDirectory(replaced.profileImage);
      assert.deepEqual(await personalPhoto(), current);
      assert.equal((await request(url, 'PATCH', { removeProfileImage: true })).status, 200);
      await checkDirectory(null);
      assert.deepEqual(await personalPhoto(), current);
      assert.equal(removed.includes(current.publicId), false);
      assert.equal('https://example.invalid/' + removed.at(-1), replaced.profileImage.secureUrl);
      assert.equal((await request(url, 'PATCH', withPhoto({}))).status, 200);
      const last = (await EmployeeDetails.findOne({ userId: saved.id })).directoryPhoto;
      const deleted = await request(url, 'DELETE');
      assert.equal(deleted.status, 200);
      assert.equal((await deleted.json()).data.fileCleanupFailed, false);
      assert.deepEqual(new Set(removed.slice(-2)), new Set([current.publicId, last.publicId]));
      assert.equal(new Set(removed).size, uploads.length);
    });

  } finally {
    await new Promise((resolve) => server.close(resolve));
    await closeQueues();
    if (redis && redis.status !== 'wait') await redis.quit();
    await mongoose.disconnect();
  }
});
