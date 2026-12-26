const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');

const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const button = (scope, name) => scope.getByRole('button', { name, exact: true }).first();

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  page.setDefaultTimeout(35000);
  const errors = [];
  const writes = [];
  let user = { id: 'admin', role: 'admin', name: 'Test User', email: 'user@example.invalid' };
  const admin = user;
  const sidebar = page.locator('#crm-navigation');
  const nav = (name) => button(sidebar, name).click();
  const active = (name) => sidebar.locator('[aria-current="page"][aria-label="' + name + '"]').waitFor({ state: 'attached' });
  const field = (name) => page.locator('[name="' + name + '"]').first();
  const reload = () => page.reload({ waitUntil: 'domcontentloaded' });
  const value = async (name, expected) => assert.equal(await field(name).inputValue(), expected, name);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const api = url.pathname.slice('/api/v1'.length);
    if (route.request().method() !== 'GET') {
      writes.push(api);
      if (api === '/packages') {
        return route.fulfill({ json: { ok: true, data: {
          package: { ...route.request().postDataJSON(), _id: 'test-package' },
        } } });
      }
    }
    const data = {
      '/auth/me': { user },
      '/page-access/me': { pages: user.pageAccess || {}, designation: user.employeeProfile?.designation },
      '/projects': { projects: [] },
      '/packages': { packages: [] },
      '/blogs/admin': { blogs: [] },
      '/clients': { clients: [{
        id: 'customer', name: 'Test Client', clientId: 'CLI-DEMO', email: 'client@example.invalid',
        status: 'Active', company: 'Original company',
      }] },
      '/quotes': { quotes: [] },
      '/quotes/portal': { quotes: [] },
      '/employees': { employees: [] },
      '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 },
      '/employees/me/offer-letter': { available: false },
      '/payroll/employees': [{ id: 'staff', employeeId: 'BL-DEMO', name: 'Test Employee', designation: 'Designer' }],
      '/payroll/payslips': { items: [], total: 0 },
    }[api] || {};
    return route.fulfill({ json: { ok: true, data } });
  });

  try {
    await page.goto(base + '/portal');
    await nav('Packages');
    await reload();
    await active('Packages');
    await button(page, 'Add package').click();
    await field('name').fill('New package');
    await field('price').fill('1200');
    await field('features').fill('First\nSecond');
    await field('support').selectOption(' ');
    await field('support').fill('Extended support');
    await reload();
    await value('name', 'New package');
    await value('price', '1200');
    await value('features', 'First\nSecond');
    await value('support', 'Extended support');
    assert.deepEqual(writes, []);
    const submitted = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/packages'));
    await button(page, 'Save package').click();
    const payload = (await submitted).postDataJSON();
    assert.equal(payload.name, 'New package');
    assert.equal(payload.support, 'Extended support');
    assert.deepEqual(payload.features, ['First', 'Second']);
    await button(page, 'Save package').waitFor({ state: 'detached' });
    assert.deepEqual(writes.splice(0), ['/packages']);
    await reload();
    await button(page, 'Add package').click();
    await value('name', '');
    await field('name').fill('Cancelled');
    await button(page, 'Cancel').click();
    await reload();
    await button(page, 'Add package').click();
    await value('name', '');
    await button(page, 'Cancel').click();
    console.log('Package selection, custom fields and cancellation passed.');

    await nav('Blog Management');
    await button(page, 'New post').click();
    const title = page.getByPlaceholder('Give your post a title');
    await title.fill('My test draft');
    const article = page.locator('.ProseMirror');
    await article.fill('Testing rich text');
    await reload();
    assert.equal(await title.inputValue(), 'My test draft');
    await article.getByText('Testing rich text').waitFor();
    await button(page, 'Close editor').click();
    console.log('Blog editor passed.');

    await nav('Clients');
    await button(page, 'Edit details').click();
    await field('company').fill('Changed company');
    await field('password').fill('Private password');
    await reload();
    await value('company', 'Changed company');
    await value('password', '');
    await button(page.getByRole('dialog'), 'Close').click();
    await nav('Employees');
    await button(page, 'Add employee').click();
    await field('name').fill('Test Employee');
    await field('email').fill('employee@example.invalid');
    await field('parentOrHusbandName').fill('Test Parent');
    await page.getByRole('radio', { name: 'Mother' }).check();
    await field('aadhaarNumber').fill('9999 8888 0000');
    await field('address').fill('123 Example Street');
    await field('qualificationName').fill('Specialist');
    await field('profileImage').setInputFiles({
      name: 'avatar.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXTYAAAAASUVORK5CYII=', 'base64'),
    });
    await field('experienceYears').selectOption('2');
    await field('previousSalarySlip').setInputFiles({
      name: 'salary.pdf', mimeType: 'application/pdf', buffer: Buffer.from('test salary'),
    });
    const waitForAttachments = (total) => page.waitForFunction(async (count) => {
      const db = await new Promise((resolve) => {
        const request = indexedDB.open('beltus-pending-attachments');
        request.onsuccess = () => resolve(request.result);
      });
      const request = db.transaction('files').objectStore('files').count();
      db.close();
      return new Promise((resolve) => { request.onsuccess = () => resolve(request.result === count); });
    }, total);
    await waitForAttachments(2);
    await reload();
    await value('name', 'Test Employee');
    await value('email', 'employee@example.invalid');
    await value('parentOrHusbandName', 'Test Parent');
    assert.ok(await page.getByRole('radio', { name: 'Mother' }).isChecked());
    assert.equal(await page.getByLabel('Mother’s name').inputValue(), 'Test Parent');
    await value('aadhaarNumber', '');
    await value('address', '123 Example Street');
    await value('qualificationName', 'Specialist');
    await page.locator('input[data-restoring]').first().waitFor({ state: 'detached' });
    assert.equal(await field('profileImage').evaluate((node) => node.files[0]?.name), 'avatar.png');
    assert.equal(await field('previousSalarySlip').evaluate((node) => node.files[0]?.text()), 'test salary');
    await value('offer-fullName', 'Test Employee');
    await button(page.getByRole('dialog'), 'Close').click();
    await waitForAttachments(0);
    await nav('Employee Payments');
    await field('employee').selectOption('staff');
    await field('basic').fill('12000');
    await field('method').fill('Bank transfer');
    await reload();
    await field('employee').locator('option[value=staff]').waitFor({ state: 'attached' });
    await value('employee', 'staff');
    await value('method', 'Bank transfer');
    await value('basic', '12000');
    console.log('Employee and salary forms passed.');

    user = { ...admin, role: 'employee', id: 'staff', employeeProfile: { designation: 'Designer' } };
    user.pageAccess = { packages: 'manage' };
    await page.goto(base + '/portal');
    await nav('Packages');
    await button(page, 'Add package').click();
    await field('name').fill('Private plan');
    user.pageAccess = { packages: 'view' };
    await reload();
    await active('Overview');
    await nav('Packages');
    // Staff can create packages even without access to edit existing plans.
    await button(page, 'Add package').click();
    await value('name', '');
    await field('name').fill('Staff package');
    await reload();
    await value('name', 'Staff package');
    await button(page, 'Cancel').click();

    await nav('Quotes');
    await button(page, 'Create quote').click();
    await field('title').fill('Test proposal');
    await button(page, 'Add Client').click();
    await field('name').fill('Test Customer');
    await reload();
    await active('Quotes');
    await value('title', 'Test proposal');
    await value('name', 'Test Customer');

    user = { ...admin, role: 'client', id: 'client', clientId: 'CLI-DEMO', clientProfile: { company: 'Old' } };
    await reload();
    await active('Overview');
    assert.equal(await field('title').count(), 0);
    await nav('Services');
    await reload();
    await active('Services');
    await nav('Settings');
    await field('company').fill('');
    await field('billingAddress').fill('Client address');
    await page.setViewportSize({ width: 360, height: 740 });
    await reload();
    await value('company', '');
    await value('billingAddress', 'Client address');
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    console.log('Employee quotes, nested client form, account isolation and mobile client settings passed.');
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText()).slice(-650));
    throw error;
  } finally {
    await browser.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
