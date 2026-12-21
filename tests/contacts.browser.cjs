const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');

const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const key = 'beltus-crm-data-v1';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const user = { id: 'fixture', role: 'admin', name: 'Test Admin', email: 'admin@example.invalid' };
    const writes = [];
    await context.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.slice('/api/v1'.length);
      if (route.request().method() !== 'GET') writes.push(path);
      const data = {
        '/auth/me': { user }, '/projects': { projects: [] }, '/quotes': { quotes: [] },
        '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 },
      }[path] || {};
      return route.fulfill({ json: { ok: true, data } });
    });
    const page = await context.newPage();
    await page.goto(base + '/portal');
    await button(page, 'All contacts').waitFor();
    const legacy = { id: 'c1750000000001', name: 'First Contact', email: 'shared@example.invalid',
      company: 'First Company', phone: '5550001', status: 'Lead', source: 'Added manually', initials: 'FC', color: 'orange' };
    await page.evaluate(({ key, legacy }) => {
      const workspace = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...workspace, contacts: [legacy] }));
    }, { key, legacy });
    await page.reload();
    await button(page, 'Add contact').click();
    await page.getByLabel('Full name').fill('Second Contact');
    await page.getByLabel('Company', { exact: true }).fill('Second Company');
    await page.getByLabel('Email address').fill(legacy.email);
    await button(page, 'Save contact').click();
    const removeFirst = button(page, 'Delete contact First Contact');
    await removeFirst.waitFor();
    const before = await stored(page);
    assert.equal(before.contacts.length, 2);

    const overview = await context.newPage();
    await overview.goto(base + '/portal');
    await overview.getByText(legacy.name, { exact: true }).waitFor();
    assert.equal(await overview.getByRole('button', { name: /^Delete contact/ }).count(), 0);

    // Simulate a suspended tab that hasn't received its storage event yet.
    const stale = await context.newPage();
    await stale.addInitScript(() => window.addEventListener('storage', (event) => event.stopImmediatePropagation()));
    await stale.goto(base + '/portal');
    await button(stale, 'All contacts').click();
    await button(stale, 'Delete contact First Contact').waitFor();

    await page.getByLabel('Search contacts').fill(legacy.company);
    const prompt = page.getByRole('alertdialog', { name: 'Delete contact?' });
    await removeFirst.click();
    await button(prompt, 'Cancel').click();
    assert.deepEqual(await stored(page), before);

    await removeFirst.click();
    const description = await prompt.innerText();
    assert(description.includes(legacy.name) && description.includes(legacy.email) && /permanent/i.test(description));
    await button(prompt, 'Delete contact').click();
    await page.getByText('No matching contacts. Try another search.').waitFor();
    await overview.getByText(legacy.name, { exact: true }).waitFor({ state: 'detached' });
    await button(stale, 'Delete contact Second Contact').click();
    await button(stale.getByRole('alertdialog'), 'Delete contact').click();
    await stale.getByRole('alert').filter({ hasText: 'Another tab updated' }).waitFor();
    await stale.close();
    assert.deepEqual(await stored(page), { ...before, contacts: [before.contacts[0]] });
    assert.equal(await page.locator('.crm-count-pill').innerText(), '1');

    await page.reload();
    await button(page, 'All contacts').click();
    await page.setViewportSize({ width: 375, height: 812 });
    const removeSecond = button(page, 'Delete contact Second Contact');
    await removeSecond.waitFor();
    assert.equal(await removeFirst.count(), 0);
    const bounds = await removeSecond.boundingBox();
    assert(bounds.x >= 0 && bounds.x + bounds.width <= 375);
    await page.evaluate(() => {
      window.originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw new DOMException('Storage blocked', 'QuotaExceededError'); };
    });
    await removeSecond.click();
    await button(prompt, 'Delete contact').click();
    await page.getByRole('alert').filter({ hasText: 'could not be saved' }).waitFor();
    await button(page, 'Got it').click();
    await removeSecond.waitFor();
    assert.equal((await stored(page)).contacts.length, 1);
    await page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem; });
    await removeSecond.click();
    await button(prompt, 'Delete contact').click();
    await page.getByText('No contacts yet.').waitFor();
    await overview.getByText('No contacts yet.').waitFor();
    assert.deepEqual(await stored(page), { ...before, contacts: [] });

    for (const role of ['employee', 'client', 'admin']) {
      Object.assign(user, { role, quoteClientAdmin: role === 'admin' });
      await overview.reload();
      await overview.locator('#crm-navigation').waitFor();
      assert.equal(await button(overview, 'Contacts').count(), 0);
      assert.equal(await button(overview, 'All contacts').count(), 0);
    }
    assert.deepEqual(await stored(page), { ...before, contacts: [] });
    assert.deepEqual(writes, []);
    console.log('Contact deletion passed for legacy and new entries, cancellation, shared emails, reload, stale tabs, mobile, storage failure and roles.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
