'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, X, Sparkles } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { dismissAnnouncement } from '@/redux/slices/uiSlice';
import { site } from '@/data/site';

const STORAGE_KEY = 'beltus-announcement-dismissed';

export default function AnnouncementBar() {
  const dispatch = useDispatch();
  const dismissed = useSelector((s) => s.ui.announcementDismissed);
  const [ready, setReady] = useState(false);
  const [roleIndex, setRoleIndex] = useState(0);

  useEffect(() => {
    if (!site.hiring.enabled) return;
    setReady(true);
    if (typeof window !== 'undefined' && sessionStorage.getItem(STORAGE_KEY) === '1') {
      dispatch(dismissAnnouncement());
    }
  }, [dispatch]);

  useEffect(() => {
    if (!ready || dismissed) return undefined;
    const id = setInterval(() => {
      setRoleIndex((i) => (i + 1) % site.hiring.roles.length);
    }, 3600);
    return () => clearInterval(id);
  }, [ready, dismissed]);

  const handleDismiss = () => {
    dispatch(dismissAnnouncement());
    if (typeof window !== 'undefined') sessionStorage.setItem(STORAGE_KEY, '1');
  };

  if (!ready || dismissed || !site.hiring.enabled) return null;

  return (
    <div className="relative z-[60] overflow-hidden border-b border-white/10 bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0 opacity-70" aria-hidden="true">
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(232,131,78,0.28),rgba(242,167,121,0.22),rgba(232,131,78,0.18))]" />
        <div className="absolute inset-0 grid-lines opacity-30" />
      </div>
      <div className="container-x relative flex h-[42px] items-center justify-center gap-3 text-[12.5px]">
        <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-100 sm:inline-flex">
          <Sparkles size={11} strokeWidth={2.2} /> We are hiring
        </span>
        <p className="flex min-w-0 items-center gap-2">
          <span className="hidden text-mist-300 sm:inline">Open role:</span>
          <span
            key={roleIndex}
            className="animate-[fadeIn_420ms_ease] truncate font-medium text-white"
            style={{ animation: 'fadeIn 420ms ease' }}
          >
            {site.hiring.roles[roleIndex]}
          </span>
        </p>
        <Link
          href="/careers"
          className="group hidden shrink-0 items-center gap-1 text-[12px] font-semibold text-cyan-300 transition-colors hover:text-white sm:inline-flex"
        >
          View openings
          <ArrowUpRight size={13} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss hiring announcement"
          className="absolute right-4 rounded-full p-1.5 text-mist-300 transition-colors hover:bg-white/10 hover:text-white sm:right-6"
        >
          <X size={14} />
        </button>
      </div>
      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
