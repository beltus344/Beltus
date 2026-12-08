const assert = require('node:assert/strict');
const { fork, spawn } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

const root = resolve(__dirname, '..');
const backendRequire = createRequire(resolve(root, 'backend/package.json'));
const mongoose = backendRequire('mongoose');
const uri = process.env.WEBSITE_TEST_MONGO_URI || '';
const origin = 'http://localhost:3156';
const api = `${origin}/api/v1`;
const dayMs = 86_400_000;
const utcToday = Math.floor(Date.now() / dayMs) * dayMs;
const date = (offset) => new Date(utcToday + offset * dayMs).toISOString().slice(0, 10);
const visitorPath = '/website/events/visitor';
const consentPath = '/website/consent';

assert.match(uri, /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?(?:\?|$)/, 'Use a disposable loopback MongoDB replica set.');

async function serveTestApi() {
  const { app } = await import('../backend/src/app.js');
  const { User } = await import('../backend/src/models/user.model.js');
  const { Role } = await import('../backend/src/models/role.model.js');
  const bcrypt = backendRequire('bcrypt');
  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB_NAME, serverSelectionTimeoutMS: 5000 });
  const role = await Role.create({ name: 'Super Admin', permissions: ['system.manage', 'employees.manage', 'clients.manage'] });
  await User.create({ employeeId: 'TEST-ANALYTICS', email: 'analytics-test@example.invalid', firstName: 'Test', lastName: 'Admin',
    passwordHash: await bcrypt.hash(process.env.BELTUS_E2E_PASSWORD, 4), roles: [role._id] });
  const { mock } = require('node:test');
  mock.timers.enable({ apis: ['Date'] });
  const server = app.listen(4156, '127.0.0.1', () => process.send('ready'));
  process.on('message', (time) => {
    mock.timers.setTime(time);
    process.send('clock');
  });
  process.on('disconnect', () => server.close(() => void mongoose.disconnect()));
}

async function run() {
  const { chromium, webkit } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');
  const preview = process.env.BELTUS_E2E_BUILD_DIR;
  assert(preview, 'Set BELTUS_E2E_BUILD_DIR to an isolated Next.js production build.');
  const dbName = `beltus_visitor_e2e_${randomUUID().replaceAll('-', '')}`;
  const password = randomBytes(24).toString('hex');
  const server = fork(__filename, ['api'], { env: { ...process.env,
    NODE_ENV: 'test', MONGODB_URI: uri, MONGODB_DB_NAME: dbName,
    FRONTEND_ORIGIN: origin, COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'lax', REDIS_URL: '',
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
    JWT_ACCESS_TTL: '2h', JWT_REFRESH_TTL: '7d',
    WEBSITE_CONSENT_POLICY_VERSION: 'e2e-standard-v1', WEBSITE_VISITOR_POLICY_VERSION: 'e2e-visitor-v1',
    WEBSITE_VISITOR_RETENTION_DAYS: '30', WEBSITE_VISITOR_GEO_KEY: '', WEBSITE_AGGREGATE_STATS_ENABLED: 'false',
    BELTUS_E2E_PASSWORD: password,
  }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  let frontend;
  let browser;
  const client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  const db = client.db(dbName);
  const grants = db.collection('website_visitor_grants');
  const sessions = db.collection('website_visitor_sessions');
  const decisions = db.collection('website_visitor_consent_daily');

  async function clock(time) {
    const updated = once(server, 'message');
    server.send(time);
    assert.equal((await updated)[0], 'clock');
  }
  const responseFor = (page, path, method) => page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1${path}` && r.request().method() === method);
  const consentRead = async (context) => (await (await context.request.get(api + consentPath)).json()).data;
  const context = async () => browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const banner = (page) => page.getByRole('complementary', { name: 'Your cookie choices' });
  const dialog = (page) => page.getByRole('dialog', { name: 'Cookie preferences' });
  const visitorChoice = (page) => dialog(page).getByRole('checkbox', { name: /^Visitor Analytics\b/ });
  async function openSettings(page) {
    await page.getByRole('button', { name: 'Cookie settings', exact: true }).focus();
    await page.keyboard.press('Enter');
    await dialog(page).waitFor();
  }
  async function recordView(page, action) {
    const request = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1${visitorPath}` && r.request().postDataJSON()?.kind === 'view');
    const [response] = await Promise.all([request, action()]);
    assert.equal(response.status(), 204);
  }
  async function readReport(admin, query) {
    const response = await admin.request.get(`${api}/website/report/visitors?${query}`);
    assert.equal(response.status(), 200);
    assert.equal(response.headers()['cache-control'], 'private, no-store');
    return (await response.json()).data;
  }
  const expectedCount = (row, page) => row.pages.find((item) => item.page === page)?.count || 0;

  try {
    const [started] = await Promise.race([once(server, 'message'), once(server, 'exit').then(() => ['exited'])]);
    assert.equal(started, 'ready');
    await client.connect();
    frontend = spawn(process.execPath, [resolve(preview, 'node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', '3156'],
      { cwd: preview, env: { ...process.env, CRM_API_INTERNAL_URL: 'http://127.0.0.1:4156', WEBSITE_AGGREGATE_STATS_ENABLED: 'false', SENTRY_FRONTEND_DSN: '' }, stdio: 'ignore' });
    for (let attempt = 0; attempt <= 50; attempt++) {
      const ready = await fetch(`${api}/health/live`, { signal: AbortSignal.timeout(1500) }).catch(() => null);
      if (ready?.ok) break;
      assert(attempt < 50, 'Isolated Next.js preview did not start');
      await sleep(500);
    }
    browser = process.env.BELTUS_TEST_WEBKIT === 'true' ? await webkit.launch() : await chromium.launch({ executablePath: process.env.BELTUS_TEST_CHROMIUM });
    await clock(utcToday + 10 * 60_000);

    const all = await context();
    const page = await all.newPage();
    await page.goto(origin + '/about');
    await recordView(page, () => banner(page).getByRole('button', { name: 'Accept All Cookies', exact: true }).click());
    const { consent } = await consentRead(all);
    assert.equal(consent.action, 'accepted');
    assert.equal(consent.visitorPolicyVersion, 'e2e-visitor-v1');
    for (const category of ['visitorAnalytics', 'analytics', 'performance', 'marketing']) assert.equal(consent[category], true);
    assert((await all.cookies(api + visitorPath)).some((cookie) => cookie.name === 'beltusVisitor' && cookie.httpOnly));
    await page.evaluate(() => { window.beltusE2ENavigation = true; });
    await clock(utcToday + 10 * 60_000 + 10_000);
    await recordView(page, () => page.locator('a[href="/services"]:visible').first().click());
    await clock(utcToday + 10 * 60_000 + 20_000);
    await recordView(page, () => page.locator('a[href="/contact"]:visible').first().click());
    assert.equal(await page.evaluate(() => window.beltusE2ENavigation), true, 'Expected client-side navigation');
    await recordView(page, () => page.goBack({ waitUntil: 'domcontentloaded' }));
    await recordView(page, () => page.goForward({ waitUntil: 'domcontentloaded' }));
    await recordView(page, () => page.reload({ waitUntil: 'domcontentloaded' }));
    const first = await sessions.findOne();
    assert(first && first.visitorId.startsWith('VIS-'));
    assert.equal(await grants.countDocuments(), 1);
    assert.equal(await sessions.countDocuments(), 1);
    assert.equal(first.cookieDecision, 'accepted');
    assert.equal(first.entryPage, '/about');
    assert.equal(first.pageViews, 6);
    assert.equal(first.lastActivityAt.getTime() - first.startedAt.getTime(), 20_000);
    assert.deepEqual(['/about', '/services', '/contact'].map((path) => expectedCount(first, path)), [1, 2, 3]);
    const admin = await context();
    assert.equal((await admin.request.get(`${api}/website/report/visitors`)).status(), 401);
    const login = await admin.request.post(`${api}/auth/login`, { data: { identifier: 'analytics-test@example.invalid', password, loginType: 'admin' } });
    assert.equal(login.status(), 200);
    const dashboard = await admin.newPage();
    await dashboard.goto(origin + '/portal');
    await dashboard.getByRole('button', { name: 'Visitor & Cookie Analytics', exact: true }).click();
    const detailed = () => dashboard.getByRole('button', { name: 'Detailed visitor analytics' }).click();
    await detailed();
    const table = dashboard.getByRole('region', { name: 'Visitor sessions table' });
    await table.getByTitle(first.visitorId).waitFor();
    await table.getByText('/contact (3)', { exact: true }).waitFor();
    assert.equal((await readReport(admin, 'days=1')).summary.pageViews, 6);
    const cookieReport = (await (await admin.request.get(`${api}/website/report?days=1`)).json()).data;
    assert.equal(cookieReport.consent.find(({ _id }) => _id === 'accepted')?.visitorAnalytics, 1);
    console.log('A Accept All: one grant, one session, six stored views across three pages, authenticated dashboard row present.');

    const rejected = await context();
    const rejectedPage = await rejected.newPage();
    const optional = [];
    rejectedPage.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/v1/website/events')) optional.push(true); });
    await rejectedPage.goto(origin + '/about');
    await Promise.all([responseFor(rejectedPage, consentPath, 'POST'), banner(rejectedPage).getByRole('button', { name: 'Reject Optional Cookies' }).click()]);
    for (const path of ['/services', '/contact']) await Promise.all([responseFor(rejectedPage, consentPath, 'GET'), rejectedPage.goto(origin + path)]);
    const rejectedConsent = (await consentRead(rejected)).consent;
    for (const category of ['visitorAnalytics', 'analytics', 'performance', 'marketing']) assert.equal(rejectedConsent[category], false);
    assert.equal(optional.length, 0);
    assert(!(await rejected.cookies(api + visitorPath)).some((cookie) => cookie.name === 'beltusVisitor'));
    assert.equal(await grants.countDocuments(), 1);
    assert.equal(await sessions.countDocuments(), 1);
    await rejected.close();
    console.log('B Reject: all four choices false, zero optional requests, zero new grants or sessions.');

    async function visitorOnly(tab, path = '/about') {
      await tab.goto(origin + path);
      await banner(tab).getByRole('button', { name: 'Customize Preferences' }).click();
      await visitorChoice(tab).check();
      await recordView(tab, () => dialog(tab).getByRole('button', { name: 'Save preferences' }).click());
      await dialog(tab).waitFor({ state: 'hidden' });
      const state = (await consentRead(tab.context())).consent;
      assert.equal(state.visitorAnalytics, true);
      for (const category of ['analytics', 'performance', 'marketing']) assert.equal(state[category], false);
    }

    const custom = await context();
    const customPage = await custom.newPage();
    await visitorOnly(customPage);
    assert.equal(await sessions.countDocuments(), 2);
    await openSettings(customPage);
    await visitorChoice(customPage).uncheck();
    await Promise.all([responseFor(customPage, consentPath, 'POST'), dialog(customPage).getByRole('button', { name: 'Save preferences' }).click()]);
    assert.equal((await consentRead(custom)).consent.visitorAnalytics, false);
    assert.equal(await sessions.countDocuments(), 1);
    assert.equal(await grants.countDocuments(), 1);
    await custom.close();
    console.log('C Customize: Visitor Analytics alone recorded one session and one view. Disabling it removed both grant and session.');

    const withdraw = await context();
    const withdrawingPage = await withdraw.newPage();
    await visitorOnly(withdrawingPage);
    const peer = await withdraw.newPage();
    await recordView(peer, () => peer.goto(origin + '/services'));
    const staleCookies = (await withdraw.cookies(api + visitorPath)).filter(({ name }) => ['beltusConsent', 'beltusVisitor'].includes(name))
      .map(({ name, value }) => `${name}=${value}`).join('; ');
    assert(staleCookies.includes('beltusVisitor='), 'The second tab must have a visitor token to replay.');
    await openSettings(withdrawingPage);
    await Promise.all([responseFor(withdrawingPage, `${consentPath}/withdraw`, 'POST'), dialog(withdrawingPage).getByRole('button', { name: 'Withdraw optional consent' }).click()]);
    assert.equal((await consentRead(peer.context())).consent.visitorAnalytics, false);
    const replay = await fetch(api + visitorPath, { method: 'POST', headers: { origin, cookie: staleCookies, 'content-type': 'application/json' },
      body: JSON.stringify({ eventId: randomUUID(), kind: 'view', page: '/contact', source: 'direct' }) });
    assert.equal(replay.status, 403);
    assert.equal(await grants.countDocuments(), 1);
    assert.equal(await sessions.countDocuments(), 1);
    assert.equal((await decisions.findOne({ action: 'withdrawn' })).count, 2);
    await withdraw.close();
    console.log('D Withdrawal: two-tab token replay returned 403 and both linked views disappeared with their session.');

    await clock(utcToday + 41 * 60_000);
    await recordView(page, () => page.goto(origin + '/prices'));
    const recent = await readReport(admin, 'days=1');
    assert.deepEqual([recent.summary.sessions, recent.summary.uniqueVisitors, recent.summary.newVisitors, recent.summary.returningVisitors, recent.summary.pageViews], [2, 1, 1, 1, 7]);
    assert.equal(recent.rows[0].visitorId, first.visitorId);
    assert.notEqual(recent.rows[0]._id, String(first._id));
    assert.equal(recent.rows[0].firstVisitAt, first.startedAt.toISOString());
    assert.equal(recent.rows[0].returning, true);
    await all.close();
    console.log('E Returning: 31 minutes later, same visitor ID, separate session ID, returning visitor count 1.');

    const historical = await context();
    const historicalPage = await historical.newPage();
    await clock(utcToday - 20 * dayMs - 500);
    await visitorOnly(historicalPage);
    await clock(utcToday - 8 * dayMs);
    await recordView(historicalPage, () => historicalPage.goto(origin + '/services'));
    await clock(utcToday - 7 * dayMs);
    await recordView(historicalPage, () => historicalPage.goto(origin + '/contact'));
    await historical.close();
    await clock(utcToday + 42 * 60_000);

    const seven = await readReport(admin, 'days=7');
    const thirty = await readReport(admin, 'days=30');
    const inclusive = await readReport(admin, `from=${date(-21)}&to=${date(-8)}`);
    assert.deepEqual([seven.summary.sessions, seven.summary.pageViews], [2, 7]);
    assert.deepEqual([thirty.summary.sessions, thirty.summary.pageViews], [5, 10]);
    assert.deepEqual([inclusive.summary.sessions, inclusive.summary.pageViews], [2, 2]);
    assert.equal(inclusive.rows[0].startedAt, `${date(-8)}T00:00:00.000Z`);
    assert.equal(inclusive.rows[1].startedAt, `${date(-21)}T23:59:59.500Z`);
    assert.equal(await sessions.countDocuments(), 5);
    assert((await sessions.listIndexes().toArray()).some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0));
    await dashboard.getByLabel('Date range').selectOption('7');
    await table.getByTitle(first.visitorId).first().waitFor();
    await dashboard.getByLabel('Date range').selectOption('30');
    await table.getByText('/services (1)', { exact: true }).waitFor();
    await dashboard.getByLabel('Date range').selectOption('custom');
    await dashboard.getByLabel('From (UTC)').fill(date(-21));
    await dashboard.getByLabel('To (UTC)').fill(date(-8));
    await table.getByText('/services (1)', { exact: true }).waitFor();
    assert.equal(await table.getByRole('row').count(), 3);
    await admin.close();
    console.log('F UTC filters: 7 days = 2 sessions / 7 views, 30 days = 5 / 10, custom = 2 / 2. Exact UTC boundary timestamps verified.');
  } finally {
    await browser?.close();
    frontend?.kill();
    if (server.connected) server.disconnect();
    await client.close();
  }
}

(process.argv[2] === 'api' ? serveTestApi() : run()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
