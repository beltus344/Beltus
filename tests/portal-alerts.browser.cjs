const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');

const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const button = (root, name) => root.getByRole('button', { name, exact: true });
const user = { id: 'test', role: 'admin', name: 'Test Account', email: 'test@example.invalid' };
const quote = {
  _id: 'q1', quoteNumber: 'Q-1001', clientName: 'Test Customer', clientEmail: 'buyer@example.invalid',
  status: 'Sent', createdDate: '2026-02-01', validUntil: '2026-03-01', title: 'Website', items: [], total: 15000,
};

async function centered(locator) {
  await locator.waitFor();
  const centeredInViewport = await locator.evaluate(async (node) => {
    await Promise.all(node.getAnimations().map((animation) => animation.finished));
    const { x, y, width, height } = node.getBoundingClientRect();
    return Math.abs(2 * x + width - innerWidth) < 3 && Math.abs(2 * y + height - innerHeight) < 3
      && x >= 0 && y >= 0 && node.scrollWidth <= node.clientWidth + 1;
  });
  assert(centeredInViewport, 'The alert should fit and be centered in the viewport.');
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    const errors = [];
    const mutations = [];
    let offerChecks = 0;
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (!request.url().startsWith(base)) return route.abort();
      if (!path.startsWith('/api/v1/')) return route.continue();
      const endpoint = path.slice('/api/v1'.length);
      if (request.method() !== 'GET') mutations.push(endpoint);
      if (endpoint === '/auth/login' || (endpoint === '/clients' && request.method() === 'POST')) {
        const message = endpoint === '/auth/login' ? 'Check your ID or email and password.' : 'A client already uses this email.';
        return route.fulfill({ status: 422, json: { ok: false, error: { message } } });
      }
      if (endpoint === '/employees/me/offer-letter' && ++offerChecks === 1) {
        return route.fulfill({ status: 503, json: { ok: false, error: { message: 'Temporarily unavailable' } } });
      }
      const data = {
        '/auth/me': { user }, '/projects': { projects: [] }, '/clients': { clients: [] }, '/packages': { packages: [] },
        '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 },
        '/employees/me/offer-letter': { available: true },
        '/quotes': { quotes: [quote] }, '/quotes/portal': { quotes: [quote] }, '/quotes/clients': { clients: [] },
        '/quotes/portal/q1/decision': { quote: { ...quote, status: 'Declined' } },
      }[endpoint] || {};
      return route.fulfill({ json: { ok: true, data } });
    });

    for (const [role, width] of [['admin', 1280], ['employee', 320], ['client', 390]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(base + '/login?type=' + role);
      await page.locator('#portal-identifier:visible').fill('test@example.invalid');
      await page.locator('#portal-password:visible').fill('temporary-test');
      await button(page, 'Log in').click();
      const error = page.getByRole('dialog', { name: 'Sign-in failed' });
      await centered(error);
      await page.keyboard.press('Escape');
      await error.waitFor({ state: 'detached' });
      assert.equal(await page.locator('#portal-identifier:visible').inputValue(), 'test@example.invalid');
    }

    await page.goto(base + '/reset-password');
    await centered(page.getByRole('dialog', { name: 'Reset link incomplete' }));
    await button(page, 'Got it').click();
    await page.goto(base + '/reset-password?token=test-token');
    await page.locator('#reset-password-new:visible').fill('temporary-test-password');
    await page.locator('#reset-password-confirm:visible').fill('different-test-password');
    await button(page, 'Change password').click();
    await centered(page.getByRole('dialog', { name: 'Password reset failed' }));
    await button(page, 'Got it').click();
    await button(page, 'Generate a strong password').click();
    await centered(page.getByRole('status').filter({ hasText: 'Password generated' }));
    await button(page, 'Dismiss notification').click();

    await page.setViewportSize({ width: 1280, height: 850 });
    await page.goto(base + '/portal');
    await button(page, 'Clients').click();
    await button(page, 'Add client').click();
    const form = page.getByRole('dialog', { name: 'Create client account' });
    await form.getByLabel('Contact name').fill('Test Customer');
    await form.getByLabel('Company').fill('Test Company');
    await form.getByLabel('Email address').fill('buyer@example.invalid');
    await button(form, 'Create client').click();
    await centered(page.getByRole('dialog', { name: 'Client could not be saved' }));
    await button(page, 'Got it').click();
    assert.equal(await form.getByLabel('Contact name').inputValue(), 'Test Customer');
    await button(form, 'Cancel').click();

    await button(page, 'Quotes').click();
    const send = button(page, 'Send invoice');
    await send.click();
    const question = page.getByRole('alertdialog');
    await centered(question);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel');
    await page.keyboard.press('Escape');
    await question.waitFor({ state: 'detached' });
    assert(await send.evaluate((node) => document.activeElement === node));

    user.role = 'employee';
    await page.reload();
    const unavailable = page.getByRole('dialog', { name: 'Offer letter unavailable' });
    await centered(unavailable);
    await button(unavailable, 'Retry').click();
    await button(page, 'View PDF').click();
    await centered(page.getByRole('dialog', { name: 'Offer letter unavailable' }));
    await button(page, 'Got it').click();
    await button(page, 'Settings').click();
    await button(page, 'Save profile').click();
    const success = page.getByRole('status').filter({ hasText: 'profile settings' });
    await centered(success);
    await success.waitFor({ state: 'detached', timeout: 7000 });

    user.role = 'client';
    await page.reload();
    await button(page, 'Services').click();
    await page.setViewportSize({ width: 375, height: 812 });
    await button(page, 'Decline').click();
    await centered(question);
    await button(question, 'Cancel').click();
    await button(page, 'Decline').click();
    await button(question, 'Decline quote').click();
    await centered(page.getByRole('status').filter({ hasText: 'Q-1001 declined' }));
    await button(page, 'Dismiss notification').click();
    assert.deepEqual(mutations, ['/auth/login', '/auth/login', '/auth/login', '/clients', '/quotes/portal/q1/decision']);
    assert.deepEqual(errors, []);
    console.log('Centered portal alerts passed for sign-in, reset links, nested forms, invoice cancellation, keyboard focus, retry, employee saves and client decisions.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
