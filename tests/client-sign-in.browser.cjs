const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');

const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const user = { id: 'admin', role: 'admin', name: 'Admin', email: 'admin@example.invalid' };
const client = {
  id: 'customer', name: 'Test Client', email: 'client@example.invalid', clientId: 'CLI26DEC26',
  status: 'Active', invitationStatus: 'Sent', invitationAttempt: 2,
};

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    page.setDefaultTimeout(10000);
    const requests = [];
    await page.route('**/*', (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== base) return route.abort();
      if (!url.pathname.startsWith('/api/v1/')) return route.continue();
      const path = url.pathname.slice('/api/v1'.length);
      if (request.method() !== 'GET') {
        requests.push({ path, method: request.method(), body: request.postDataJSON() });
        return route.fulfill({ json: { ok: true, data: { invitationStatus: 'Pending', invitationAttempt: 3 } } });
      }
      const data = {
        '/auth/me': { user },
        '/clients': { clients: [client, { ...client, id: 'inactive', name: 'Inactive Client', status: 'Inactive' }] },
        '/projects': { projects: [] }, '/quotes': { quotes: [] }, '/employees': { employees: [] },
        '/packages': { packages: [] }, '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 },
      }[path] || {};
      return route.fulfill({ json: { ok: true, data } });
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const resend = page.getByRole('menuitem', { name: 'Resend Client ID & password' });
    const dialog = page.getByRole('alertdialog');
    await page.goto(base + '/portal/clients');
    await button('Actions for Inactive Client').click();
    await page.getByRole('menu').waitFor();
    assert.equal(await resend.count(), 0);
    await page.keyboard.press('Escape');
    await button('Actions for Test Client').click();
    await resend.click();
    assert.ok((await dialog.innerText()).includes(client.email));
    assert.ok((await dialog.innerText()).includes(client.clientId));
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(requests, []);
    await button('List view').click();
    await button('Actions for Test Client').click();
    await resend.click();
    await dialog.getByRole('button', { name: 'Send details' }).click();
    await page.getByText('Sign-in email: Pending', { exact: true }).waitFor();
    assert.deepEqual(requests, [{
      path: '/clients/customer/retry-invitation', method: 'POST',
      body: { replacePassword: true, expectedEmail: client.email, expectedAttempt: 2 },
    }]);
    await button('Actions for Test Client').click();
    await page.getByRole('menuitem', { name: 'Retry queued sign-in email' }).waitFor();
    console.log('Client resend, confirmation, cancellation and pending state passed in card and list views.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
