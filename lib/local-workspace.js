export function workspaceStorageKey(user) {
  const workspacePrefix = 'beltus-crm-data-v1';
  if (user.quoteClientAdmin) return `${workspacePrefix}:quote-admin:${user.id}`;
  if (user.role === 'employee') return `${workspacePrefix}:employee:${user.id}`;
  return workspacePrefix;
}

export async function connectLocalWorkspace(user, onUpdate, signal) {
  if (process.env.NODE_ENV !== 'development' || window.location.origin !== 'http://localhost:3100') return null;

  const origin = 'http://localhost:3000';
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'Local workspace storage';
  frame.src = `${origin}/dev-workspace-storage`;

  return new Promise((resolve) => {
    let connected = false;
    let current;
    let pending;
    let writing = false;
    const send = (message) => frame.contentWindow?.postMessage({ userId: user.id, ...message }, origin);
    const flush = () => {
      if (writing || pending === undefined) return;
      const value = pending;
      pending = undefined;
      if (value === current) return;
      writing = true;
      send({ kind: 'beltus-workspace-write', previous: current, value });
    };
    const close = () => {
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      signal.removeEventListener('abort', close);
      frame.remove();
      if (!connected) resolve(null);
    };
    const receive = (event) => {
      if (event.origin !== origin || event.source !== frame.contentWindow) return;
      const { kind, value } = event.data || {};
      if (kind === 'beltus-workspace-ready') {
        send({ kind: 'beltus-workspace-read' });
      } else if (kind === 'beltus-workspace-written') {
        current = value;
        writing = false;
        flush();
      } else if (kind === 'beltus-workspace-conflict') {
        pending = undefined;
        writing = false;
        current = value;
        onUpdate(value, 'Another tab updated this workspace. Check the latest list and try your change again.');
      } else if (kind === 'beltus-workspace-state' && (typeof value === 'string' || value === null)) {
        current = value;
        if (connected) {
          if (!writing) onUpdate(value);
        } else {
          connected = true;
          clearTimeout(timeout);
          resolve({
            initialValue: value,
            save(next) {
              pending = next;
              flush();
            },
          });
        }
      } else if (kind === 'beltus-workspace-error') {
        if (!connected) return close();
        pending = undefined;
        writing = false;
        onUpdate(current, 'Changes could not be saved. Check your local workspace and try again.');
      }
    };
    const timeout = setTimeout(close, 8000);
    window.addEventListener('message', receive);
    signal.addEventListener('abort', close, { once: true });
    if (signal.aborted) close();
    else document.body.append(frame);
  });
}
