const assert = require('node:assert/strict');
const { chromium } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');
const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
  const page = await browser.newPage({ viewport: { width: 1280, height: 950 } });
  page.setDefaultTimeout(9000);
  const button = (name) => page.getByRole('button', { name, exact: true }).first();
  const field = (name) => page.locator('[name="' + name + '"]').first();
  const aadhaar = page.locator('#employee-aadhaar');
  const form = page.locator('.crm-employee-form');
  const employeeId = 'BL-100120NOV26';
  const writes = [];
  let user = { id: 'admin', role: 'admin', name: 'Admin', email: 'admin@example.invalid' };
  let employee;
  let savedNumber;
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith('/api/v1/')) return route.continue();
    const path = url.pathname.slice('/api/v1'.length);
    const reply = (data) => route.fulfill({ json: { ok: true, data } });
    if (req.method() !== 'GET' && ['/employees', '/employees/demo'].includes(path)) {
      const payload = req.postDataJSON();
      writes.push(payload);
      const { aadhaarNumber, ...fields } = payload;
      if (aadhaarNumber !== undefined) savedNumber = aadhaarNumber.replace(/\D/g, '');
      employee = { ...employee, ...fields, employeeId, id: 'demo', status: 'Active', aadhaarLast4: savedNumber.slice(-4) };
      return reply({ employee });
    }
    return reply({
      '/auth/me': { user },
      '/employees': { employees: employee ? [employee] : [] },
      '/employees/next-id': { employeeId },
      '/employees/demo/aadhaar': { aadhaarNumber: savedNumber },
      '/employees/me/offer-letter': { available: false },
      '/employees/birthdays': { colleagues: [], refreshAfterMs: 60000 },
      '/projects': { projects: [] }, '/quotes': { quotes: [] }, '/packages': { packages: [] },
    }[path] || {});
  });
  try {
    await page.goto(base + '/portal/employees');
    await button('Add employee').click();
    await field('name').fill('Test Employee');
    await field('email').fill('employee@example.invalid');
    await field('phone').fill('9000000000');
    await field('parentOrHusbandName').fill('Test Parent');
    const radio = (name) => page.getByRole('radio', { name, exact: true });
    assert.equal(await radio('Father').evaluate((input) => input.checkValidity()), false);
    await radio('Father').check();
    assert.equal(await page.getByLabel('Father’s name').inputValue(), 'Test Parent');
    await aadhaar.fill('9999 8888 001');
    assert.equal(await aadhaar.evaluate((input) => input.checkValidity()), false);
    await aadhaar.fill('9999 8888 0012');
    await field('address').fill('Test address');
    await field('joiningDate').fill('2026-11-20');
    await form.locator('select:has(option[value^="department:"])').selectOption({ index: 1 });
    await field('designation').selectOption({ index: 1 });
    await field('basicSalary').fill('40000');
    await field('offer-issueDate').fill('2026-11-01');
    await field('offer-probationMonths').selectOption({ index: 1 });
    assert.deepEqual(await form.locator(':invalid').evaluateAll((nodes) => nodes.map((node) => node.name)), []);
    await button('Create employee').click();
    await form.waitFor({ state: 'hidden' });
    await button('Dismiss notification').click();
    assert.equal(writes[0].aadhaarNumber, '9999 8888 0012');
    assert.equal(writes[0].parentOrHusbandName, 'Test Parent');
    assert.equal(writes[0].familyRelationship, 'Father');
    assert.ok(!JSON.stringify(writes[0].offerLetter).includes('9999'));
    const edit = async () => {
      await button('Actions for Test Employee').click();
      await page.getByRole('menuitem', { name: 'Edit Details' }).click();
      await aadhaar.waitFor();
    };
    await edit();
    assert.ok(await radio('Father').isChecked());
    assert.equal(await field('parentOrHusbandName').inputValue(), 'Test Parent');
    assert.equal(await aadhaar.getAttribute('placeholder'), 'XXXX XXXX 0012');
    await button('Show Aadhaar number').click();
    await page.waitForFunction(() => document.getElementById('employee-aadhaar').value === '999988880012');
    assert.equal(await form.evaluate((el) => new FormData(el).has('aadhaarNumber')), false);
    await button('Hide Aadhaar number').click();
    assert.equal(await aadhaar.inputValue(), '');
    await button('Remove Aadhaar number').click();
    assert.equal(await field('removeAadhaar').count(), 1);
    await button('Undo Aadhaar removal').click();
    assert.equal(await field('removeAadhaar').count(), 0);
    for (const width of [1280, 768, 375]) {
      await page.setViewportSize({ width, height: 920 });
      await aadhaar.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const box = await aadhaar.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.width > 180);
      if (process.env.BELTUS_SCREEN_DIR) await page.screenshot({ path: process.env.BELTUS_SCREEN_DIR + '/employee-' + width + '.png' });
    }
    await radio('Husband').check();
    assert.equal(await radio('Father').isChecked(), false);
    await page.getByLabel('Husband’s name').fill('New Family Name');
    await aadhaar.fill('999977770023');
    await button('Save details').click();
    await form.waitFor({ state: 'hidden' });
    assert.equal(writes[1].aadhaarNumber, '999977770023');
    assert.equal(writes[1].parentOrHusbandName, 'New Family Name');
    assert.equal(writes[1].familyRelationship, 'Husband');
    await page.goto(base + '/portal/employees/demo');
    await page.getByText('XXXX XXXX 0023', { exact: true }).waitFor();
    await page.getByText('Husband’s name', { exact: true }).waitFor();
    await page.getByText('New Family Name', { exact: true }).waitFor();
    user = { id: 'demo', role: 'employee', name: employee.name, employeeId, email: employee.email, employeeProfile: employee };
    await page.goto(base + '/portal');
    await page.getByText('XXXX XXXX 0023', { exact: true }).waitFor();
    await page.getByText('Husband’s name', { exact: true }).waitFor();
    await page.getByText('New Family Name', { exact: true }).waitFor();
    console.log('Employee create, edit, masked profiles and responsive personal details passed.');
  } finally {
    await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
