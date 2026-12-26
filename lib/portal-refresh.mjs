const storageKey = 'beltus:portal-refresh:v1';

// Only a real reload of this URL, in the verified account's tab, can resume a draft.
export function workspaceOwner(user) {
  return JSON.stringify([user.role, user.id, Boolean(user.quoteClientAdmin),
    user.employeeProfile?.designation, Object.entries(user.pageAccess || {}).sort()]);
}

export function clearPortalRefresh() {
  try { window.sessionStorage.removeItem(storageKey); } catch { /* Storage can be disabled. */ }
}

export function readPortalRefresh(user) {
  try {
    if (!user.id || window.performance.getEntriesByType('navigation')[0]?.type !== 'reload') return {};
    const saved = JSON.parse(window.sessionStorage.getItem(storageKey));
    if (saved?.owner === workspaceOwner(user) && saved.path === window.location.pathname &&
      saved.state && typeof saved.state === 'object') return saved.state;
  } catch { /* Ignore unavailable storage and incomplete snapshots. */ }
  return {};
}

export function savePortalRefresh(user, state) {
  if (!user.id) return;
  const save = (data) => window.sessionStorage.setItem(storageKey, JSON.stringify({
    owner: workspaceOwner(user), path: window.location.pathname, state: data,
  }));
  try {
    save(state);
  } catch {
    // Even if the tab is out of space, try to keep the current page.
    clearPortalRefresh();
    try { save({ section: state.section }); } catch { /* Storage can be disabled. */ }
  }
}
