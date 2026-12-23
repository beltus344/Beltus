'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { NO_OPTIONAL, OPTIONAL_CATEGORIES, pageBucket } from '@/backend/src/config/website-privacy.mjs';
import { isWorkspacePath } from '@/lib/workspace-paths';
import { setPerformanceConsent } from '@/lib/browser-monitoring';
import { allowedView, consentRequest, loadConsent, sendAllowedView, sendVisitorActivity, sendVisitorView } from '@/lib/website-consent-client.mjs';

const ConsentContext = createContext(null);
const PENDING_CHOICE = 'beltus-cookie-choice-pending';
const SHARED_CHOICE = 'beltus-cookie-preferences';

function markPending(pending) {
  try {
    if (pending) sessionStorage.setItem(PENDING_CHOICE, '1');
    else sessionStorage.removeItem(PENDING_CHOICE);
  } catch { /* Optional tracking is still paused in memory. */ }
  try {
    localStorage.setItem(SHARED_CHOICE, pending ? 'pending' : 'saved');
    return true;
  } catch { return false; }
}

function sharedChoice() {
  try { return localStorage.getItem(SHARED_CHOICE); } catch { return null; }
}

function hasPendingChoice() {
  const choice = sharedChoice();
  if (choice !== null) return choice === 'pending';
  try { return sessionStorage.getItem(PENDING_CHOICE) === '1'; } catch { return false; }
}
const optionalCopy = {
  analytics: ['Analytics', 'Count public page views in aggregate.'],
  performance: ['Performance', 'Allow browser error and performance reporting through Sentry.'],
  marketing: ['Marketing', 'Permit advertising measurement. Beltus currently has no advertising tracker.'],
  visitorAnalytics: ['Visitor Analytics', 'Use a random browser ID to link visits and measure public pages, referrer category, session length, device, browser, operating system, and approximate country where available.'],
};
const actionClass = 'min-h-11 rounded-full border border-ink-900/15 px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-mist-100';

export function CookieSettingsButton({ className = '' }) {
  const openSettings = useContext(ConsentContext);
  if (!openSettings) return null;
  return <button type="button" className={className} onClick={openSettings}>Cookie settings</button>;
}

export default function CookieConsent({ children }) {
  const pathname = usePathname();
  const [consent, setConsent] = useState(null);
  const [visitorPolicyVersion, setVisitorPolicyVersion] = useState(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(true);
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [preferences, setPreferences] = useState(NO_OPTIONAL);
  const [visitorChoice, setVisitorChoice] = useState(null);
  const dialog = useRef(null);
  const channel = useRef(null);
  const loadRequest = useRef(null);
  const savingChoice = useRef(false);
  const pendingInMemory = useRef(false);
  const view = useRef({ pathname: null, controller: null });
  const visitorView = useRef({ pathname: null, controller: null });
  const previousPath = useRef(pathname);
  const navigated = useRef(false);

  const pause = useCallback(() => {
    view.current.controller?.abort();
    view.current.controller = null;
    visitorView.current.controller?.abort();
    visitorView.current.controller = null;
    setPerformanceConsent(false);
    setPaused(true);
  }, []);

  const load = useCallback(async () => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setLoadFailed(false);
    try {
      const data = await loadConsent({ signal: controller.signal });
      if (controller.signal.aborted) return;
      setConsent(data.consent);
      setVisitorPolicyVersion(data.visitorPolicyVersion || null);
      const pending = pendingInMemory.current || hasPendingChoice();
      setPaused(pending);
      if (!data.consent?.analytics) view.current.pathname = null;
      if (!data.consent?.visitorAnalytics) visitorView.current.pathname = null;
      setError(pending ? 'Your last choice was not confirmed. Review your cookie settings to continue.' : '');
    } catch {
      if (!controller.signal.aborted) {
        pause();
        setVisitorPolicyVersion(null);
        setLoadFailed(true);
        setError('Cookie settings are temporarily unavailable. Optional tracking is paused.');
      }
    } finally {
      if (!controller.signal.aborted) setReady(true);
    }
  }, [pause]);

  useEffect(() => {
    const viewState = view.current;
    const visitorState = visitorView.current;
    void load();
    function syncChoice(pending) {
      if (savingChoice.current) return;
      pendingInMemory.current = pending;
      setOpen(false);
      if (pending) {
        loadRequest.current?.abort();
        pause();
      } else void load();
    }
    const syncStorage = (event) => {
      if (event.key === SHARED_CHOICE) syncChoice(hasPendingChoice());
    };
    const recheckChoice = () => {
      setVisible(!document.hidden);
      if (savingChoice.current || document.hidden) return;
      const shared = sharedChoice();
      if (shared === 'saved') {
        pendingInMemory.current = false;
        void load();
      } else if (shared === 'pending') syncChoice(true);
      else if (hasPendingChoice() || pendingInMemory.current) syncChoice(true);
      else void load();
    };
    setVisible(!document.hidden);
    const recheckOnRestore = (event) => {
      if (!event.persisted) return;
      pause();
      view.current.pathname = null;
      visitorView.current.pathname = null;
      recheckChoice();
    };
    window.addEventListener('storage', syncStorage);
    window.addEventListener('pageshow', recheckOnRestore);
    document.addEventListener('visibilitychange', recheckChoice);
    if (typeof BroadcastChannel === 'function') {
      channel.current = new BroadcastChannel(SHARED_CHOICE);
      channel.current.onmessage = ({ data }) => {
        if (data === 'pause' || data === 'saved') syncChoice(data === 'pause');
      };
    }
    return () => {
      window.removeEventListener('storage', syncStorage);
      window.removeEventListener('pageshow', recheckOnRestore);
      document.removeEventListener('visibilitychange', recheckChoice);
      loadRequest.current?.abort();
      viewState.controller?.abort();
      viewState.controller = null;
      visitorState.controller?.abort();
      visitorState.controller = null;
      channel.current?.close();
      channel.current = null;
      setPerformanceConsent(false);
    };
  }, [load, pause]);

  useEffect(() => {
    const publicPage = Boolean(pageBucket(pathname));
    setPerformanceConsent(!paused && publicPage && consent?.performance === true);
    if (previousPath.current !== pathname) navigated.current = true;
    previousPath.current = pathname;
    if (!publicPage) {
      view.current.pathname = null;
      visitorView.current.pathname = null;
    }
    if (paused || !publicPage) return;
    const referrer = navigated.current ? location.origin : document.referrer;
    for (const [category, state, send] of [
      ['analytics', view.current, sendAllowedView],
      ['visitorAnalytics', visitorView.current, sendVisitorView],
    ]) {
      if (consent?.[category] !== true || (category === 'visitorAnalytics' && !visible)) continue;
      state.controller ??= new AbortController();
      if (state.pathname === pathname) continue;
      const event = allowedView(consent, pathname, referrer, location.origin, globalThis.crypto?.randomUUID?.(), category);
      if (!event) continue;
      state.pathname = pathname;
      const { signal } = state.controller;
      void send(event, signal).catch(() => {
        if (!signal.aborted && process.env.NODE_ENV === 'development') console.warn('A consented website event could not be saved.');
      });
    }
  }, [consent, paused, pathname, visible]);

  useEffect(() => {
    const page = pageBucket(pathname);
    if (paused || !visible || !page || consent?.visitorAnalytics !== true) return;
    const signal = visitorView.current.controller?.signal;
    if (!signal) return;
    let lastActivity = -Infinity;
    const markActivity = (event) => {
      const now = performance.now();
      if (!event.isTrusted || event.repeat || document.hidden || signal.aborted || now - lastActivity < 30_000) return;
      lastActivity = now;
      void sendVisitorActivity(page, signal).catch(() => {});
    };
    const events = ['pointerdown', 'keydown', 'wheel'];
    for (const event of events) window.addEventListener(event, markActivity, { passive: true, capture: true });
    return () => {
      for (const event of events) window.removeEventListener(event, markActivity, true);
    };
  }, [consent?.visitorAnalytics, paused, pathname, visible]);

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current?.close();
  }, [open]);

  const openSettings = () => {
    setVisitorChoice(null);
    setPreferences(Object.fromEntries([...OPTIONAL_CATEGORIES, 'visitorAnalytics'].map((key) => [key, consent?.[key] === true])));
    setOpen(true);
  };

  async function save(intent) {
    if (savingChoice.current) return;
    savingChoice.current = true;
    loadRequest.current?.abort();
    pause();
    setSaving(true);
    setError('');
    const withdraw = intent === 'withdrawn';
    const standardPreferences = Object.fromEntries(OPTIONAL_CATEGORIES.map((key) => [key, preferences[key]]));
    const body = withdraw ? {} : intent === 'customized' ? {
      intent, preferences: standardPreferences,
      ...(visitorChoice && { visitorChoice, visitorPolicyVersion }),
    } : intent === 'accepted' ? { intent, visitorChoice: 'enable', visitorPolicyVersion } : { intent };
    try {
      const persist = async () => {
        pendingInMemory.current = true;
        if (!markPending(true)) channel.current?.postMessage('pause');
        const { data } = await consentRequest(withdraw ? '/consent/withdraw' : '/consent', { body });
        pendingInMemory.current = false;
        if (!markPending(false)) channel.current?.postMessage('saved');
        setConsent(data.consent);
        setLoadFailed(false);
        if (!data.consent?.analytics) view.current.pathname = null;
        if (!data.consent?.visitorAnalytics) visitorView.current.pathname = null;
        setPaused(false);
        setReady(true);
        setOpen(false);
      };
      if (navigator.locks) await navigator.locks.request(SHARED_CHOICE, persist);
      else await persist();
    } catch (error) {
      setError(error.code === 'VISITOR_POLICY_CHANGED'
        ? 'The Visitor Analytics policy changed. Reload this page to review the new wording.'
        : 'Your choices could not be saved. Optional tracking is paused here. Please try again.');
    } finally {
      savingChoice.current = false;
      setSaving(false);
    }
  }

  const retry = loadFailed && <button type="button" disabled={saving} className="ml-2 font-semibold underline" onClick={() => void load()}>Retry loading</button>;
  const showBanner = ready && !consent && !open && !isWorkspacePath(pathname);
  const hasOptional = consent?.visitorAnalytics || OPTIONAL_CATEGORIES.some((key) => consent?.[key]);

  return (
    <ConsentContext.Provider value={openSettings}>
      {children}
      {showBanner && (
        <aside aria-labelledby="cookie-banner-title" className="fixed inset-x-3 bottom-[max(0.75rem,var(--safe-bottom))] z-[90] mx-auto max-h-[calc(var(--viewport-height)-max(0.75rem,var(--safe-top))-max(0.75rem,var(--safe-bottom)))] w-auto max-w-3xl overflow-y-auto overscroll-contain rounded-3xl border border-ink-900/10 bg-white p-4 text-ink-900 shadow-2xl sm:p-6">
          <h2 id="cookie-banner-title" className="text-lg font-semibold">Your cookie choices</h2>
          <p className="mt-1 text-sm leading-relaxed text-mist-500">
            Accept All Cookies enables aggregate analytics, performance reporting, marketing and Visitor Analytics. Visitor Analytics uses a random browser ID to measure public page paths, visit times, session length, device category, browser, operating system, referrer category and approximate country where a trusted source is available. Choose Customize Preferences to control each category.{' '}
            <Link href="/privacy-policy" className="font-semibold text-electric-800 underline">Privacy policy</Link>
          </p>
          {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}{retry}</p>}
          <div className="mt-4 grid gap-2 sm:flex sm:flex-wrap">
            <button className={actionClass} type="button" disabled={saving || !visitorPolicyVersion} onClick={() => void save('accepted')}>Accept All Cookies</button>
            <button className={actionClass} type="button" disabled={saving} onClick={() => void save('rejected')}>Reject Optional Cookies</button>
            <button className={actionClass} type="button" disabled={saving} onClick={openSettings}>Customize Preferences</button>
          </div>
        </aside>
      )}
      {!showBanner && !open && error && !isWorkspacePath(pathname) && (
        <p role="alert" className="fixed inset-x-3 bottom-[max(0.75rem,var(--safe-bottom))] z-[90] mx-auto max-w-lg rounded-xl border border-rose-100 bg-white p-4 text-sm text-rose-700">
          {error}{retry} <button type="button" className="font-semibold underline" onClick={openSettings}>Cookie settings</button>
        </p>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="cookie-settings-title"
        onCancel={(event) => {
          event.preventDefault();
          if (!savingChoice.current) setOpen(false);
        }}
        className="m-auto max-h-[calc(var(--viewport-height)-max(1rem,var(--safe-top))-max(1rem,var(--safe-bottom)))] w-[min(32rem,calc(100%-2rem))] overflow-y-auto rounded-3xl bg-white p-5 text-ink-900 shadow-2xl backdrop:bg-ink-950/60 sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="cookie-settings-title" className="text-xl font-semibold">Cookie preferences</h2>
          <button type="button" className="min-h-11 rounded-full px-3 text-sm font-semibold text-ink-950" disabled={saving} onClick={() => setOpen(false)}>Close</button>
        </div>
        <ul className="mt-3 divide-y divide-ink-900/10">
          <li className="flex items-start justify-between gap-3 py-3">
            <div><h3 className="font-semibold">Necessary cookies</h3><p className="text-sm text-mist-500">Used for sign-in, security, and remembering your choices.</p></div>
            <span className="shrink-0 text-xs font-semibold text-mist-500">Always enabled</span>
          </li>
          {[...OPTIONAL_CATEGORIES, ...(visitorPolicyVersion ? ['visitorAnalytics'] : [])].map((key) => (
            <li key={key}>
              <label className="flex min-h-11 cursor-pointer items-start justify-between gap-3 py-3">
                <span><span className="block font-semibold">{optionalCopy[key][0]}</span><span className="text-sm text-mist-500">{optionalCopy[key][1]}</span></span>
                <input className="mt-1 h-5 w-5 shrink-0 accent-electric-700" type="checkbox" checked={preferences[key]} disabled={saving} onChange={(event) => {
                  const checked = event.target.checked;
                  setPreferences({ ...preferences, [key]: checked });
                  if (key === 'visitorAnalytics') setVisitorChoice(checked ? 'enable' : 'disable');
                }} />
              </label>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="mb-3 text-sm text-rose-700">{error}{retry}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionClass} disabled={saving} onClick={() => void save('customized')}>{saving ? 'Saving…' : 'Save preferences'}</button>
          <button type="button" className={actionClass} disabled={saving || !visitorPolicyVersion} onClick={() => void save('accepted')}>Accept All Cookies</button>
          <button type="button" className={actionClass} disabled={saving} onClick={() => void save(hasOptional ? 'withdrawn' : 'rejected')}>{hasOptional ? 'Withdraw optional consent' : 'Reject Optional Cookies'}</button>
        </div>
      </dialog>
    </ConsentContext.Provider>
  );
}
