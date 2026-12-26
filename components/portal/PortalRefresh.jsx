'use client';

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import { purgeOldAttachments } from '@/lib/portal-draft-files.mjs';
import { clearPortalRefresh, readPortalRefresh, savePortalRefresh } from '@/lib/portal-refresh.mjs';

const RefreshContext = createContext(null);
const Scope = createContext('');

// A record may disappear while the directory loads. Its draft must never populate
// the next record opened in the same tab.
export function RefreshScope({ name, children }) {
  return <Scope.Provider value={name + ':'}>{children}</Scope.Provider>;
}

export function PortalRefresh({ user, children }) {
  const [store] = useState(() => ({
    pending: new Map(Object.entries(readPortalRefresh(user))),
    mounted: new Map(),
  }));

  useLayoutEffect(() => {
    // Keep pending entries through a second reload while their screen is still fetching.
    function snapshot() {
      const state = Object.fromEntries(store.pending);
      for (const [name, read] of store.mounted) state[name] = read();
      savePortalRefresh(user, state);
    }
    function visibility() {
      if (document.hidden) snapshot();
      else clearPortalRefresh();
    }
    clearPortalRefresh();
    purgeOldAttachments();
    window.addEventListener('pagehide', snapshot);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('pagehide', snapshot);
      document.removeEventListener('visibilitychange', visibility);
      clearPortalRefresh();
    };
  }, [store, user]);

  return <RefreshContext.Provider value={store}>{children}</RefreshContext.Provider>;
}

// Read only once. Closing a dialog unregisters its fields, so reopening starts clean.
// Select only the working values, never whole API responses, auth data or pending actions.
function useRegister(key, read) {
  const store = useContext(RefreshContext);
  useLayoutEffect(() => {
    if (!store) return;
    store.pending.delete(key);
    store.mounted.set(key, read);
    return () => { store.mounted.delete(key); };
  }, [store, key, read]);
}

function usePending(key) {
  const store = useContext(RefreshContext);
  const [saved] = useState(() => store?.pending.get(key));
  return saved;
}

export function useRefreshSnapshot(name, read) {
  const key = useContext(Scope) + name;
  const saved = usePending(key);
  useRegister(key, read);
  return saved;
}

export function useRefreshState(name, initial, serialize = (value) => value) {
  const key = useContext(Scope) + name;
  const saved = usePending(key);
  const [value, setValue] = useState(saved === undefined ? initial : saved);
  useRegister(key, () => serialize(value));
  return [value, setValue, saved !== undefined];
}

// Resolve IDs against the freshly authorized list before opening an existing record.
export function useRefreshRecord(key, rows, initial = null) {
  const [id, setId] = useRefreshState(key, initial?.id ?? initial?._id ?? null);
  const select = useCallback((row) => setId(row?.id ?? row?._id ?? null), [setId]);
  return [id ? rows.find((row) => (row.id ?? row._id) === id) : null, select, id];
}

function fields(form, visit) {
  const counts = new Map();
  for (const field of form.elements) {
    const { name, type } = field;
    if (!name || field.readOnly || !['INPUT', 'SELECT', 'TEXTAREA'].includes(field.tagName)
      || ['password', 'hidden', 'file', 'submit', 'button', 'reset'].includes(type)
      || /password|token|secret|otp|verificationCode|aadhaar/i.test(name)
      || /password|one-time-code/i.test(field.autocomplete)) continue;
    const index = counts.get(name) || 0;
    counts.set(name, index + 1);
    visit(field, name + ':' + index, type === 'checkbox' || type === 'radio');
  }
}

// Uncontrolled fields keep native form validation and FormData submission. Never
// replay input events, which could trigger uploads, requests or recalculations.
export function RefreshForm({ draftKey, ...props }) {
  const form = useRef(null);
  const saved = useRefreshSnapshot('fields.' + draftKey, () => {
    const changes = { expanded: [...form.current.querySelectorAll('details')].map((element) => element.open) };
    fields(form.current, (field, key, check) => {
      if (check) {
        if (field.checked !== field.defaultChecked) changes[key] = field.checked;
      } else if (field.tagName === 'SELECT' || field.value !== field.defaultValue) {
        changes[key] = field.value;
      }
    });
    return changes;
  });
  useLayoutEffect(() => {
    if (!saved) return;
    form.current.querySelectorAll('details').forEach((element, index) => {
      if (saved.expanded?.[index]) element.open = true;
    });
    fields(form.current, (field, key, check) => {
      if (!Object.hasOwn(saved, key)) return;
      if (check) field.checked = saved[key];
      else if (field.tagName !== 'SELECT' || [...field.options].some((option) => option.value === saved[key])) {
        field.value = saved[key];
      }
    });
  }, [saved]);
  return <form {...props} ref={form} onSubmitCapture={(event) => {
    if (form.current.querySelector('input[data-restoring]')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }} />;
}
