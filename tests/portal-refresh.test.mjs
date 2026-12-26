import assert from 'node:assert/strict';
import test from 'node:test';
import { clearPortalRefresh, readPortalRefresh, savePortalRefresh } from '../lib/portal-refresh.mjs';

const employee = { id: 'one', role: 'employee', pageAccess: { packages: 'manage', blog: 'view' } };
const draft = { section: 'packages', 'fields.package': { 'name:0': 'Pending' } };

function tab(t) {
  const storage = new Map();
  globalThis.window = {
    location: { pathname: '/portal' },
    performance: { getEntriesByType: () => [{ type: 'reload' }] },
    sessionStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  };
  t.after(() => { delete globalThis.window; });
  return window;
}

test('only a reload of the same path, identity and grants can recover the draft', (t) => {
  const browser = tab(t);
  savePortalRefresh(employee, draft);
  assert.deepEqual(readPortalRefresh({ ...employee, pageAccess: { blog: 'view', packages: 'manage' } }), draft);
  for (const change of [{ id: 'two' }, { role: 'admin' }, { pageAccess: { packages: 'view' } }]) {
    assert.deepEqual(readPortalRefresh({ ...employee, ...change }), {});
  }
  browser.location.pathname = '/portal/clients';
  assert.deepEqual(readPortalRefresh(employee), {});
  browser.location.pathname = '/portal';
  browser.performance.getEntriesByType = () => [{ type: 'navigate' }];
  assert.deepEqual(readPortalRefresh(employee), {});
  browser.performance.getEntriesByType = () => [{ type: 'reload' }];
  clearPortalRefresh();
  assert.deepEqual(readPortalRefresh(employee), {});
});

test('malformed or unavailable browser storage does not break the workspace', (t) => {
  const browser = tab(t);
  browser.sessionStorage.getItem = () => '{';
  assert.deepEqual(readPortalRefresh(employee), {});
  Object.defineProperty(browser, 'sessionStorage', { get() { throw new Error('blocked'); } });
  savePortalRefresh(employee, draft);
  assert.deepEqual(readPortalRefresh(employee), {});
});

test('a full tab still keeps the current page if there is space for navigation alone', (t) => {
  const browser = tab(t);
  const { setItem } = browser.sessionStorage;
  browser.sessionStorage.setItem = (key, value) => {
    if (JSON.parse(value).state['fields.package']) throw new Error('quota');
    setItem(key, value);
  };
  savePortalRefresh(employee, draft);
  assert.deepEqual(readPortalRefresh(employee), { section: 'packages' });
});
