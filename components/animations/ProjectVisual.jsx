'use client';

import { motion, useReducedMotion } from 'framer-motion';

const accents = {
  blue: { from: '#E8834E', to: '#F2A779' },
  teal: { from: '#14B8A6', to: '#E8834E' },
  violet: { from: '#E8834E', to: '#F9C5A6' },
  orange: { from: '#F59E0B', to: '#FB7185' },
  cyan: { from: '#E8834E', to: '#E8834E' },
};

/**
 * Abstract UI mockups standing in for project screenshots.
 * All are clearly framed as blueprints, not delivered work.
 */
export default function ProjectVisual({ kind = 'dashboard', accent = 'blue', className = '' }) {
  const reduce = useReducedMotion();
  const a = accents[accent] || accents.blue;

  const Shell = ({ children }) => (
    <div className={`relative h-[190px] overflow-hidden bg-[#070B16] ${className}`}>
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
          backgroundSize: '34px 34px',
          maskImage: 'radial-gradient(ellipse at 50% 0%, #000 25%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 0%, #000 25%, transparent 80%)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute -right-16 -top-16 h-48 w-48 rounded-full opacity-40 blur-3xl"
        style={{ background: `radial-gradient(circle, ${a.from}, transparent 70%)` }}
        aria-hidden="true"
      />
      <div className="relative h-full p-4">{children}</div>
    </div>
  );

  const panel = 'rounded-lg border border-white/[0.08] bg-white/[0.04]';

  if (kind === 'calendar' || kind === 'map') {
    return (
      <Shell>
        <div className="grid h-full grid-cols-[1.15fr_0.85fr] gap-2.5">
          <div className={`${panel} p-2.5`}>
            <div className="mb-2 flex items-center justify-between">
              <div className="h-1.5 w-14 rounded-full bg-white/25" />
              <div className="h-1.5 w-6 rounded-full" style={{ background: a.to }} />
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 21 }).map((_, i) => (
                <motion.div
                  key={i}
                  animate={reduce ? {} : { opacity: [0.25, 0.75, 0.25] }}
                  transition={{ duration: 3, delay: i * 0.06, repeat: Infinity }}
                  className="h-3.5 rounded-[3px]"
                  style={{
                    background:
                      [3, 9, 10, 16].includes(i) ? `linear-gradient(135deg, ${a.from}, ${a.to})` : 'rgba(255,255,255,0.07)',
                  }}
                />
              ))}
            </div>
          </div>
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className={`${panel} p-2`}>
                <div className="h-1 w-10 rounded-full bg-white/20" />
                <div className="mt-1.5 h-1 w-full rounded-full bg-white/[0.08]" />
                <div className="mt-1 h-1 w-2/3 rounded-full bg-white/[0.08]" />
              </div>
            ))}
          </div>
        </div>
      </Shell>
    );
  }

  if (kind === 'search' || kind === 'listings') {
    return (
      <Shell>
        <div className="h-full space-y-2">
          <div className={`${panel} flex items-center gap-2 px-2.5 py-2`}>
            <span className="h-2 w-2 rounded-full" style={{ background: a.to }} />
            <div className="h-1.5 flex-1 rounded-full bg-white/[0.12]" />
            <div className="h-3 w-8 rounded" style={{ background: `${a.from}55` }} />
          </div>
          {[0, 1, 2, 3].map((i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.12, duration: 0.4 }}
              className={`${panel} flex items-center gap-2 px-2.5 py-2`}
            >
              <div className="h-4 w-4 rounded" style={{ background: `linear-gradient(135deg, ${a.from}55, ${a.to}44)` }} />
              <div className="flex-1 space-y-1">
                <div className="h-1.5 w-3/4 rounded-full bg-white/[0.14]" />
                <div className="h-1 w-1/2 rounded-full bg-white/[0.07]" />
              </div>
              <div className="h-1.5 w-6 rounded-full" style={{ background: i === 0 ? a.to : 'rgba(255,255,255,0.12)' }} />
            </motion.div>
          ))}
        </div>
      </Shell>
    );
  }

  if (kind === 'store' || kind === 'invoice') {
    return (
      <Shell>
        <div className="grid h-full grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              animate={reduce ? {} : { y: [0, -3, 0] }}
              transition={{ duration: 4 + i, repeat: Infinity, ease: 'easeInOut' }}
              className={`${panel} p-2`}
            >
              <div
                className="h-10 rounded"
                style={{ background: `linear-gradient(135deg, ${a.from}44, ${a.to}22)` }}
              />
              <div className="mt-1.5 h-1 w-full rounded-full bg-white/[0.12]" />
              <div className="mt-1 h-1 w-2/3 rounded-full bg-white/[0.08]" />
            </motion.div>
          ))}
        </div>
        <div className={`${panel} mt-2.5 flex items-center justify-between px-2.5 py-2`}>
          <div className="h-1.5 w-16 rounded-full bg-white/[0.14]" />
          <div className="h-3 w-10 rounded-full" style={{ background: `linear-gradient(90deg, ${a.from}, ${a.to})` }} />
        </div>
      </Shell>
    );
  }

  if (kind === 'records') {
    return (
      <Shell>
        <div className="grid h-full grid-cols-[0.7fr_1.3fr] gap-2.5">
          <div className={`${panel} p-2`}>
            {[0, 1, 2, 3].map((i) => (
              <motion.div
                key={i}
                animate={reduce ? {} : { opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 3, delay: i * 0.35, repeat: Infinity }}
                className="mb-1.5 flex items-center gap-1.5"
              >
                <span className="h-3.5 w-3.5 rounded-full" style={{ background: `${a.to}44` }} />
                <span className="h-1 flex-1 rounded-full bg-white/[0.1]" />
              </motion.div>
            ))}
          </div>
          <div className={`${panel} p-2.5`}>
            <div className="mb-2 h-1.5 w-20 rounded-full bg-white/20" />
            <div className="space-y-1.5">
              {[0.9, 0.7, 1, 0.55].map((w, i) => (
                <div key={i} className="h-1 rounded-full bg-white/[0.08]" style={{ width: `${w * 100}%` }} />
              ))}
            </div>
            <div className="mt-2.5 flex gap-1.5">
              {[0, 1, 2].map((i) => (
                <motion.div
                  key={i}
                  animate={reduce ? {} : { opacity: [0.3, 0.9, 0.3] }}
                  transition={{ duration: 2.6, delay: i * 0.4, repeat: Infinity }}
                  className="h-6 flex-1 rounded"
                  style={{ background: `linear-gradient(180deg, ${a.from}44, transparent)` }}
                />
              ))}
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  // dashboard default
  return (
    <Shell>
      <div className="flex h-full gap-2.5">
        <div className={`${panel} hidden w-8 shrink-0 flex-col items-center gap-2 py-2 sm:flex`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="h-2.5 w-2.5 rounded"
              style={{ background: i === 0 ? a.to : 'rgba(255,255,255,0.12)' }}
            />
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1, duration: 0.4 }}
                className={`${panel} p-2`}
              >
                <div className="h-1 w-8 rounded-full bg-white/[0.14]" />
                <div className="mt-1.5 h-2 w-12 rounded-full" style={{ background: `${a.to}66` }} />
              </motion.div>
            ))}
          </div>
          <div className={`${panel} flex flex-1 items-end gap-1 p-2.5`}>
            {[38, 58, 44, 72, 52, 84, 62, 92].map((h, i) => (
              <motion.span
                key={i}
                initial={{ height: 4 }}
                animate={{ height: `${h * 0.55}%` }}
                transition={{ delay: 0.2 + i * 0.05, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                className="flex-1 rounded-sm"
                style={{ background: `linear-gradient(180deg, ${a.to}, ${a.from}33)` }}
              />
            ))}
          </div>
        </div>
      </div>
    </Shell>
  );
}
