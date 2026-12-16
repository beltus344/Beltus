'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Sparkles, X } from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { dismissAnnouncement } from '@/redux/slices/uiSlice';
import { site } from '@/data/site';
import SocialLinks from '@/components/layout/SocialLinks';

const STORAGE_KEY = 'beltus-announcement-dismissed';

export default function AnnouncementBar({ showSocialLinks = false }) {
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
    <div className="relative z-[60] border-b border-white/10 bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0 opacity-70" aria-hidden="true">
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(232,131,78,0.28),rgba(242,167,121,0.22),rgba(232,131,78,0.18))]" />
        <div className="absolute inset-0 grid-lines opacity-30" />
      </div>
      <div className={showSocialLinks
        ? 'relative flex items-center gap-1 pl-[max(0.5rem,var(--safe-left))] pr-[max(0.5rem,var(--safe-right))] sm:gap-3 sm:pl-[max(1rem,var(--safe-left))] sm:pr-[max(1rem,var(--safe-right))]'
        : 'container-x relative'
      }>
        <div className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 text-[12.5px] sm:gap-3">
          <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-100 sm:inline-flex">
            <Sparkles size={11} strokeWidth={2.2} /> We are hiring
          </span>
          <p className="flex min-w-0 items-center gap-2 py-1.5 text-center">
            <span className="hidden text-mist-300 sm:inline">Open role:</span>
            <span
              key={roleIndex}
              className="animate-[fadeIn_420ms_ease] break-words font-medium text-white"
              style={{ animation: 'fadeIn 420ms ease' }}
            >
              {site.hiring.roles[roleIndex]}
            </span>
          </p>
          <Link
            href="/careers"
            className="group inline-flex shrink-0 items-center gap-1 py-2 text-[12px] font-semibold text-cyan-300 transition-colors hover:text-white"
          >
            <span className="sm:hidden">Careers</span><span className="hidden sm:inline">View openings</span>
            <ArrowUpRight size={13} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss hiring announcement"
            className="grid h-10 w-8 shrink-0 sm:w-10 place-items-center rounded-full text-mist-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={14} />
          </button>
        </div>
        {showSocialLinks && <SocialLinks />}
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
