'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import Icon from '@/components/ui/Icon';
import ServiceVisual from '@/components/animations/ServiceVisual';
import { cn } from '@/lib/utils';

const accentMap = {
  blue: 'from-electric-500/15 to-electric-500/0 text-electric-600 ring-electric-500/20',
  cyan: 'from-cyan-400/15 to-cyan-400/0 text-cyan-600 ring-cyan-400/25',
  violet: 'from-violet-500/15 to-violet-500/0 text-violet-600 ring-violet-500/20',
  orange: 'from-amber-400/15 to-amber-400/0 text-amber-600 ring-amber-400/25',
  teal: 'from-teal-400/15 to-teal-400/0 text-teal-600 ring-teal-400/25',
};

export default function ServiceCard({ service, index = 0, theme = 'light' }) {
  const dark = theme === 'dark';
  const accent = accentMap[service.accent] || accentMap.blue;

  return (
    <Link
      href={`/services/${service.slug}`}
      className={cn(
        'group relative flex h-full flex-col overflow-hidden rounded-3xl p-6 transition-all duration-500 ease-premium sm:p-7',
        dark
          ? 'border border-white/[0.08] bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
          : 'border border-ink-900/[0.07] bg-white hover:-translate-y-1.5 hover:border-ink-900/[0.12] hover:shadow-lift'
      )}
    >
      {/* hover gradient wash */}
      <span
        className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-gradient-to-br from-electric-500/20 to-violet-500/10 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
        aria-hidden="true"
      />

      <div className="relative flex items-start justify-between gap-4">
        <span
          className={cn(
            'inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br ring-1 ring-inset transition-transform duration-500 ease-premium group-hover:-translate-y-1 group-hover:rotate-6',
            accent
          )}
        >
          <Icon name={service.icon} size={19} />
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist-300">
          0{index + 1}
        </span>
      </div>

      <h3
        className={cn(
          'relative mt-5 font-display text-[19px] font-semibold leading-snug tracking-[-0.02em]',
          dark ? 'text-white' : 'text-ink-900'
        )}
      >
        {service.title}
      </h3>
      <p className={cn('relative mt-2.5 text-[13.5px] leading-relaxed', dark ? 'text-mist-400' : 'text-mist-500')}>
        {service.summary}
      </p>

      <div className="relative mt-5 flex-1">
        <ServiceVisual kind={service.key} theme={theme} />
      </div>

      <div
        className={cn(
          'relative mt-5 flex items-center justify-between border-t pt-4 text-[12.5px] font-semibold',
          dark ? 'border-white/[0.07] text-white' : 'border-ink-900/[0.06] text-ink-900'
        )}
      >
        <span>{service.shortTitle}</span>
        <span className="inline-flex items-center gap-1 text-electric-500 transition-transform duration-300 group-hover:translate-x-0.5">
          Explore
          <ArrowUpRight size={14} strokeWidth={2.3} />
        </span>
      </div>
    </Link>
  );
}
