import { randomBytes } from 'node:crypto';
import { workspaceStorageKey } from '@/lib/local-workspace';

const parentOrigin = 'http://localhost:3100';

// The frame runs on port 3000, which owns the existing browser workspace data.
export function GET(request) {
  if (process.env.NODE_ENV !== 'development' || request.headers.get('host') !== 'localhost:3000') {
    return new Response(null, { status: 404 });
  }

  const nonce = randomBytes(18).toString('base64');
  const script = `
    const origin = ${JSON.stringify(parentOrigin)};
    const keyFor = ${workspaceStorageKey.toString()};
    const workspacePrefix = 'beltus-crm-data-v1';
    let userId;
    const send = (kind, value) => parent.postMessage({ kind, value }, origin);
    async function authenticatedKey(expectedId) {
      const response = await fetch('/api/v1/auth/me', { cache: 'no-store' });
      if (!response.ok) return null;
      const { data } = await response.json();
      const user = data?.user;
      return user?.id === expectedId && ['admin', 'employee'].includes(user.role) ? keyFor(user) : null;
    }
    let requests = Promise.resolve();
    addEventListener('message', (event) => {
      if (event.origin !== origin || event.source !== parent) return;
      const { kind, userId: expectedId, previous, value } = event.data || {};
      if (typeof expectedId !== 'string' || !['beltus-workspace-read', 'beltus-workspace-write'].includes(kind)) return;
      requests = requests.then(async () => {
        const key = await authenticatedKey(expectedId);
        if (!key) return send('beltus-workspace-error');
        userId = expectedId;
        const current = localStorage.getItem(key);
        if (kind === 'beltus-workspace-write') {
          if (previous !== current) return send('beltus-workspace-conflict', current);
          if (typeof value !== 'string') return send('beltus-workspace-error');
          const snapshot = JSON.parse(value);
          if (![snapshot.contacts, snapshot.leads, snapshot.tasks].every(Array.isArray) || !snapshot.settings) return;
          localStorage.setItem(key, value);
          return send('beltus-workspace-written', value);
        }
        send('beltus-workspace-state', localStorage.getItem(key));
      }).catch(() => send('beltus-workspace-error'));
    });
    addEventListener('storage', async (event) => {
      if (!userId || event.storageArea !== localStorage || !event.key?.startsWith(workspacePrefix)) return;
      try {
        const key = await authenticatedKey(userId);
        if (key && event.key === key) send('beltus-workspace-state', localStorage.getItem(key));
      } catch { /* The next authenticated read restores synchronization. */ }
    });
    send('beltus-workspace-ready');
  `;
  return new Response(`<!doctype html><script nonce="${nonce}">${script}</script>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors ${parentOrigin}`,
    },
  });
}
