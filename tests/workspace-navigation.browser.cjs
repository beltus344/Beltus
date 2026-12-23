const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');

const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    const requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const user = { id: 'fixture', role: 'admin', name: 'Test User', email: 'user@example.invalid' };
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (!url.pathname.startsWith('/api/v1/')) return route.continue();
      requests.push(url.pathname.slice('/api/v1'.length));
      const data = {
        '/auth/me': { user },
        '/page-access/me': { pages: user.pageAccess || {}, designation: 'Designer' },
        '/projects': { projects: [] },
        '/payroll/employees': [{ id: 'staff', employeeId: 'BL-DEMO', name: 'Test Employee', designation: 'Designer' }],
        '/payroll/payslips': { items: [], total: 0 },
        '/employees': { employees: [] },
        '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 },
        '/employees/me/offer-letter': { available: false },
        '/quotes/portal': { quotes: [] },
      }[url.pathname.slice('/api/v1'.length)] || {};
      return route.fulfill({ json: { ok: true, data } });
    });

    const sidebar = page.locator('#crm-navigation');
    const header = page.locator('main > header');
    await page.goto(base + '/portal');
    await button(header, 'Collapse sidebar').click();
    await page.reload();
    await button(header, 'Expand sidebar').click();
    await page.keyboard.press('Control+k');
    const search = page.getByRole('combobox', { name: 'Search pages' });
    await search.fill('employees');
    await search.press('Enter');
    await button(page, 'Access Permission').waitFor();
    assert.equal(await button(sidebar, 'Employees').getAttribute('aria-current'), 'page');

    // Payroll should keep the dashboard session and start both reads on the first click.
    await sidebar.evaluate((node) => { window.testSidebar = node; });
    requests.length = 0;
    await button(sidebar, 'Employee Payments').click();
    const picker = page.locator('select[name=employee]');
    await picker.selectOption('staff');
    assert.equal(await page.locator('input[name=designation]').inputValue(), 'Designer');
    assert.equal(await sidebar.evaluate((node) => node === window.testSidebar), true);
    assert.equal(requests.includes('/auth/me'), false);
    await page.locator('[name=basic]').fill('10000.50');
    await page.locator('[name=employeePf]').fill('500');
    await page.getByText('₹9,500.50').waitFor();
    await page.locator('[name=period]').fill('2026-04');
    await page.locator('[name=basic]').fill('30000');
    const lossOfPay = page.locator('[name=lossOfPay-availed]');
    const daysPaid = page.locator('[name=daysPaid]');
    await lossOfPay.fill('1.5');
    assert.equal(await daysPaid.inputValue(), '28.5');
    await lossOfPay.fill('2');
    assert.equal(await daysPaid.inputValue(), '28');
    await page.locator('[name=period]').fill('2024-02');
    assert.equal(await daysPaid.inputValue(), '27');
    await page.locator('[name=period]').fill('2026-04');
    await page.getByText('₹27,500.00').waitFor();
    await daysPaid.fill('28');
    await page.locator('[name=arrearsDaysPaid]').fill('0.5');
    await page.locator('[name=sick-opening]').fill('5');
    await page.locator('[name=sick-availed]').fill('1.5');
    await page.getByRole('table', { name: 'Leave in days' }).getByText('3.5').waitFor();
    await page.locator('[aria-live="polite"] dd').getByText('₹28,000.00').waitFor();
    await page.locator('[name=arrearsDaysPaid]').clear();
    await page.getByText('₹27,500.00').waitFor();
    await page.getByRole('button', { name: /^History/ }).click();
    await page.getByText('No payslips have been issued yet.').waitFor();
    assert.deepEqual(requests.filter((path) => path.startsWith('/payroll/')).sort(), ['/payroll/employees', '/payroll/payslips']);
    await button(page, 'Create payslip').click();
    assert.equal(await page.locator('[name=basic]').inputValue(), '30000');
    assert.equal(await page.locator('#cookie-banner-title').count(), 0);
    await page.goBack();
    await page.waitForURL(base + '/portal/employees');
    await button(page, 'Access Permission').waitFor();
    await page.goForward();
    // Wait for the admin request to finish before measuring the next user's requests.
    await picker.locator('option[value="staff"]').waitFor({ state: 'attached' });

    Object.assign(user, { role: 'employee', pageAccess: { payroll: 'view' }, employeeProfile: { designation: 'Designer' } });
    requests.length = 0;
    await page.goto(base + '/employee-payments');
    await page.getByText('No payslips have been issued yet.').waitFor();
    assert.equal(await picker.count(), 0);
    assert.equal(requests.includes('/payroll/employees'), false);

    user.pageAccess = { employees: 'view' };
    await page.goto(base + '/portal');
    await button(sidebar, 'Employees').click();
    await page.getByRole('heading', { name: 'Employees' }).waitFor();
    assert.equal(await button(page, 'Access Permission').count(), 0);
    await button(header, 'Find a page').click();
    await search.fill('payments');
    await page.getByText('No matching pages.', { exact: false }).waitFor();
    await search.press('Escape');
    await search.waitFor({ state: 'hidden' });
    user.pageAccess = {};
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await button(sidebar, 'Employees').waitFor({ state: 'detached' });

    Object.assign(user, { role: 'client', clientId: 'CL-1001' });
    await page.goto(base + '/portal');
    await button(sidebar, 'Services').waitFor();
    assert.equal(await button(sidebar, 'Employees').count(), 0);
    assert.equal(await sidebar.getByRole('link', { name: 'Contact support' }).getAttribute('href'), '/contact');
    await button(header, 'Find a page').click();
    await search.fill('invoice');
    await search.press('Enter');
    await sidebar.locator('[aria-current="page"][aria-label="Services"]').waitFor();

    await page.setViewportSize({ width: 360, height: 740 });
    const trigger = button(header, 'Open navigation');
    await trigger.click();
    const drawer = page.getByRole('dialog', { name: 'Workspace navigation' });
    await button(drawer, 'Close sidebar').waitFor();
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert(await trigger.evaluate((node) => document.activeElement === node));
    await trigger.click();
    await button(drawer, 'Overview').click();
    await page.getByRole('heading', { name: /Welcome/ }).waitFor();
    await button(header, 'Account menu').click();
    await button(header, 'Profile settings').click();
    await page.getByRole('heading', { name: 'Profile settings' }).waitFor();
    assert(await header.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
    assert.deepEqual(errors, []);
    console.log('Workspace navigation passed for admin, employee and client accounts.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
