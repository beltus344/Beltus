const { strict: assert } = require('node:assert');
const { chromium, devices, webkit } = require(process.env.BELTUS_PLAYWRIGHT_MODULE || 'playwright-core');

const base = process.env.BELTUS_BROWSER_TEST_URL || 'http://127.0.0.1:3151';
const none = { necessary: true, analytics: false, performance: false, marketing: false, visitorAnalytics: false };
const utcDayAgo = (days) => `${new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)}T00:00:00.000Z`;
const emptyReport = {
  today: utcDayAgo(0),
  to: utcDayAgo(0),
  from: utcDayAgo(6),
  traffic: { timeseries: [], pages: [], sources: [] },
  consent: [],
  aggregateEnabled: false,
};

async function run(engine, browser) {
  const mobile = engine === 'WebKit' ? devices['iPhone 13'] : devices['Pixel 7'];
  const context = await browser.newContext({ ...mobile, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  let stored = null;
  const views = [];
  const detailedViews = [];
  let mapRequests = 0;
  const errors = [];
  const existingWarnings = [];
  let report = emptyReport;
  let reportStatus = 200;
  let refreshes = 0;
  let visitorSessions = 26;
  const reportQueries = [];
  const figures = { ...emptyReport, traffic: {
    timeseries: [
      { _id: { day: utcDayAgo(1), kind: 'consented_view' }, count: 2 },
      { _id: { day: emptyReport.today, kind: 'consented_view' }, count: 4 },
    ],
    pages: [{ _id: { page: '/', kind: 'consented_view' }, count: 4 }],
    sources: [{ _id: { source: 'direct', kind: 'consented_view' }, count: 4 }],
  }, consent: [{ _id: 'customized', count: 1, analytics: 1, performance: 0, marketing: 0 }] };
  page.on('pageerror', (error) => {
    // Both warnings were reproduced on the public site before the consent changes.
    const prefetch = engine === 'WebKit' && /[?&]_rsc=.* due to access control checks\.$/.test(error.message);
    if (prefetch || /React error #418/.test(error.message)) existingWarnings.push(error.message);
    else errors.push(error.message);
  });
  await page.route('https://www.google.com/maps**', async (route) => {
    mapRequests++;
    await route.fulfill({ contentType: 'text/html', body: '<p>Local map fixture</p>' });
  });
  await page.context().route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    const method = route.request().method();
    let data = {};
    if (path === '/website/events') {
      views.push(route.request().postDataJSON());
      await route.fulfill({ status: 204 });
      return;
    }
    if (path === '/website/events/visitor') {
      detailedViews.push(route.request().postDataJSON());
      await route.fulfill({ status: 204 });
      return;
    }
    if (path === '/website/report') {
      reportQueries.push(url.searchParams.toString());
      if (reportStatus !== 200) {
        await route.fulfill({ status: reportStatus, json: { ok: false, error: { requestId: 'fixture-report' } } });
        return;
      }
      data = report;
    }
    if (path === '/website/report/visitors') data = {
      summary: { sessions: visitorSessions, uniqueVisitors: 10, newVisitors: 8, returningVisitors: 4, pageViews: 31, averageDurationMs: 75_000 },
      breakdowns: { device: [{ _id: 'Mobile', count: 26 }], country: [{ _id: 'GB', count: 26 }] },
      choices: [{ _id: 'granted', count: 10 }], page: Number(url.searchParams.get('page')), pageSize: 25,
      rows: [{ _id: 'fixture-visit', visitorId: `VIS-fixture-${url.searchParams.get('page')}`, startedAt: utcDayAgo(1), durationMs: 75_000,
        country: 'GB', device: 'Mobile', browser: 'Safari', os: 'iOS', source: 'search', pages: [{ page: '/about', count: 1 }],
        cookieDecision: 'customized', aggregateAnalytics: false, visitorPolicyVersion: 'fixture-visitor-v1', returning: true }],
    };
    if (path === '/auth/refresh') {
      refreshes++;
      reportStatus = 200;
    }
    if (path === '/website/consent' || path === '/website/consent/withdraw') {
      if (method === 'POST') {
        const request = route.request().postDataJSON();
        stored = { ...none, ...(request.intent === 'accepted'
          ? { analytics: true, performance: true, marketing: true } : request.preferences || {}),
        visitorAnalytics: ['accepted', 'customized'].includes(request.intent) && (request.visitorChoice === 'enable' || (!request.visitorChoice && stored?.visitorAnalytics === true)),
        recordedAt: Date.now(), policyVersion: 'fixture-v1' };
      }
      data = { consent: stored, policyVersion: 'fixture-v1', visitorPolicyVersion: 'fixture-visitor-v1' };
    }
    if (path === '/auth/me') data = { user: { id: 'fixture-admin', role: 'admin', name: 'Beltus Admin', email: 'fixture@example.invalid' } };
    if (['/employees', '/clients', '/projects'].includes(path)) data = { [path.slice(1)]: [] };
    await route.fulfill({ json: { ok: true, data } });
  });

  const banner = page.getByRole('complementary', { name: 'Your cookie choices' });
  const officeMap = page.locator('iframe[title="Beltus office location on Google Maps"]');
  const checkOfficeMap = async (expectedRequests) => {
    await officeMap.contentFrame().getByText('Local map fixture').waitFor();
    assert.equal(mapRequests, expectedRequests);
    assert.equal(await officeMap.getAttribute('referrerpolicy'), 'no-referrer');
    assert.equal(await page.getByRole('button', { name: 'Load Google Maps' }).count(), 0);
    assert.equal(await page.getByText(/Loading the map connects to Google/).count(), 0);
    const embed = new URL(await officeMap.getAttribute('src'));
    const directions = new URL(await page.getByRole('link', { name: /Open in Maps/ }).getAttribute('href'));
    assert.equal(embed.searchParams.get('output'), 'embed');
    assert.equal(embed.searchParams.get('q'), directions.searchParams.get('query'));
  };
  const dialog = page.getByRole('dialog', { name: 'Cookie preferences' });
  const settings = page.getByRole('button', { name: 'Cookie settings', exact: true });
  const openSettings = async () => {
    await settings.focus();
    await page.keyboard.press('Enter');
    await dialog.waitFor();
  };
  const openWithConsent = async (tab, path) => Promise.all([
    tab.waitForResponse((response) => response.url().endsWith('/website/consent') && response.request().method() === 'GET'),
    tab.goto(base + path, { waitUntil: 'domcontentloaded' }),
  ]);

  try {
    await page.goto(base+'/contact', { waitUntil: 'domcontentloaded' });
    await banner.waitFor();
    await checkOfficeMap(1);
    for (const [width, height] of [[320, 568], [568, 320], [768, 1024], [1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const bounds = await banner.boundingBox();
      assert(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= height + 1);
    }
    assert.equal(views.length, 0);
    await banner.getByRole('button', { name: 'Reject Optional Cookies' }).tap();
    await banner.waitFor({ state: 'hidden' });
    assert.equal(stored.analytics, false);
    assert.equal(stored.necessary, true);
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/website/consent') && response.request().method() === 'GET'),
      page.reload({ waitUntil: 'domcontentloaded' }),
    ]);
    await checkOfficeMap(2);
    await openSettings();
    assert.equal(await dialog.getByRole('checkbox', { name: /^Analytics\b/ }).isChecked(), false);
    await dialog.getByRole('checkbox', { name: /^Analytics\b/ }).check();
    await Promise.all([
      page.waitForRequest((r) => r.url().endsWith('/website/events')),
      dialog.getByRole('button', { name: 'Save preferences' }).tap(),
    ]);
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(stored.analytics, true);
    assert.equal(stored.marketing, false);
    assert.equal(stored.performance, false);
    assert(views.length >= 1);
    assert.equal(detailedViews.length, 0);
    assert.equal(mapRequests, 2);
    await openSettings();
    await dialog.getByRole('button', { name: 'Withdraw optional consent' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    const before = views.length;
    await openWithConsent(page, '/services');
    await openSettings();
    assert.equal(stored.analytics, false);
    assert.equal(views.length, before);
    await dialog.getByRole('button', { name: 'Close', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });

    stored = null;
    await page.goto(base+'/', { waitUntil: 'domcontentloaded' });
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/website/events/visitor')),
      banner.getByRole('button', { name: 'Accept All Cookies' }).tap(),
    ]);
    await banner.waitFor({ state: 'hidden' });
    for (const key of ['necessary', 'analytics', 'performance', 'marketing']) assert.equal(stored[key], true);
    assert.equal(stored.visitorAnalytics, true);
    assert.equal(detailedViews[0].kind, 'view');
    await openSettings();
    const visitorCheckbox = dialog.getByRole('checkbox', { name: /^Visitor Analytics\b/ });
    assert.equal(await visitorCheckbox.isChecked(), true);
    await dialog.getByRole('button', { name: 'Close', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    const activities = detailedViews.filter(({ kind }) => kind === 'activity').length;
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerdown')));
    assert.equal(detailedViews.filter(({ kind }) => kind === 'activity').length, activities);

    const peer = await context.newPage();
    await peer.addInitScript(() => {
      Object.defineProperty(window, 'BroadcastChannel', { value: undefined });
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    });
    await openWithConsent(peer, '/privacy-policy');
    assert.equal(detailedViews.some(({ page }) => page === '/privacy-policy'), false);
    await Promise.all([
      peer.waitForResponse((response) => response.url().endsWith('/website/events/visitor')),
      peer.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: false });
        document.dispatchEvent(new Event('visibilitychange'));
      }),
    ]);
    const peerSettings = peer.getByRole('button', { name: 'Cookie settings', exact: true });
    const peerDialog = peer.getByRole('dialog', { name: 'Cookie preferences' });
    await peerSettings.focus();
    await peer.keyboard.press('Enter');
    const peerChoice = peerDialog.getByRole('checkbox', { name: /^Visitor Analytics\b/ });
    assert.equal(await peerChoice.isChecked(), true);

    await openSettings();
    await visitorCheckbox.uncheck();
    await Promise.all([
      peer.waitForResponse((response) => response.url().endsWith('/website/consent') && response.request().method() === 'GET'
        && !stored?.visitorAnalytics),
      dialog.getByRole('button', { name: 'Save preferences' }).tap(),
    ]);
    await dialog.waitFor({ state: 'hidden' });
    await peerDialog.waitFor({ state: 'hidden' });
    await peerSettings.focus();
    await peer.keyboard.press('Enter');
    assert.equal(await peerChoice.isChecked(), false);
    await peer.close();
    const visitorCount = detailedViews.length;
    await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/website/events')),
      openWithConsent(page, '/about'),
    ]);
    assert.equal(stored.visitorAnalytics, false);
    assert.equal(stored.analytics, true);
    assert.equal(detailedViews.length, visitorCount);

    await page.goto(base+'/portal', { waitUntil: 'domcontentloaded' });
    const nav = page.getByRole('button', { name: 'Open navigation' });
    await nav.tap();
    await page.getByRole('dialog', { name: 'Workspace navigation' }).getByRole('button', { name: 'Visitor & Cookie Analytics' }).tap();
    await page.getByText('No page data for this period.').waitFor();
    report = figures;
    await page.getByLabel('Date range').selectOption('7');
    await page.getByRole('rowheader', { name: '/', exact: true }).waitFor();
    const reportRow = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: '/', exact: true }) });
    assert.match(await reportRow.innerText(), /4\s+66\.7%/);
    const chart = page.getByRole('img', { name: /6 opt-in page views/ });
    await chart.waitFor();
    assert.equal(await chart.locator('div[style="height: 50%;"]').count(), 1);
    assert.equal(await chart.locator('div[style="height: 100%;"]').count(), 1);
    await page.getByText('Direct or no referrer').waitFor();
    await page.getByLabel('Traffic metric').selectOption('server_request');
    await page.getByText('No server page requests recorded for this period.').waitFor();
    await page.getByLabel('Traffic metric').selectOption('consented_view');

    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await chart.waitFor();
      const bounds = await chart.boundingBox();
      assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1, `${engine} chart overflows at ${width}px`);
    }

    report = { ...emptyReport, from: emptyReport.today, traffic: { ...figures.traffic, timeseries: figures.traffic.timeseries.slice(1), pages: [] } };
    await page.getByLabel('Date range').selectOption('1');
    await page.getByRole('img', { name: /4 opt-in page views/ }).waitFor();
    await page.getByText('No page data for this period.').waitFor();
    assert(reportQueries.includes('days=1'));
    const yesterday = utcDayAgo(1);
    report = { ...emptyReport, from: yesterday, to: yesterday, traffic: { ...emptyReport.traffic, timeseries: figures.traffic.timeseries.slice(0, 1) } };
    await page.getByLabel('Date range').selectOption('custom');
    await page.getByLabel('From (UTC)').fill(yesterday.slice(0, 10));
    await page.getByLabel('To (UTC)').fill(yesterday.slice(0, 10));
    await page.getByRole('img', { name: /2 opt-in page views/ }).waitFor();
    assert(reportQueries.includes(`from=${yesterday.slice(0, 10)}&to=${yesterday.slice(0, 10)}`));

    await page.getByRole('button', { name: 'Detailed visitor analytics' }).tap();
    const visitorTable = page.getByRole('region', { name: 'Visitor sessions table' });
    await visitorTable.getByText('VIS-fixture-1').waitFor();
    await page.getByRole('button', { name: 'Next' }).tap();
    await visitorTable.getByText('VIS-fixture-2').waitFor();
    visitorSessions = 25;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await visitorTable.getByText('VIS-fixture-1').waitFor();
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      const bounds = await visitorTable.boundingBox();
      assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1, `${engine} visitor table overflows at ${width}px`);
    }
    await page.getByRole('button', { name: 'Aggregate traffic' }).tap();

    reportStatus = 503;
    await page.getByRole('button', { name: 'Refresh report' }).tap();
    const unavailable = page.getByRole('alert').filter({ hasText: 'Visitor analytics could not be loaded' });
    assert.match(await unavailable.innerText(), /fixture-report/);
    report = figures;
    reportStatus = 401;
    await page.getByRole('button', { name: 'Retry' }).tap();
    await chart.waitFor();
    assert.equal(refreshes, 1);
    reportStatus = 403;
    await page.getByRole('button', { name: 'Refresh report' }).tap();
    await page.getByRole('alert').filter({ hasText: 'does not have permission' }).waitFor();
    assert.deepEqual(errors, []);
    console.log(engine+' passed consent, withdrawal, automatic map loading, and dashboard rendering.');
    if (existingWarnings.length) console.log(engine+' reproduced '+existingWarnings.length+' baseline public-page hydration or prefetch warnings.');
  } finally {
    await browser.close();
  }
}

(async () => {
  const chromePath = process.env.BELTUS_TEST_CHROMIUM;
  await run('Chromium', await chromium.launch(chromePath ? { executablePath: chromePath } : {}));
  if (process.env.BELTUS_TEST_WEBKIT === 'true') await run('WebKit', await webkit.launch());
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
