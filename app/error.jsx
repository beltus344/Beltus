'use client';

import { useEffect } from 'react';
import { captureException } from '@sentry/nextjs';
import Link from 'next/link';
import posthog from 'posthog-js';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    if (!error?.digest) captureException(error);
    posthog.captureException(error);
  }, [error]);

  return (
    <section className="section flex min-h-[70vh] items-center bg-mist-50">
      <div className="container-x">
        <div className="mx-auto max-w-lg rounded-3xl border border-ink-900/[0.08] bg-white p-8 text-center">
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/10 text-amber-600">
            <AlertTriangle size={24} />
          </span>
          <h1 className="mt-5 font-display text-[22px] font-semibold text-ink-900">Something went wrong</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-mist-500">
            An unexpected error occurred while loading this page. You can retry, or head back to safety.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-2 rounded-full bg-ink-950 px-5 py-2.5 text-[12.5px] font-semibold text-white"
            >
              <RotateCcw size={13} /> Try again
            </button>
            <Link
              href="/"
              className="rounded-full border border-ink-900/15 px-5 py-2.5 text-[12.5px] font-semibold text-ink-900"
            >
              Back to home
            </Link>
          </div>
          <p className="mt-5 text-[11.5px] text-mist-400">
            Still stuck? Email{' '}
            <a href="mailto:contact.beltuz@gmail.com" className="font-medium text-ink-900">
              contact.beltuz@gmail.com
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
