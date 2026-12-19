import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { latestEmployeeBirthDate } from '../src/config/employee-birth-date.mjs';

const mongoUri = process.env.EMPLOYEE_TEST_MONGO_URI;
const redisUrl = process.env.EMPLOYEE_TEST_REDIS_URL;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) {
  throw new Error('Use a disposable loopback MongoDB server for this test.');
}
if (redisUrl && !/^redis:\/\/127\.0\.0\.1:\d+\/?$/.test(redisUrl)) {
  throw new Error('Use a disposable loopback Redis server for this test.');
}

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
      fullName: 'Test Employee', address: 'Kolkata', issueDate: '2026-12-16',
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
      ...input, employeeId: 'IGNORED-MANUAL-ID', joiningDate: '2026-11-20', offerLetter, experience,
      address: 'Current address fixture', permanentAddress: 'Permanent address fixture',
    };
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
    const created = await request('/employees', 'POST', withSlip({ ...profile, dob: adultBirthDate }, slipBytes, secondSlip));
    assert.equal(created.status, 201);
    const { employee, accountEmailQueued } = (await created.json()).data;
    assert.equal(accountEmailQueued, Boolean(redisUrl));
    assert.equal(employee.employeeId, 'BL-100120NOV26');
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
    const employeeApi = (id, path, method = 'GET') => fetch(root + path, { method, headers: { authorization: `Bearer ${signFor(id)}` } });
    assert.equal((await employeeApi(employee.id, adminPdfPath)).status, 403);
    const ownPdf = await employeeApi(employee.id, ownPdfPath);
    assert.equal(ownPdf.status, 200);
    assert.equal(ownPdf.headers.get('cache-control'), 'private, no-store');
    const savedPdf = Buffer.from(await ownPdf.arrayBuffer());
    assert.match(savedPdf.toString('ascii', 0, 5), /^%PDF-/);
    assert.deepEqual(Buffer.from(await (await request(adminPdfPath, 'GET')).arrayBuffer()), savedPdf);
    assert.equal((await (await employeeApi(employee.id, '/employees/me/offer-letter')).json()).data.available, true);
    const employeeRole = await Role.findOne({ name: 'Employee' });
    const otherEmployee = await User.create({
      employeeId: 'EMP-OTHER', email: 'another@example.invalid', passwordHash: 'test',
      firstName: 'Another', lastName: 'Employee', roles: [employeeRole._id],
    });
    assert.equal((await employeeApi(otherEmployee._id, ownPdfPath)).status, 404);
    assert.equal((await employeeApi(otherEmployee._id, adminPdfPath)).status, 403);
    const slipPath = '/employees/me/previous-salary-slip';
    const adminSlipPath = `/employees/${employee.id}/previous-salary-slip`;
    const employeeMe = (await (await employeeApi(employee.id, '/auth/me')).json()).data.user.employeeProfile;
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
      assert.deepEqual(await processEmail(offerJob), { delivered: true });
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
    const clearedExperience = await request(path, 'PATCH', { experience: { years: 0 } });
    assert.equal(clearedExperience.status, 200);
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

    const concurrent = await Promise.all(['first', 'second'].map((name) => request('/employees', 'POST', {
      ...input, email: `${name}@example.invalid`, joiningDate: '2027-01-04',
    })));
    assert.deepEqual(concurrent.map((result) => result.status), [201, 201]);
    const newIds = await Promise.all(concurrent.map(async (result) => (await result.json()).data.employee.employeeId));
    assert.deepEqual(newIds.sort(), ['BL-100204JAN27', 'BL-100304JAN27']);
    assert.equal((await (await request('/employees/next-id?joiningDate=2026-12-01', 'GET')).json()).data.employeeId, 'BL-100501DEC26');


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

    await t.test('permanent employee deletion releases the email and sequence', async () => {
      const { PasswordResetToken } = await import('../src/models/password-reset-token.model.js');
      const { RefreshSession } = await import('../src/models/refresh-session.model.js');
      const { PayrollEmailVerification, PayrollItem } = await import('../src/models/payroll.model.js');
      const account = { userId: employee.id };
      const expiresAt = new Date(Date.now() + 60_000);
      await PasswordResetToken.create({ ...account, tokenHash: randomUUID(), expiresAt });
      await PayrollEmailVerification.create({ _id: employee.id, address: input.email });
      await PayrollItem.create({ _id: 'historical-payslip', employee: employee.id, period: '2026-12', status: 'Paid', snapshot: { name: input.name } });
      assert.ok(await RefreshSession.exists(account));
      assert.equal((await request(`/employees/${admin.id}`, 'DELETE')).status, 404);
      assert.equal((await request(path, 'DELETE', undefined, false)).status, 401);
      assert.equal((await request(path, 'DELETE')).status, 200);
      assert.equal(await User.exists({ _id: employee.id }), null);
      assert.equal(await EmployeeDetails.exists(account), null);
      assert.equal(await PasswordResetToken.exists(account), null);
      assert.equal(await RefreshSession.exists(account), null);
      assert.equal(await PayrollEmailVerification.exists({ _id: employee.id }), null);
      assert.ok(await PayrollItem.exists({ _id: 'historical-payslip' }));
      assert.equal((await employeeApi(employee.id, ownPdfPath)).status, 401);
      assert.equal((await request(path, 'DELETE')).status, 404);
      const recreated = await request('/employees', 'POST', { ...input, joiningDate: '2026-11-20' });
      assert.equal(recreated.status, 201);
      assert.equal((await recreated.json()).data.employee.employeeId, 'BL-100120NOV26');
    });

  } finally {
    await new Promise((resolve) => server.close(resolve));
    await closeQueues();
    if (redis && redis.status !== 'wait') await redis.quit();
    await mongoose.disconnect();
  }
});
