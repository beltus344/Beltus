import { privateStorage, storageEnv } from './private-storage.fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import sharp from 'sharp';
import { attendanceDate, attendanceFlags, calendarDay, defaultAttendancePolicy, isEligibleDepartment, noticeVersion, workDuration } from '../src/services/attendance-policy.js';

test('combined department is matched exactly and work can cross midnight', () => {
  assert.equal(isEligibleDepartment(' sales AND marketing '), true);
  assert.equal(isEligibleDepartment('Engineering'), false);
  assert.equal(isEligibleDepartment('Marketing'), false);
  const policy = { ...defaultAttendancePolicy, start: '22:00', end: '06:00', graceMinutes: 10, breakMinutes: 30 };
  const start = new Date('2026-12-17T16:35:00Z');
  const end = new Date('2026-12-18T00:15:00Z');
  const date = attendanceDate(end, policy);
  const minutes = workDuration(start, end, policy.breakMinutes);
  assert.equal(date, '2026-12-17');
  assert.equal(minutes, 430);
  const record = { checkInAt: start, checkOutAt: end, attendanceDate: date, timezone: policy.timezone, schedule: policy, workingDurationMinutes: minutes };
  assert.deepEqual(attendanceFlags(record, end), { late: false, early: true, missingCheckout: false, belowMinimum: false });
  assert.equal(attendanceFlags({ ...record, checkOutAt: null }, new Date('2026-12-18T00:31:00Z')).missingCheckout, true);
  assert.equal(calendarDay('2026-12-18', policy, '2026-12-18'), '—');
  assert.equal(calendarDay('2026-12-17', policy, '2026-12-18'), 'Absent');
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
  const { AttendanceRecord, AttendanceLocation } = await import('../src/models/attendance.model.js');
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
  } finally {
    await new Promise((resolve) => geocoder.close(resolve));
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (redis && redis.status !== 'wait') await redis.quit();
  }
});
