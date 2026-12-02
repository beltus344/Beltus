'use client';

import { techStack } from '@/data/content';

export default function Marquee({ items = techStack, label = 'Tools and platforms we build with' }) {
  const loop = [...items, ...items];

  return (
    <section className="relative border-y border-ink-900/[0.06] bg-white py-7" aria-label={label}>
      <div className="container-x mb-5 flex items-center gap-4">
        <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-mist-400">
          {label}
        </span>
        <span className="h-px flex-1 bg-ink-900/[0.07]" />
      </div>
      <div className="marquee-mask relative overflow-hidden">
        <div className="flex w-max animate-marquee items-center gap-10 pr-10 hover:[animation-play-state:paused]">
          {loop.map((item, i) => (
            <div key={`${item.name}-${i}`} className="flex shrink-0 items-center gap-3">
              <span className="h-1.5 w-1.5 rounded-full bg-gradient-to-br from-electric-500 to-violet-500" />
              <span className="font-display text-[15px] font-semibold tracking-[-0.01em] text-ink-900/75">
                {item.name}
              </span>
              <span className="text-[10px] uppercase tracking-[0.14em] text-mist-300">{item.group}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
