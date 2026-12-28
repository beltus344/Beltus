const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');
const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const button = (scope, name) => scope.getByRole('button', { name, exact: true }).first();
const snap = process.env.BELTUS_TEST_SCREENSHOTS;

function exampleWorkbook() {
  const PizZip = require('pizzip');
  const zip = new PizZip();
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  zip.file('xl/workbook.xml', '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets><sheet name="Holidays" sheetId="1" r:id="rId1"/></sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  const rows = [['Name','Start'],['New year','2027-01-01']].map((row, n) =>
    '<row r="' + (n + 1) + '">' + row.map((cell, i) => '<c r="' + 'AB'[i] + (n + 1) + '" t="inlineStr"><is><t>' + cell + '</t></is></c>').join('') + '</row>').join('');
  zip.file('xl/worksheets/sheet1.xml', '<worksheet xmlns="' + ns + '"><sheetData>' + rows + '</sheetData></worksheet>');
  return zip.generate({ type: 'nodebuffer' });
}
const policy = { timezone: 'Asia/Kolkata', start: '10:30', end: '19:00', workingDays: [1,2,3,4,5,6], holidays: [],
  minimumMinutes: 390, graceMinutes: 15, breakMinutes: 30, exceptionsEnabled: true, locationRetentionDays: 30 };
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: policy.timezone }).format(new Date());
const place = { address: 'Ghosh Para, West Bengal, India', placeDistanceMetres: 1310 };
const employee = { userId: 'person', employeeId: 'BL-100110DEC26', name: 'Anita Shah', email: 'employee@example.invalid', department: 'Sales and Marketing' };
const summary = { total: 18, present: 14, late: 2, active: 9, complete: 5, absent: 2, early: 1, average: 467, missing: 0,
  pendingExceptions: 2, repeatedFailures: 0, today, leave: 1, minutes: 5240, percentage: 88 };

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(14000);
  let role = 'employee';
  let pageAccess = {};
  const holiday = { id: 'one', name: 'Company day', start: today, end: today, department: '', type: 'Company', paid: true, description: 'Office closed' };
  let plan = { revision: 0, offices: [], enabled: false, restricted: [], teams: [employee.department], events: [holiday], weekly: [],
    allowance: 18, weeklyPaid: true, deductAbsence: false };
  const errors = [];
  const logins = [];
  let mode = 'slow';
  let release;
  let record = null;
  page.on('console', (entry) => { if (entry.type() === 'error' && !entry.text().includes('Failed to load resource')) console.log(entry.text().slice(0,360)); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const image = new Image();
      image.src = '/chat-avatar.jpg';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 720;
      canvas.getContext('2d').drawImage(image, 0, 0, 720, 720);
      window.camera = canvas;
      return canvas.captureStream(15);
    };
    navigator.geolocation.getCurrentPosition = (resolve, reject) => {
      if (window.denyGPS) return reject({ code: 1 });
      resolve({ coords: { latitude: 22.62, longitude: 88.47, accuracy: 14 }, timestamp: Date.now() });
    };
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const api = url.pathname.slice('/api/v1'.length);
    const respond = (data) => route.fulfill({ json: { ok: true, data } });
    if (api === '/attendance/admin/planning' && route.request().method() === 'PUT') {
      plan = route.request().postDataJSON().plan;
      plan.revision++;
      return respond({ revision: plan.revision });
    }
    if (api.endsWith('/photo')) return route.fulfill({ path: 'public/chat-avatar.jpg', contentType: 'image/jpeg' });
    if (api === '/attendance/me/location-preview') {
      if (mode === 'slow') await new Promise((resolve) => { release = resolve; });
      if (mode === 'empty') return respond({ address: null });
      if (mode === 'error') return route.fulfill({ status: 422, json: { ok: false, error: { message: 'Place unavailable' } } });
      return respond({ ...place, reviewToken: 'approved' });
    }
    if (api === '/attendance/me/check-in' || api === '/attendance/me/check-out') {
      const input = route.request().postDataJSON();
      logins.push(input);
      const now = new Date().toISOString();
      record = api.endsWith('check-in') ? { id: 'logged', attendanceDate: today, open: true, checkInAt: now,
        checkInPhotoAt: now, timezone: policy.timezone, checkInLocation: { ...input.location, ...place } }
        : { ...record, open: false, checkOutAt: now, workingDurationMinutes: 12, checkOutLocation: { ...input.location, ...place } };
      return respond({ record });
    }
    const user = { pageAccess, id: role, name: 'Testing User', email: 'tester@example.invalid', role, employeeProfile: { designation: 'Sales Executive' } };
    const rows = Array.from({ length: 28 }, (_, i) => ({
      ...employee, date: today.slice(0,8) + String(28-i).padStart(2,'0'), status: i < 2 ? '—' : ['Present','Present','Late','Absent','On Leave','Holiday','Present'][i%7],
      record: null,
    }));
    const records = ['Pending Checkout', 'Absent', 'Late', 'On Leave'].map((status, index) => ({
      ...employee, userId: String(index), date: today, status, name: ['Anita Shah', 'Rohit Das', 'Ravi Dutta', 'Priya Roy'][index],
      record: index % 2 ? null : { ...record, id: String(index), open: !index, checkOutAt: index ? record?.checkOutAt : null,
        checkOutLocation: index ? record?.checkOutLocation : null, workingDurationMinutes: index ? 421 : null },
    }));
    const automatic = { id: 'midnight', open: false, attendanceDate: rows[2].date, timezone: policy.timezone,
      checkInAt: rows[2].date + 'T12:30:00Z', checkOutAt: rows[2].date + 'T18:30:00Z',
      checkOutMethod: 'automatic-midnight', workingDurationMinutes: 330 };
    rows[2].record = automatic;
    records[2] = { ...records[2], date: automatic.attendanceDate, record: automatic };
    return respond({
      '/auth/me': { user }, '/page-access/me': { pages: pageAccess, designation: 'Sales Executive' }, '/projects': { projects: [] },
      '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 }, '/employees/me/offer-letter': { available: false },
      '/attendance/access': { canMark: role === 'employee', canManage: role === 'admin' },
      '/attendance/me': { policy, summary, rows, businessDate: today, noticeVersion: 'test', addressLookupEnabled: true,
        schedule: { events: [holiday], upcoming: [holiday], todayOff: holiday }, balance: { remaining: 16, year: 2026, credits: [] },
        requests: [], active: record?.open ? record : null, today: record },
      '/attendance/me/capture': { token: 'initial' },
      '/payroll/employees': [{ ...employee, id: 'person' }],
      '/payroll/payslips': { items: [], total: 0 },
      '/payroll/attendance/person': { enabled: true, loss: 1.5, sick: 1, casual: 2, holidays: 1, weekly: 6, absent: 0, beforeJoining: 0 },
      '/attendance/admin/overview': { ...summary, upcoming: [holiday], teams: plan.teams },
      '/attendance/admin/planning': { plan, teams: [employee.department, 'Information Technology'], mailEnabled: true, workingDays: policy.workingDays },
      '/attendance/admin/month': { days: rows.slice().reverse().map((row, i) => ({ ...summary, minutes: (i % 7)*123, date: row.date, off: [] })),
        employees: [employee], rows, from: rows.at(-1).date, to: rows[0].date, summary },
      '/attendance/admin/records': { rows: records, page: 1, employees: [employee], count: records.length, from: today, to: today, policy, summary, canDelete: true, addressLookupEnabled: true },
      '/attendance/admin/settings': policy, '/attendance/admin/exceptions': { requests: [] }, '/attendance/admin/audit': { audit: [] },
    }[api] || {});
  });

  const nav = page.locator('#crm-navigation');
  const attendance = button(nav, 'Attendance Management');
  const submenu = nav.getByRole('group', { name: 'Attendance Management sections' });
  async function chooseAttendance(name) {
    const mobile = page.viewportSize().width <= 850;
    if (mobile && !(await nav.isVisible())) await button(page, 'Open navigation').click();
    if (await attendance.getAttribute('aria-expanded') !== 'true') await attendance.click();
    await button(submenu, name).click();
    if (mobile) await nav.waitFor({ state: 'hidden' });
    assert.equal(await nav.locator('[aria-current="page"]').getAttribute('aria-label'), name);
    assert.equal(await page.locator('.attendance-workspace .att-tabs').count(), 0);
  }
  const dialog = page.locator('.att-dialog');
  async function screen(name, width) {
    await page.setViewportSize({ width, height: width > 600 ? 950 : 840 });
    await page.waitForTimeout(name === 'attendanceSidebar' ? 280 : 130);
    if (name === 'attendanceSidebar') {
      assert.equal((await nav.boundingBox()).x, 0);
      assert.equal(await submenu.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true);
    }
    const overflow = await page.evaluate(() => Array.from(document.querySelectorAll('.crm-content,.attendance-workspace, .att-panel,dialog[open],.att-tabs,.attendance-table-wrap,.att-shift,.att-stack'))
      .filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => [el.className, el.clientWidth, el.scrollWidth]));
    assert.deepEqual(overflow, [], name + ' at ' + width + 'px ' + JSON.stringify(overflow));
    if (snap) await page.screenshot({ path: snap + '/' + name + width + '.png' });
  }
  try {
    await page.goto(base + '/portal');
    await button(nav, 'My Attendance').click();
    assert.equal(await attendance.count(), 0);
    await button(page, 'Start login').waitFor();
    for (const width of [1440, 1024, 768, 320, 390]) await screen('employee', width);
    await page.locator('.attendance-day').first().click();
    await button(dialog, 'Close').click();
    await button(page, 'Requests').click();
    await page.locator('[name=kind]').selectOption('leave');
    await page.locator('[name=leaveType]').selectOption('Sick');
    await page.locator('[name=reason]').fill('Test request');
    await page.reload();
    assert.equal(await page.locator('[name=reason]').inputValue(), 'Test request');
    assert.equal(await page.locator('[name=leaveType]').inputValue(), 'Sick');
    await button(page, 'Holidays').click();
    await page.getByText('Annual PDF').waitFor();
    await screen('employeeHolidays', 320);
    await button(page, 'Calendar').click();
    await page.getByRole('checkbox').check();
    await button(page, 'Start login').click();
    await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
    await button(page, 'Capture photo').click();
    await page.getByText('Finding a nearby place…').waitFor();
    const login = button(dialog, 'Log in');
    assert.equal(await login.isDisabled(), true);
    mode = 'empty';
    release();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await login.isDisabled(), true);
    mode = 'error';
    await button(page, 'Retry GPS').click();
    await dialog.getByText('Place unavailable').waitFor();
    assert.equal(await login.isDisabled(), true);
    await page.evaluate(() => { window.denyGPS = true; });
    await button(page, 'Retry GPS').click();
    await dialog.getByText(/permission was denied/).waitFor();
    assert.equal(await login.isDisabled(), true);
    await page.evaluate(() => { window.denyGPS = false; });
    mode = 'ready';
    await button(page, 'Retry GPS').click();
    await dialog.getByText(place.address).waitFor();
    await dialog.getByText('22.620000, 88.470000').waitFor();
    await dialog.getByText('Accuracy ±14 m').waitFor();
    mode = 'slow';
    await button(page, 'Refresh GPS').click();
    await page.getByText('Finding a nearby place…').waitFor();
    assert.equal(await login.isDisabled(), true);
    assert.equal(await dialog.getByText(place.address).count(), 0);
    mode = 'ready';
    release();
    await dialog.getByText(place.address).waitFor();
    await screen('review', 390);
    assert.equal(logins.length, 0);
    await login.click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(logins[0].token, 'approved');
    assert.match(logins[0].photo, /^\/9j/);
    await page.getByText('Login location').waitFor();
    await page.reload();
    await page.locator('.att-consent input').check();
    await button(page, 'Start logout').click();
    await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
    await button(page, 'Capture photo').click();
    await button(dialog, 'Logout').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(logins[1].photo, undefined);
    await button(page, 'History').click();
    await page.getByText('Automatic logout', { exact: true }).waitFor();
    await page.getByText('No location was captured.').waitFor();
    const completed = record;
    record = { ...record, open: true, checkOutAt: null, checkOutLocation: null, autoLogoutAt: new Date(Date.now() + 1800).toISOString() };
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await button(page, 'Start logout').waitFor();
    await page.locator('.att-consent input').check();
    record = null;
    await button(page, 'Start login').waitFor();
    assert.equal(await page.locator('.att-consent input').isChecked(), false);
    assert.equal(logins.length, 2);
    record = completed;
    console.log('Employee photo, location gate, retry, login and logout passed.');
    role = 'admin';
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(base + '/portal');
    assert.equal(await attendance.getAttribute('aria-expanded'), 'false');
    assert.equal(await submenu.count(), 0);
    await attendance.click();
    await submenu.waitFor();
    assert.equal(await submenu.getByRole('button').count(), 9);
    await button(submenu, 'Leave requests').getByText('2').waitFor();
    assert.equal(await button(submenu, 'Records').getAttribute('aria-current'), 'page');
    await attendance.click();
    assert.equal(await submenu.count(), 0);
    await button(page, 'Collapse sidebar').click();
    await attendance.click();
    await submenu.waitFor();
    assert.equal(await nav.getAttribute('data-compact'), 'false');
    await button(page, 'Collapse sidebar').click();
    await button(page, 'Expand sidebar').click();
    await chooseAttendance('Leave requests');
    await page.getByText('No pending requests.').waitFor();
    await chooseAttendance('Audit log');
    await page.getByText('Attendance changes').waitFor();
    await chooseAttendance('Records');
    await page.getByText(place.address).first().waitFor();
    const automaticCell = page.locator('td[data-label="Logout & location"]').filter({ hasText: 'Automatic logout' });
    await automaticCell.getByText('12:00 AM').waitFor();
    await automaticCell.getByText('No location was captured.').waitFor();
    assert.equal(await automaticCell.getByRole('button').count(), 0);
    assert.ok((await page.locator('select[name="status"] option').allTextContents()).includes('Automatic logout'));
    for (const width of [1440, 1280, 1024, 768, 320, 390]) await screen('admin', width);
    await button(page, 'Export attendance').click();
    await button(dialog, 'Excel').waitFor();
    await button(dialog, 'Close').click();
    await page.locator('.attendance-table').scrollIntoViewIfNeeded();
    await automaticCell.scrollIntoViewIfNeeded();
    await screen('rows', 390);
    await page.locator('.attendance-photo').first().click();
    await button(page, 'Close photo').click();
    await button(page, 'Filters').click();
    await screen('filters', 390);
    await button(page, 'Apply').click();
    await page.locator('.attendance-location').first().click();
    await dialog.getByText(place.address).waitFor();
    await button(dialog, 'Close').click();
    await page.locator('.attendance-row-actions summary').first().click();
    await button(page, 'Correct').click();
    await dialog.locator('textarea').fill('Correction test');
    await screen('correction', 320);
    await button(dialog, 'Close').click();
    await button(page, 'Open navigation').click();
    await attendance.click();
    assert.equal(await submenu.count(), 0);
    await attendance.click();
    await submenu.waitFor();
    await screen('attendanceSidebar', 390);
    await screen('attendanceSidebar', 320);
    await chooseAttendance('Settings');
    await page.getByText('Attendance settings').waitFor();
    await screen('settings', 390);
    await page.getByText('Weekly offs & leave policy').waitFor();
    await page.getByText('2nd & 4th Saturday').click();
    await screen('policy', 320);
    await chooseAttendance('Holidays');
    await button(page, 'Add holiday').click();
    await dialog.getByLabel('Holiday name').fill('Holi');
    await screen('holidayForm', 320);
    await page.reload();
    assert.equal(await dialog.getByLabel('Holiday name').inputValue(), 'Holi');
    await button(dialog, 'Close').click();
    await button(page, 'Import').click();
    await dialog.locator('input[type=file]').setInputFiles({ name: 'holidays.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: exampleWorkbook() });
    await dialog.getByText('New year', { exact: true }).waitFor();
    await dialog.locator('input[type=file]').setInputFiles({ name: 'holidays.csv', mimeType: 'text/csv',
      buffer: Buffer.from('Name,Start,End,Type,Department,Paid,Description\nHoli,2027-03-22,2027-03-22,Festival,,Yes,Office closed') });
    await dialog.getByText('Holi', { exact:true }).waitFor();
    await button(dialog, 'Publish holidays').click();
    await page.waitForFunction(() => !document.querySelector('.att-dialog[open]'));
    assert.equal(plan.events.length, 2);
    await page.getByText('Holi', { exact: true }).waitFor();
    await button(page, 'Dismiss notification').click();
    await chooseAttendance('Office & geofence');
    await button(page, 'Add office').click();
    await dialog.getByLabel('Office name').fill('Main office');
    await dialog.getByLabel('Office address').fill('Kolkata');
    await button(dialog, 'Use my location').click();
    await button(dialog, 'Load OpenStreetMap').click();
    await dialog.locator('.leaflet-container').waitFor();
    await dialog.locator('.leaflet-container').click({ position: { x: 140, y: 110 } });
    await screen('office', 320);
    await button(dialog, 'Save office').click();
    await page.waitForFunction(() => !document.querySelector('.att-dialog[open]'));
    assert.equal(plan.offices.length, 1);
    assert.ok(plan.offices[0].latitude > 22);
    await button(page, 'Dismiss notification').click();
    for (const name of ['Overview', 'Calendar', 'Reports', 'Holidays', 'Office & geofence']) {
      await chooseAttendance(name);
      await page.locator('.attendance-workspace .att-panel').first().waitFor();
      for (const width of [320,390,768,1024,1440]) await screen(name.replaceAll(' ', ''), width);
    }
    await chooseAttendance('Overview');
    await button(page, 'View present employees').click();
    await button(submenu, 'Records').and(nav.locator('[aria-current="page"]')).waitFor();
    await page.setViewportSize({ width: 768, height: 950 });
    await button(page, 'Open navigation').click();
    await screen('attendanceSidebar', 768);
    await chooseAttendance('Calendar');
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(base + '/employee-payments');
    await page.locator('select[name="employee"]').selectOption('person');
    await page.getByText(/Synced from attendance/).waitFor();
    const paid = page.locator('input[name="daysPaid"]');
    const monthly = Number(await page.locator('input[name="daysInMonth"]').inputValue());
    assert.equal(await paid.inputValue(), String(monthly - 1.5));
    await page.locator('input[name="lossOfPay-availed"]').fill('3');
    assert.equal(await paid.inputValue(), String(monthly - 3));
    await button(page, 'Reset to attendance').click();
    await page.getByText(/Synced from attendance/).waitFor();
    assert.equal(await paid.inputValue(), String(monthly - 1.5));
    role = 'employee';
    pageAccess = { 'attendance-management': 'view' };
    await page.setViewportSize({ width: 390, height: 840 });
    await page.goto(base + '/portal');
    await button(page, 'Open navigation').click();
    await attendance.click();
    await submenu.waitFor();
    assert.equal(await button(submenu, 'Settings').count(), 0);
    assert.equal(await submenu.getByRole('button').count(), 8);
    await chooseAttendance('Holidays');
    await page.getByText('Annual PDF').waitFor();
    assert.equal(await button(page, 'Add holiday').count(), 0);
    await button(page, 'Open navigation').click();
    await button(nav, 'My Attendance').click();
    await page.locator('.att-tabs').waitFor();
    assert.equal(await nav.locator('#sections-attendance-management').count(), 0);
    assert.deepEqual(errors, []);
    console.log('Admin records, map, corrections, settings and responsive sizes passed.');
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText()).slice(-700));
    throw error;
  } finally { await browser.close(); }
}
test().catch((error) => { console.error(error); process.exitCode = 1; });
