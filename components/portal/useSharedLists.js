import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api/client';

// Shared lists stay outside the local workspace snapshot, including on an employee device.
export default function useSharedLists({ access, admin, data, setData, setWorkspaceError }) {
  const [state, setState] = useState(null);
  const lists = state?.access === access ? state.lists : null;
  const version = useRef(0);
  const pending = useRef(false);
  const refresh = useCallback(async (signal) => {
    if (!access || pending.current) return;
    const token = ++version.current;
    try {
      const result = await apiRequest('/page-access/workspace', { signal, cache: 'no-store' });
      if (!signal?.aborted && version.current === token) setState({ access, lists: result });
    } catch {
      if (!signal?.aborted && version.current === token) setWorkspaceError('Could not refresh contacts and follow-ups. Check your connection and reload the workspace.');
    }
  }, [access, setWorkspaceError]);

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    const sync = () => { if (!document.hidden) void refresh(controller.signal); };
    sync();
    const timer = window.setInterval(sync, 15000);
    window.addEventListener('focus', sync);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [access, refresh]);

  async function update(id, transform) {
    if (!access || !lists || pending.current) return false;
    if (!lists[id]) {
      if (!admin) return false;
      setData((prev) => ({ ...prev, [id]: transform(prev[id]) }));
      return true;
    }
    pending.current = true;
    const token = ++version.current;
    try {
      const { rows, revision } = lists[id];
      const result = await apiRequest('/page-access/workspace/' + id, {
        method: 'PUT', body: { rows: transform(rows), revision },
      });
      if (token === version.current) setState({ access, lists: { ...lists, [id]: result } });
      return true;
    } catch (error) {
      setWorkspaceError(error.message || 'Could not save this change.');
      return false;
    } finally {
      pending.current = false;
      void refresh();
    }
  }

  return {
    contacts: lists?.contacts?.rows ?? (admin && lists ? data.contacts : []),
    tasks: lists?.tasks?.rows ?? (admin && lists ? data.tasks : []),
    shared: lists ?? {}, update, refresh, ready: Boolean(lists),
  };
}
