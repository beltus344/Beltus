import { privateStorage, storageEnv } from './private-storage.fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import sharp from 'sharp';
import { attendanceDate, attendanceFlags, calendarDay, defaultAttendancePolicy, isEligibleDepartment, nextAttendanceMidnight, noticeVersion, workDuration } from '../src/services/attendance-policy.js';

import { dayOff, officeCheck, payrollDays, planFor } from '../src/services/attendance-calendar.js';

test('legacy holiday migration, department overrides and payroll priority', () => {
  const planning = planFor({ policy: { holidays: ['2027-01-10'] } });
  const policy = { ...defaultAttendancePolicy, planning: { ...planning, weeklyPaid: false, weekly: [
    { department: '', days: [0], alternate: true }, { department: 'Support', days: [1], alternate: false },
  ] } };
  assert.equal(dayOff('2027-01-10', policy, 'Support').paid, true);
  assert.equal(dayOff('2027-01-09', policy, 'Support'), null);
  assert.equal(dayOff('2027-01-11', policy, 'Support').paid, false);
  assert.equal(dayOff('2027-01-09', policy, 'Sales and Marketing').type, 'Weekly off');
  const sample = [
    { date: '2027-01-01', joined: '2027-01-02' },
    { off: { type: 'Weekly off', paid: false }, record: {} },
    { off: { type: 'National', paid: true }, leaveType: 'Unpaid' },
    { off: { type: 'Company', paid: false }, leaveType: 'Unpaid' },
    { status: 'Absent' }, { leaveType: 'Unpaid half day' },
  ];
  assert.equal(payrollDays(sample, planning).paid, 3.5);
  assert.equal(payrollDays(sample, { ...planning, deductAbsence: true }).paid, 2.5);
});

test('geofence accepts a matching office, allows field staff and rejects imprecise office GPS', () => {
  const point = { latitude: 22, longitude: 88, accuracy: 10 };
  const plan = { enabled: true, restricted: ['Support'], offices: [
    { name: 'A', department: 'Support', latitude: 23, longitude: 88, radius: 100 },
    { name: 'B', department: '', latitude: 22, longitude: 88, radius: 50 },
  ] };
  assert.equal(officeCheck(plan, 'Support', point).office, 'B');
  assert.equal(officeCheck(plan, 'Sales and Marketing', { ...point, latitude: 24 }).inside, false);
  assert.throws(() => officeCheck(plan, 'Support', { ...point, accuracy: 60 }), /precise GPS/);
});

test('overnight schedules start a new attendance day at midnight and preserve historical durations', () => {
  assert.equal(isEligibleDepartment(' sales AND marketing '), true);
  assert.equal(isEligibleDepartment('Engineering'), false);
  assert.equal(isEligibleDepartment('Marketing'), false);
  const policy = { ...defaultAttendancePolicy, start: '22:00', end: '06:00', graceMinutes: 10, breakMinutes: 30 };
  const start = new Date('2026-12-17T16:35:00Z');
  const end = new Date('2026-12-18T00:15:00Z');
  const date = attendanceDate(start, policy);
  const minutes = workDuration(start, end, policy.breakMinutes);
  assert.equal(date, '2026-12-17');
  assert.equal(attendanceDate(end, policy), '2026-12-18');
  const midnight = nextAttendanceMidnight(start, policy.timezone);
  assert.equal(midnight.toISOString(), '2026-12-17T18:30:00.000Z');
  assert.equal(attendanceDate(new Date(+midnight - 1), policy), date);
  assert.equal(attendanceDate(midnight, policy), '2026-12-18');
  assert.equal(minutes, 430);
  const record = { checkInAt: start, checkOutAt: end, attendanceDate: date, timezone: policy.timezone, schedule: policy, workingDurationMinutes: minutes };
  assert.deepEqual(attendanceFlags(record, end), { late: false, early: true, missingCheckout: false, belowMinimum: false });
  assert.equal(attendanceFlags({ ...record, checkOutAt: midnight, checkOutMethod: 'automatic-midnight' }, end).early, false);
  assert.equal(attendanceFlags({ ...record, checkOutAt: null }, new Date('2026-12-18T00:31:00Z')).missingCheckout, true);
  assert.equal(calendarDay('2026-12-18', policy, '2026-12-18'), '—');
  assert.equal(calendarDay('2026-12-17', policy, '2026-12-18'), 'Absent');
});

test('midnight uses the login timezone across years, offset changes, and logins exactly at midnight', () => {
  const midnight = nextAttendanceMidnight(new Date('2026-12-31T18:29:59.999Z'), 'Asia/Kolkata');
  assert.equal(midnight.toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(nextAttendanceMidnight(midnight, 'Asia/Kolkata').toISOString(), '2027-01-01T18:30:00.000Z');
  assert.equal(nextAttendanceMidnight(new Date('2026-03-08T05:30:00Z'), 'America/New_York').toISOString(), '2026-03-09T04:00:00.000Z');
});

test('offline lookup covers places beyond the street map and rejects remote ocean positions', async () => {
  const { nearestAttendancePlace } = await import('../src/services/attendance-local-address.js');
  const suburb = await nearestAttendancePlace({ latitude: 22.62, longitude: 88.47 });
  assert.match(suburb.address, /Ghosh Para, West Bengal/);
  assert.ok(suburb.placeDistanceMetres > 1000 && suburb.placeDistanceMetres < 1500);
  assert.equal(await nearestAttendancePlace({ latitude: 0, longitude: 0 }), null);
});

const mongoUri = process.env.ATTENDANCE_TEST_MONGO_URI;
const redisUrl = process.env.ATTENDANCE_TEST_REDIS_URL;
if (mongoUri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/?$/.test(mongoUri)) throw Error('Use disposable loopback MongoDB.');
if (redisUrl && !/^redis:\/\/127\.0\.0\.1:\d+\/?$/.test(redisUrl)) throw Error('Use disposable loopback Redis.');

test('authenticated attendance, reports, exceptions, and corrections on isolated MongoDB', { skip: !mongoUri }, async (t) => {
  const jwtKey = 'attendance-test-access-secret-longer-than-32-characters';
  let lookupAvailable = true;
  let lookups = 0;
  const address = 'Example Road, Example City';
  const geocoder = createServer((request, response) => {
    lookups += 1;
    const url = new URL(request.url, 'http://127.0.0.1');
    const valid = url.pathname === '/reverse' && url.searchParams.get('zoom') === '17'
      && [...url.searchParams.keys()].sort().join(',') === 'accept-language,format,lat,layer,lon,zoom';
    response.writeHead(lookupAvailable && valid ? 200 : 503, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ display_name: address }));
  });
  geocoder.listen(0, '127.0.0.1');
  await once(geocoder, 'listening');
  Object.assign(process.env, {
    ...storageEnv, NODE_ENV: 'test', MONGODB_URI: mongoUri, JWT_ACCESS_SECRET: jwtKey,
    JWT_REFRESH_SECRET: 'attendance-test-refresh-secret-longer-than-32-characters',
    FRONTEND_ORIGIN: 'http://localhost:3000', REDIS_URL: redisUrl || '',
    ATTENDANCE_REVERSE_GEOCODER_URL: `http://127.0.0.1:${geocoder.address().port}/reverse`,
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { redis } = await import('../src/config/redis.js');
  const { User } = await import('../src/models/user.model.js');
  const { Role } = await import('../src/models/role.model.js');
  const { EmployeeDetails } = await import('../src/models/employee-details.model.js');
  const { AttendanceRecord, AttendanceLocation, AttendanceAudit } = await import('../src/models/attendance.model.js');
  const { closeDueAttendance } = await import('../src/services/attendance.service.js');
  const { startAttendanceScheduler } = await import('../src/services/attendance-scheduler.js');
  const files = await privateStorage(t);
  await mongoose.connect(mongoUri, { dbName: `attendance_test_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const employee = await Role.create({ name: 'Employee' });
    const hr = await Role.create({ name: 'HR', permissions: ['attendance.manage'] });
    const adminRole = await Role.create({ name: 'Admin', permissions: ['employees.manage'] });
    const client = await Role.create({ name: 'Client', permissions: ['attendance.manage'] });
    const create = async (name, role, department) => {
      const user = await User.create({ employeeId: `TEST-${name}`, email: `${name}@example.invalid`,
        passwordHash: 'fixture', firstName: name, lastName: 'Test', roles: [role.id] });
      if (department) await EmployeeDetails.create({ userId: user.id, employeeId: user.employeeId, name, email: user.email, details: { department } });
      return user;
    };
    const [sales, marketing, engineer, admin, customer] = await Promise.all([
      create('Sales', employee, 'Sales and Marketing'), create('Marketing', employee, ' SALES AND MARKETING '),
      create('Engineer', employee, 'Engineering'), create('Manager', hr), create('Customer', client),
    ]);
    const administrator = await create('Administrator', adminRole);
    const request = (user, path, body, method = body ? 'POST' : 'GET', resource = 'attendance') => fetch(`http://127.0.0.1:${server.address().port}/api/v1/${resource}${path}`, {
      method, headers: {
        ...(user && { authorization: 'Bearer ' + jwt.sign({}, jwtKey, {
          subject: user.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm', expiresIn: '10m',
        }) }),
        ...(body && { 'content-type': 'application/json' }),
      }, body: JSON.stringify(body),
    });
    const payload = async (response) => { assert.equal(response.status, 200); return (await response.json()).data; };
    const token = async (user, action) => (await payload(await request(user, '/me/capture', { action }))).token;
    const jpeg = async (size) => (await sharp({ create: { width: size, height: size, channels: 3, background: '#a0bfca' } })
      .jpeg().toBuffer()).toString('base64');
    const photo = await jpeg(720);
    const capture = (token, coordinates = { latitude: 23.75, longitude: 91.28 }) => ({ token, faceDetected: true, noticeVersion,
      location: { ...coordinates, accuracy: 18, capturedAt: new Date().toISOString() } });
    async function reviewedLogin(user, token, coordinates) {
      const input = capture(token, coordinates);
      const result = await payload(await request(user, '/me/location-preview', { ...input, action: 'check-in' }));
      assert.ok(result.address && result.reviewToken);
      return { ...input, token: result.reviewToken, photo };
    }

    assert.equal((await request(null, '/access')).status, 401);
    assert.equal((await request(engineer, '/me')).status, 403);
    assert.equal((await request(engineer, '/me/capture', { action: 'check-in' })).status, 403);
    assert.equal((await request(customer, '/admin/overview')).status, 403);
    assert.equal((await request(sales, '/admin/records')).status, 403);
    assert.equal((await request(sales, '/me/capture', { action: 'check-out' })).status, 409);
    const first = await token(sales, 'check-in');
    const second = await token(sales, 'check-in');
    const preview = { ...capture(first), action: 'check-in' };
    assert.equal((await request(marketing, '/me/location-preview', preview)).status, 422);
    const approved = await payload(await request(sales, '/me/location-preview', preview));
    assert.equal(approved.address, address);
    const firstLogin = { ...capture(approved.reviewToken), location: preview.location, photo };
    const secondLogin = await reviewedLogin(sales, second);
    lookupAvailable = false;
    const kolkata = { latitude: 22.568, longitude: 88.357 };
    const localPreview = { ...capture(first, kolkata), action: 'check-in' };
    const localAddress = 'Near Chittaranjan Avenue, Kolkata area, West Bengal';
    assert.equal((await payload(await request(sales, '/me/location-preview', localPreview))).address, localAddress);
    const offshore = capture(first, { latitude: 0, longitude: 0 });
    assert.equal((await request(sales, '/me/location-preview', { ...offshore, action: 'check-in' })).status, 422);
    assert.equal((await request(sales, '/me/check-in', { ...offshore, photo })).status, 422);
    assert.equal((await request(sales, '/me/check-in', { ...firstLogin, token: first })).status, 422);
    for (const change of [{ latitude: 24 }, { longitude: 92 }, { accuracy: 20 },
      { capturedAt: new Date(Date.now() - 3000).toISOString() }]) {
      const changed = { ...firstLogin, location: { ...preview.location, ...change } };
      assert.equal((await request(sales, '/me/check-in', changed)).status, 422);
    }
    assert.equal((await request(sales, '/me/check-in', capture(first))).status, 422);
    assert.equal((await request(sales, '/me/check-in', { ...firstLogin, photo: await jpeg(640) })).status, 422);
    assert.equal((await request(sales, '/me/check-in', { ...firstLogin, photo: '/9j/AA==' })).status, 422);
    assert.equal((await request(sales, '/me/check-in', { ...firstLogin, faceDetected: false })).status, 422);
    assert.equal((await request(marketing, '/me/check-in', firstLogin)).status, 422);
    assert.equal(await AttendanceRecord.countDocuments(), 0);
    assert.equal(await AttendanceLocation.countDocuments(), 0);
    assert.equal(files.size, 0);
    // The geocoder is down and no manager has visited the records page.
    const previewLookups = lookups;
    const starts = await Promise.all([firstLogin, secondLogin].map((input) => request(sales, '/me/check-in', input)));
    assert.deepEqual(starts.map(({ status }) => status).sort(), [200, 409]);
    const successfulLogin = starts[0].ok ? firstLogin : secondLogin;
    const { record } = await payload(starts.find(({ ok }) => ok));
    assert.equal(record.open, true);
    assert.equal(record.autoLogoutAt, nextAttendanceMidnight(new Date(record.checkInAt), record.timezone).toISOString());
    assert.ok(record.checkInAt);
    assert.equal(record.checkInLocation.address, address);
    assert.equal(record.checkInPhotoAt, record.checkInAt);
    assert.equal(record.checkInPhoto, undefined);
    assert.equal(record.checkInPhotoFile, undefined);
    const stored = await AttendanceRecord.findById(record.id).select('+checkInPhoto +checkInThumbnail +checkInPhotoFile +checkInThumbnailFile');
    assert.equal(stored.checkInPhoto, undefined);
    assert.equal(stored.checkInThumbnail, undefined);
    assert.ok(files.has(stored.checkInPhotoFile.publicId));
    assert.ok(files.has(stored.checkInThumbnailFile.publicId));
    assert.equal((await AttendanceRecord.findById(record.id).lean()).checkInThumbnail, undefined);
    const photoPath = `/me/records/${record.id}/photo`;
    const adminPhotoPath = `/admin/records/${record.id}/photo`;
    const savedPhoto = await request(sales, photoPath);
    assert.equal(savedPhoto.status, 200);
    assert.equal(savedPhoto.headers.get('content-type'), 'image/jpeg');
    assert.match(savedPhoto.headers.get('cache-control'), /no-store/);
    const savedBytes = Buffer.from(await savedPhoto.arrayBuffer());
    const metadata = await sharp(savedBytes).metadata();
    assert.deepEqual([metadata.width, metadata.height], [720, 720]);
    const thumbnail = await request(administrator, adminPhotoPath + '?size=thumbnail');
    assert.equal((await sharp(Buffer.from(await thumbnail.arrayBuffer())).metadata()).width, 160);
    assert.equal((await request(null, photoPath)).status, 401);
    assert.equal((await request(marketing, photoPath)).status, 404);
    assert.equal((await request(sales, adminPhotoPath)).status, 403);
    assert.equal((await request(customer, adminPhotoPath)).status, 403);
    assert.equal((await payload(await request(sales, '/me/check-in', successfulLogin))).record.id, record.id);
    assert.equal((await payload(await request(sales, '/me'))).active.checkInLocation.address, address);
    assert.equal(lookups, previewLookups);
    assert.equal((await request(marketing, `/me/records/${record.id}/location`, { action: 'check-in' })).status, 404);
    assert.equal((await payload(await request(marketing, '/me'))).active, null);
    lookupAvailable = false;
    const { record: marketingRecord } = await payload(await request(marketing, '/me/check-in', await reviewedLogin(marketing, await token(marketing, 'check-in'))));
    const location = (await payload(await request(marketing, '/me'))).active.checkInLocation;
    assert.match(location.address, /Madhuban, Tripura/);
    assert.ok(location.placeDistanceMetres > 0);
    assert.deepEqual(marketingRecord.checkInLocation, location);
    // Simulate an older GPS-only record for the manual address lookup.
    await AttendanceLocation.updateOne({ recordId: marketingRecord.id },
      { $unset: { 'point.address': 1, 'point.placeDistanceMetres': 1 } });
    lookupAvailable = true;
    const resolved = await payload(await request(admin, `/admin/records/${marketingRecord.id}/location`, { action: 'check-in' }));
    assert.equal(resolved.location.address, address);
    const checkoutOne = await token(sales, 'check-out');
    const checkoutTwo = await token(sales, 'check-out');
    assert.equal((await request(sales, '/me/check-out', { ...capture(checkoutOne), photo })).status, 422);
    lookupAvailable = false;
    const ends = await Promise.all([checkoutOne, checkoutTwo].map((value) => request(sales, '/me/check-out', capture(value, kolkata))));
    assert.deepEqual(ends.map(({ status }) => status).sort(), [200, 409]);
    const { record: completed } = await payload(ends.find(({ ok }) => ok));
    assert.equal(completed.workingDurationMinutes, 0);
    assert.ok(completed.checkOutAt);
    assert.equal(completed.checkInLocation.address, address);
    assert.equal(completed.checkOutLocation.address, localAddress);
    assert.equal(await AttendanceRecord.countDocuments(), 2);
    assert.equal(await AttendanceLocation.countDocuments(), 3);
    assert.equal((await payload(await request(admin, '/admin/overview'))).active, 1);

    const date = record.attendanceDate;
    const report = await payload(await request(admin, `/admin/records?from=${date}&to=${date}&employee=${sales.id}`));
    assert.equal(report.count, 1);
    assert.equal(report.rows[0].record.checkInPhotoAt, record.checkInAt);
    assert.equal(report.rows[0].record.checkInPhoto, undefined);
    assert.deepEqual(Buffer.from(await (await request(admin, adminPhotoPath)).arrayBuffer()), savedBytes);
    assert.equal(report.rows[0].record.checkInLocation.accuracy, 18);
    assert.equal(report.rows[0].record.checkOutLocation.address, localAddress);
    const data = await payload(await request(admin, `/admin/export?from=${date}&to=${date}&format=excel`));
    assert.equal(data.values.length, 3);
    assert.match(await (await request(sales, `/me/export?month=${date.slice(0, 7)}`)).text(), /TEST-SALES/);
    const pdf = await request(sales, `/me/export?month=${date.slice(0, 7)}&format=pdf`);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');

    assert.equal((await request(marketing, '/me/exceptions', { kind: 'check-out', attendanceDate: date, reason: 'Camera unavailable' })).status, 201);
    const { requests } = await payload(await request(admin, '/admin/exceptions'));
    const exception = requests[0];
    const correction = { userId: marketing.id, date, checkInAt: marketingRecord.checkInAt, checkOutAt: new Date().toISOString(),
      reason: 'Reviewed alternative attendance', exceptionId: exception._id };
    assert.equal((await request(sales, '/admin/corrections', correction)).status, 403);
    const corrected = await payload(await request(admin, '/admin/corrections', correction));
    assert.equal(corrected.record.checkOutMethod, 'approved-exception');
    assert.equal((await request(admin, '/admin/corrections', correction)).status, 409);
    const { audit } = await payload(await request(admin, '/admin/audit'));
    assert.equal(audit[0].before.open, true);
    assert.equal(audit[0].after.open, false);
    assert.equal(audit[0].actorId, admin.id);
    assert.equal(audit[0].before.checkInPhoto, undefined);
    assert.equal(audit[0].after.checkInThumbnail, undefined);

    const recordPath = `/admin/records/${record.id}`;
    assert.equal(report.canDelete, false);
    assert.equal((await payload(await request(administrator, '/admin/records'))).canDelete, true);
    assert.equal((await request(sales, recordPath, {}, 'DELETE')).status, 403);
    assert.equal((await request(admin, recordPath, {}, 'DELETE')).status, 403);
    assert.equal((await request(administrator, recordPath, undefined, 'DELETE')).status, 415);
    await payload(await request(administrator, recordPath, {}, 'DELETE'));
    assert.ok(!files.has(stored.checkInPhotoFile.publicId));
    assert.ok(!files.has(stored.checkInThumbnailFile.publicId));
    await payload(await request(administrator, recordPath, {}, 'DELETE'));
    assert.equal(await AttendanceLocation.countDocuments({ recordId: record.id }), 0);
    assert.equal((await request(administrator, adminPhotoPath)).status, 404);
    assert.equal((await payload(await request(sales, '/me'))).today, null);
    assert.equal((await request(sales, '/me/check-in', successfulLogin)).status, 409);
    const { record: replacement } = await payload(await request(sales, '/me/check-in', await reviewedLogin(sales, await token(sales, 'check-in'), kolkata)));
    assert.equal(replacement.attendanceDate, date);
    assert.notEqual(replacement.id, record.id);
    const openCheckoutToken = await token(sales, 'check-out');
    await payload(await request(administrator, `/admin/records/${replacement.id}`, {}, 'DELETE'));
    assert.equal((await payload(await request(sales, '/me'))).active, null);
    assert.equal((await request(sales, '/me/check-out', capture(openCheckoutToken))).status, 409);
    await payload(await request(sales, '/me/check-in', await reviewedLogin(sales, await token(sales, 'check-in'), kolkata)));
    const { audit: deletionAudit } = await payload(await request(administrator, `/admin/audit?employee=${sales.id}`));
    assert.equal(deletionAudit.length, 2);
    assert.ok(deletionAudit.every((entry) => entry.action === 'deleted' && entry.actorId === administrator.id && entry.before && entry.after === null));
    const marketingPhoto = `/admin/records/${marketingRecord.id}/photo`;
    assert.equal((await request(administrator, marketingPhoto)).status, 200);
    const beforeDelete = files.size;
    await payload(await request(administrator, `/${marketing.id}`, undefined, 'DELETE', 'employees'));
    assert.equal(files.size, beforeDelete - 2);
    assert.equal((await request(administrator, marketingPhoto)).status, 404);
    assert.equal((await request(administrator, marketingPhoto + '?size=thumbnail')).status, 404);

    const forgotten = await create('Forgotten', employee, 'Sales and Marketing');
    const midnight = new Date('2024-12-31T18:30:00Z');
    const previous = {
      userId: forgotten.id, employeeId: forgotten.employeeId, department: 'Sales and Marketing',
      timezone: 'Asia/Kolkata', attendanceDate: '2024-12-31', schedule: { ...defaultAttendancePolicy, start: '22:00', end: '06:00', breakMinutes: 15 },
      checkInAt: new Date('2024-12-31T16:30:00Z'), checkInMethod: 'browser-face-detection', open: true,
    };
    await t.test('only one automatic logout at local midnight, without a GPS point, even on an overnight schedule', async () => {
      const shift = await AttendanceRecord.create(previous);
      await closeDueAttendance(new Date(+midnight - 1), forgotten.id);
      assert.equal((await AttendanceRecord.findById(shift.id)).open, true);
      assert.deepEqual((await AttendanceRecord.findById(shift.id)).autoLogoutAt, midnight);
      await Promise.all([closeDueAttendance(midnight), closeDueAttendance(midnight, forgotten.id)]);
      const closed = await AttendanceRecord.findById(shift.id);
      assert.equal(closed.open, false);
      assert.equal(closed.checkOutMethod, 'automatic-midnight');
      assert.deepEqual(closed.checkOutAt, midnight);
      assert.equal(closed.workingDurationMinutes, 105);
      assert.equal(closed.autoLogoutAt, undefined);
      assert.equal(await AttendanceLocation.countDocuments({ recordId: shift.id, action: 'check-out' }), 0);
      const changes = await AttendanceAudit.find({ recordId: shift.id }).lean();
      assert.equal(changes.length, 1);
      assert.equal(changes[0].actorName, 'System');
      assert.equal(changes[0].action, 'automatic-logout');
      assert.equal(changes[0].before.open, true);
      assert.equal(changes[0].after.open, false);
      const query = `?from=2024-12-31&employee=${forgotten.id}&status=Automatic%20logout`;
      const report = await payload(await request(admin, '/admin/records' + query));
      assert.equal(report.count, 1);
      assert.equal(report.summary.complete, 1);
      assert.equal(report.summary.active, 0);
      assert.equal(report.summary.missing, 0);
      assert.equal(report.summary.minutes, 105);
      assert.equal(report.rows[0].record.checkOutLocation, undefined);
      assert.equal(report.rows[0].record.checkOutMethod, 'automatic-midnight');
      const { values } = await payload(await request(admin, '/admin/export' + query + '&format=excel'));
      assert.equal(values[1][values[0].indexOf('Automatic logout')], 'Yes');
      const own = await payload(await request(forgotten, '/me?month=2024-12'));
      assert.equal(own.active, null);
      assert.equal(own.rows[0].record.checkOutAt, midnight.toISOString());
      const edited = await payload(await request(admin, '/admin/corrections', {
        userId: forgotten.id, date: previous.attendanceDate, reason: 'Confirmed actual end of shift',
        checkInAt: previous.checkInAt.toISOString(), checkOutAt: '2024-12-31T18:00:00.000Z',
      }));
      assert.equal(edited.record.checkOutMethod, 'approved-exception');
      assert.equal(edited.record.workingDurationMinutes, 75);
      assert.equal((await payload(await request(admin, '/admin/records' + query))).count, 0);
    });

    await t.test('restart catches up missed nights without a browser, and a new login can start before the next sweep', async () => {
      const shift = await AttendanceRecord.create({ ...previous, attendanceDate: '2025-01-01', checkInAt: new Date('2025-01-01T05:00:00Z') });
      const stop = startAttendanceScheduler();
      await stop();
      const closed = await AttendanceRecord.findById(shift.id);
      assert.equal(closed.checkOutAt.toISOString(), '2025-01-01T18:30:00.000Z');
      assert.equal(closed.workingDurationMinutes, 795);
      const stale = await AttendanceRecord.create({ ...previous, attendanceDate: '2025-01-02', checkInAt: new Date('2025-01-02T18:29:58Z') });
      const login = await token(forgotten, 'check-in');
      const newShift = await payload(await request(forgotten, '/me/check-in', await reviewedLogin(forgotten, login, kolkata)));
      assert.ok(newShift.record.open);
      assert.equal((await AttendanceRecord.findById(stale.id)).workingDurationMinutes, 0);
      assert.equal(await AttendanceRecord.countDocuments({ userId: forgotten.id, open: true }), 1);
      assert.equal(await AttendanceAudit.countDocuments({ userId: forgotten.id, action: 'automatic-logout' }), 3);
      const checkoutToken = await token(forgotten, 'check-out');
      // Simulate a checkout started before midnight and submitted after the cutoff.
      const cutoff = nextAttendanceMidnight(new Date(newShift.record.checkInAt), 'Asia/Kolkata');
      const priorMidnight = new Date(+cutoff - 86400000);
      const priorLogin = new Date(+priorMidnight - 120000);
      await AttendanceRecord.updateOne({ _id: newShift.record.id }, { $set: {
        checkInAt: priorLogin, attendanceDate: attendanceDate(priorLogin, defaultAttendancePolicy), autoLogoutAt: priorMidnight,
      } });
      assert.equal((await request(forgotten, '/me/check-out', capture(checkoutToken, kolkata))).status, 409);
      const previousShift = await AttendanceRecord.findById(newShift.record.id);
      assert.equal(previousShift.checkOutMethod, 'automatic-midnight');
      assert.deepEqual(previousShift.checkOutAt, priorMidnight);
      assert.equal(await AttendanceLocation.countDocuments({ recordId: previousShift.id, action: 'check-out' }), 0);
      assert.ok(await token(forgotten, 'check-in'));
      const historical = await payload(await request(admin, '/admin/corrections', {
        userId: forgotten.id, date: '2025-01-03', reason: 'Approved missed login', checkInAt: '2025-01-03T05:00:00.000Z',
      }));
      assert.equal(historical.record.checkOutMethod, 'automatic-midnight');
      assert.equal(historical.record.checkOutAt, '2025-01-03T18:30:00.000Z');
      const manual = await AttendanceRecord.findOne({ userId: forgotten.id, attendanceDate: previous.attendanceDate });
      assert.equal(manual.checkOutMethod, 'approved-exception');
      assert.equal(manual.checkOutAt.toISOString(), '2024-12-31T18:00:00.000Z');
    });
    await t.test('planning, visibility, GPS enforcement, requests and payroll use the same calendar', async () => {
      const { notifyChanges } = await import('../src/routes/attendance-planning.js');
      const owner = await create('Payroll', await Role.create({ name: 'Super Admin' }));
      const { plan } = await payload(await request(admin, '/admin/planning'));
      const event = { name: 'Engineering week', department: 'Engineering', type: 'Company', paid: true,
        start: '2025-01-01', end: '2025-01-02', id: 'event', description: 'Office closed' };
      const office = { name: 'East', department: 'Engineering', address: 'Main road', radius: 100, id: 'office',
        latitude: 23.75, longitude: 91.28 };
      const update = { ...plan, events: [event], allowance: 3,
        weekly: [{ department: '', days: [0], alternate: true }], offices: [office], restricted: ['Engineering'], enabled: true };
      const change = (plan) => request(admin, '/admin/planning', { plan }, 'PUT');
      assert.equal((await request(customer, '/schedule')).status, 403);
      assert.equal((await request(engineer, '/admin/planning', { plan: update }, 'PUT')).status, 403);
      assert.equal((await change({ ...update, offices: [] })).status, 422);
      assert.equal((await change({ ...update, events: [event, { ...event, id: 'duplicate', department: '' }] })).status, 422);
      await payload(await change(update));
      assert.equal((await change(update)).status, 409);
      const schedule = await payload(await request(engineer, '/schedule?month=2025-01'));
      assert.equal(schedule.schedule.events.length, 1);
      assert.equal(schedule.rows.find((d) => d.date === event.start).off.name, event.name);
      assert.equal((await payload(await request(sales, '/schedule?month=2025-01'))).schedule.events.length, 0);
      assert.equal((await request(engineer, '/me')).status, 403);
      const sent = [];
      const people = [{ department: 'Engineering', email: 'engineering@example.invalid' }, { department: 'Marketing' }];
      await notifyChanges(people, [], [event], { sendMail: async (message) => sent.push(message.to) });
      assert.deepEqual(sent, ['engineering@example.invalid']);
      for (const [user, path] of [[engineer, '/schedule'], [admin, '/admin']]) {
        const calendarPdf = await request(user, path + '/holidays.pdf?year=2025');
        assert.equal(Buffer.from(await calendarPdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
      }
      await payload(await change({ ...update, revision: 1, teams: [...plan.teams, 'Engineering'] }));
      const own = await payload(await request(engineer, '/me?month=2025-01'));
      assert.equal(own.policy.planning, undefined);
      assert.equal(own.schedule.officeOnly, true);
      assert.equal(own.rows.find((d) => d.date === '2025-01-11').status, 'Weekly off');
      assert.equal(own.rows.find((d) => d.date === '2025-01-25').status, 'Weekly off');
      assert.equal(own.rows.find((d) => d.date === '2025-01-04').status, 'Absent');
      const loginToken = await token(engineer, 'check-in');
      assert.equal((await request(engineer, '/me/location-preview', { ...capture(loginToken, kolkata), action: 'check-in' })).status, 422);
      const reviewed = await reviewedLogin(engineer, loginToken);
      const login = await payload(await request(engineer, '/me/check-in', reviewed));
      assert.equal(login.record.checkInLocation.fence.distance, 0);
      assert.equal((await request(engineer, '/me/check-out', capture(await token(engineer, 'check-out'), kolkata))).status, 422);
      assert.equal((await payload(await request(engineer, '/me/check-out', capture(await token(engineer, 'check-out'))))).record.open, false);
      const leave = (attendanceDate, leaveType) => request(engineer, '/me/exceptions', { attendanceDate, leaveType, reason: 'Annual leave', kind: 'leave' });
      assert.equal((await leave('2025-01-02', 'Unpaid')).status, 409);
      async function approve(date, type, expected = 200, reject = false) {
        const reply = await leave(date, type);
        assert.equal(reply.status, 201);
        const { exception } = (await reply.json()).data;
        const result = await request(admin, '/admin/corrections', { date, exceptionId: exception._id, userId: engineer.id, reason: 'Reviewed request', reject });
        assert.equal(result.status, expected);
      }
      await approve('2025-01-03', 'Unpaid');
      await approve('2025-01-04', 'Sick');
      await approve('2025-01-06', 'Unpaid half day');
      await approve('2025-01-07', 'Casual');
      await approve('2025-01-08', 'Emergency', 200, true);
      await payload(await request(admin, '/admin/corrections', { date: event.start, userId: engineer.id,
        checkInAt: '2025-01-01T05:00:00.000Z', checkOutAt: '2025-01-01T11:00:00.000Z', reason: 'Worked on holiday' }));
      await approve('2025-01-09', 'Compensatory');
      await approve('2025-01-10', 'Compensatory', 409);
      const month = await payload(await request(admin, '/admin/month?month=2025-01&employee=' + engineer.id));
      assert.equal(month.rows.find((r) => r.date === '2025-01-06').status, 'Half day');
      assert.equal(month.summary.leave, 5);
      const path = '/attendance/' + engineer.id + '?period=2025-01';
      assert.equal((await request(engineer, path, undefined, 'GET', 'payroll')).status, 403);
      const payroll = await payload(await request(owner, path, undefined, 'GET', 'payroll'));
      assert.equal(payroll.loss, 1.5);
      assert.equal(payroll.paid, 29.5);
      assert.equal(payroll.sick, 1);
      assert.equal(payroll.casual, 1);
      assert.equal(payroll.weekly, 6);
      await approve('2025-01-13', 'Paid');
      await approve('2025-01-14', 'Half day', 409);
      const latest = (await payload(await request(admin, '/admin/planning'))).plan;
      await payload(await change({ ...latest, events: [] }));
      assert.equal((await payload(await request(engineer, '/schedule'))).schedule.events.length, 0);
    });
  } finally {
    await new Promise((resolve) => geocoder.close(resolve));
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (redis && redis.status !== 'wait') await redis.quit();
  }
});
