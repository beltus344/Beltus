'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, CircleAlert, Send, Trash2, X } from 'lucide-react';
import styles from './PortalAlert.module.css';

const appearance = {
  success: { icon: Check, title: 'Success' },
  error: { icon: CircleAlert, title: 'Something went wrong' },
  warning: { icon: AlertTriangle, title: 'Please review' },
  delete: { icon: Trash2 },
  send: { icon: Send },
};

const subscribe = () => () => {};
const browserTarget = () => document.body;
const serverTarget = () => null;

// Keep alerts above scrollable forms and nested dialogs without inheriting their layout.
export default function PortalAlert({ message, ...props }) {
  const target = useSyncExternalStore(subscribe, browserTarget, serverTarget);
  if (!message || !target) return null;
  return createPortal(<AlertCard key={message} message={message} {...props} />, target);
}

function AlertCard({ tone = 'error', title, message, actionLabel, onConfirm, onDismiss, onRetry }) {
  const id = useId();
  const dialog = useRef(null);
  const [closed, setClosed] = useState(false);
  const [paused, setPaused] = useState(false);
  const { icon: Icon, title: defaultTitle } = appearance[tone];
  const success = tone === 'success';
  const dismiss = () => {
    setClosed(true);
    onDismiss?.();
  };
  // Screen refreshes should not restart a notification's timer.
  const autoDismiss = useRef(dismiss);
  useLayoutEffect(() => { autoDismiss.current = dismiss; });

  useLayoutEffect(() => {
    const layer = dialog.current;
    if (!layer) return;
    layer.showModal();
    return () => layer.close();
  }, [closed, success]);

  useEffect(() => {
    if (!success || closed || paused) return;
    const timer = setTimeout(() => autoDismiss.current(), Math.min(9000, Math.max(3500, message.length * 55)));
    return () => clearTimeout(timer);
  }, [success, closed, paused, message]);

  if (closed) return null;
  const body = <>
    <span className={styles.symbol} aria-hidden="true"><Icon size={26} strokeWidth={2.2} /></span>
    <div className={styles.copy}>
      <h2 id={id}>{title || defaultTitle}</h2>
      <p id={`${id}-message`} role={tone === 'error' ? 'alert' : undefined}>{message}</p>
    </div>
  </>;

  if (success) return (
    <div className={`${styles.card} ${styles.success}`} role="status" aria-atomic="true"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onKeyDown={(event) => { if (event.key === 'Escape') dismiss(); }}>
      {body}
      <button type="button" className={styles.close} aria-label="Dismiss notification" onClick={dismiss}><X size={18} /></button>
    </div>
  );

  return (
    <dialog ref={dialog} role={onConfirm ? 'alertdialog' : 'dialog'} className={`${styles.card} ${styles[tone]}`}
      aria-labelledby={id} aria-describedby={`${id}-message`}
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); dismiss(); }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) dismiss();
      }}>
      <div className={styles.panel}>
        {body}
        <div className={styles.actions}>
          {onConfirm ? <>
            <button type="button" onClick={dismiss}>Cancel</button>
            <button type="button" className={styles.primary} onClick={onConfirm}>{actionLabel}</button>
          </> : onRetry ? <>
            <button type="button" onClick={dismiss}>Close</button>
            <button type="button" className={styles.primary} onClick={onRetry}>Retry</button>
          </> : <button type="button" className={styles.primary} onClick={dismiss}>Got it</button>}
        </div>
        <button type="button" className={styles.close} aria-label="Dismiss notification" onClick={dismiss}><X size={18} /></button>
      </div>
    </dialog>
  );
}

// Leave a retry action in the page when a resource is unavailable.
export function PortalLoadError({ title, message, onRetry }) {
  const [dismissed, setDismissed] = useState(false);
  return dismissed ? (
    <div className={styles.retry}>
      <p>{message}</p>
      <button type="button" className="crm-secondary-button" onClick={onRetry}>Retry</button>
    </div>
  ) : <PortalAlert title={title} message={message} onRetry={onRetry} onDismiss={() => setDismissed(true)} />;
}

// A confirmation belongs to the screen that opened it. Leaving that screen cancels the action.
export function usePortalConfirm() {
  const [options, setOptions] = useState(null);
  const pending = useRef(null);
  useEffect(() => () => { pending.current?.(false); }, []);
  const ask = (details) => new Promise((resolve) => {
    if (pending.current) return resolve(false);
    pending.current = resolve;
    setOptions(details);
  });
  const finish = (accepted) => {
    pending.current?.(accepted);
    pending.current = null;
    setOptions(null);
  };
  return [ask, options && <PortalAlert {...options} onConfirm={() => finish(true)} onDismiss={() => finish(false)} />];
}
