import { pageBucket, referrerCategory } from '../backend/src/config/website-privacy.mjs';

const ROOT = '/api/v1/website';

export async function consentRequest(path = '/consent', { body, signal } = {}) {
  const response = await fetch(`${ROOT}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
    cache: 'no-store',
    credentials: 'same-origin',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const error = new Error('Cookie settings are unavailable.');
    error.code = payload?.error?.code;
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export async function loadConsent({ signal } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const payload = await consentRequest('/consent', { signal });
      const data = payload?.data;
      if (payload?.ok !== true || !data || typeof data.policyVersion !== 'string' ||
          (data.consent !== null && data.consent?.necessary !== true)) {
        throw new Error('Cookie settings response was invalid.');
      }
      return data;
    } catch (error) {
      if (signal?.aborted || attempt || (error.status && error.status < 500)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (signal?.aborted) throw error;
    }
  }
}

export function allowedView(consent, pathname, referrer, origin, eventId, category = 'analytics') {
  if (consent?.necessary !== true || consent?.[category] !== true || !eventId) return null;
  const page = pageBucket(pathname);
  if (!page) return null;
  return { eventId, page, source: referrerCategory(referrer, origin) };
}

async function sendEvent(path, event, signal, retry) {
  const send = () => fetch(`${ROOT}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
    cache: 'no-store',
    credentials: 'same-origin',
    referrerPolicy: 'no-referrer',
    signal,
  });
  let response = await send().catch(() => null);
  if (retry && !signal?.aborted && (!response || response.status >= 500)) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    if (!signal?.aborted) response = await send();
  }
  if (!signal?.aborted && !response?.ok) {
    throw new Error(`Page-view collection failed (${response?.status ?? 'network'}).`);
  }
}

export function sendAllowedView(event, signal) {
  return sendEvent('/events', event, signal, true);
}

export function sendVisitorView(event, signal) {
  return sendEvent('/events/visitor', { ...event, kind: 'view' }, signal, true);
}

export function sendVisitorActivity(page, signal) {
  return sendEvent('/events/visitor', { page, kind: 'activity' }, signal, false);
}
