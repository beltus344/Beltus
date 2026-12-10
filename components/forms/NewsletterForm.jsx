'use client';

import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import posthog from 'posthog-js';
import { ArrowRight, Check, Loader2 } from 'lucide-react';
import { setEmail, subscribeNewsletter } from '@/redux/slices/newsletterSlice';
import { validateNewsletter } from '@/lib/validators';

export default function NewsletterForm({ variant = 'dark', compact = false }) {
  const dispatch = useDispatch();
  const { email, status, error, message } = useSelector((s) => s.newsletter);
  const [localError, setLocalError] = useState(null);

  const onSubmit = (event) => {
    event.preventDefault();
    const validation = validateNewsletter(email);
    if (validation) {
      setLocalError(validation);
      return;
    }
    setLocalError(null);
    dispatch(subscribeNewsletter(email.trim()))
      .unwrap()
      .then(() => posthog.capture('newsletter_subscribed', { variant, compact }))
      .catch(() => {});
  };

  const dark = variant === 'dark';

  return (
    <div className={compact ? '' : 'max-w-md'}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="newsletter-email" className="sr-only">
          Email address
        </label>
        <input
          id="newsletter-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            dispatch(setEmail(e.target.value));
            if (localError) setLocalError(null);
          }}
          placeholder={status === 'succeeded' ? 'Subscribed' : 'you@company.com'}
          aria-invalid={Boolean(localError || error)}
          aria-describedby={localError || error ? 'newsletter-error' : undefined}
          disabled={status === 'loading'}
          className={`h-12 w-full rounded-full px-4 text-[13.5px] outline-none transition-colors disabled:opacity-60 ${
            dark
              ? 'border border-white/12 bg-white/[0.05] text-white placeholder:text-mist-400 focus:border-cyan-400/60'
              : 'border border-ink-900/10 bg-white text-ink-900 placeholder:text-mist-400 focus:border-electric-500/60'
          }`}
        />
        <button
          type="submit"
          disabled={status === 'loading'}
          className={`inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-[13px] font-semibold transition-transform duration-300 hover:-translate-y-0.5 disabled:opacity-70 ${
            dark ? 'bg-white text-ink-950' : 'bg-ink-950 text-white'
          }`}
        >
          {status === 'loading' ? (
            <>
              <Loader2 size={15} className="animate-spin" /> Sending
            </>
          ) : status === 'succeeded' ? (
            <>
              <Check size={15} /> Subscribed
            </>
          ) : (
            <>
              Subscribe <ArrowRight size={15} />
            </>
          )}
        </button>
      </form>

      {localError || error ? (
        <p id="newsletter-error" role="alert" className="mt-2.5 pl-1 text-[12.5px] text-rose-400">
          {localError || error}
        </p>
      ) : null}

      {status === 'succeeded' && message ? (
        <p role="status" className="mt-2.5 pl-1 text-[12.5px] text-emerald-400">
          {message}
        </p>
      ) : null}

      {!localError && !error && status !== 'succeeded' ? (
        <p className={`mt-2.5 pl-1 text-[11.5px] ${dark ? 'text-mist-500' : 'text-mist-400'}`}>
          Occasional insights on web, SEO and software. No spam.
        </p>
      ) : null}
    </div>
  );
}
