const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');
const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const button = (scope, name) => scope.getByRole('button', { name, exact: true }).first();
const snap = process.env.BELTUS_TEST_SCREENSHOTS;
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
  const errors = [];
  const logins = [];
  let mode = 'slow';
  let release;
  let record = null;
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
    const user = { id: role, name: 'Testing User', email: 'tester@example.invalid', role, employeeProfile: { designation: 'Sales Executive' } };
    const rows = Array.from({ length: 28 }, (_, i) => ({
      ...employee, date: today.slice(0,8) + String(28-i).padStart(2,'0'), status: i < 2 ? '—' : ['Present','Present','Late','Absent','On Leave','Holiday','Present'][i%7],
      record: null,
    }));
    const records = ['Pending Checkout', 'Absent', 'Late', 'On Leave'].map((status, index) => ({
      ...employee, userId: String(index), date: today, status, name: ['Anita Shah', 'Rohit Das', 'Ravi Dutta', 'Priya Roy'][index],
      record: index % 2 ? null : { ...record, id: String(index), open: !index, checkOutAt: index ? record?.checkOutAt : null,
        checkOutLocation: index ? record?.checkOutLocation : null, workingDurationMinutes: index ? 421 : null },
    }));
    return respond({
      '/auth/me': { user }, '/page-access/me': { pages: {}, designation: 'Sales Executive' }, '/projects': { projects: [] },
      '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 }, '/employees/me/offer-letter': { available: false },
      '/attendance/access': { canMark: role === 'employee', canManage: role === 'admin' },
      '/attendance/me': { policy, summary, rows, businessDate: today, noticeVersion: 'test', addressLookupEnabled: true,
        requests: [], active: record?.open ? record : null, today: record },
      '/attendance/me/capture': { token: 'initial' },
      '/attendance/admin/overview': summary,
      '/attendance/admin/records': { rows: records, page: 1, employees: [employee], count: records.length, from: today, to: today, policy, summary, canDelete: true, addressLookupEnabled: true },
      '/attendance/admin/settings': policy, '/attendance/admin/exceptions': { requests: [] }, '/attendance/admin/audit': { audit: [] },
    }[api] || {});
  });

  const nav = page.locator('#crm-navigation');
  const dialog = page.locator('.att-dialog');
  async function screen(name, width) {
    await page.setViewportSize({ width, height: width > 600 ? 950 : 840 });
    await page.waitForTimeout(130);
    const overflow = await page.evaluate(() => Array.from(document.querySelectorAll('.crm-content,.attendance-workspace, .att-panel,dialog[open],.att-tabs,.attendance-table-wrap,.att-shift,.att-stack'))
      .filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => [el.className, el.clientWidth, el.scrollWidth]));
    assert.deepEqual(overflow, [], name + ' at ' + width + 'px ' + JSON.stringify(overflow));
    if (snap) await page.screenshot({ path: snap + '/' + name + width + '.png' });
  }
  try {
    await page.goto(base + '/portal');
    await button(nav, 'My Attendance').click();
    await button(page, 'Start login').waitFor();
    for (const width of [1440, 1024, 768, 320, 390]) await screen('employee', width);
    await page.locator('.attendance-day').first().click();
    await button(dialog, 'Close').click();
    await button(page, 'Requests').click();
    await page.locator('[name=reason]').fill('Test request');
    await page.reload();
    assert.equal(await page.locator('[name=reason]').inputValue(), 'Test request');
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
    console.log('Employee photo, location gate, retry, login and logout passed.');
    role = 'admin';
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(base + '/portal');
    await button(nav, 'Attendance Management').click();
    await page.getByText(place.address).first().waitFor();
    for (const width of [1440, 1280, 1024, 768, 320, 390]) await screen('admin', width);
    await button(page, 'Export attendance').click();
    await button(dialog, 'Excel').waitFor();
    await button(dialog, 'Close').click();
    await page.locator('.attendance-table').scrollIntoViewIfNeeded();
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
    await button(page, 'Settings').click();
    await page.getByText('Attendance settings').waitFor();
    await screen('settings', 390);
    assert.deepEqual(errors, []);
    console.log('Admin records, map, corrections, settings and responsive sizes passed.');
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText()).slice(-700));
    throw error;
  } finally { await browser.close(); }
}
test().catch((error) => { console.error(error); process.exitCode = 1; });
