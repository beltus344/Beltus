'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Activity, Code2, Search, TrendingUp } from 'lucide-react';

const floating = [
  { label: 'Lighthouse', value: 'Performance', icon: Activity, pos: '-left-8 top-[30%]', delay: 0.9 },
  { label: 'Rankings', value: 'Search visibility', icon: Search, pos: '-right-8 top-[13%]', delay: 1.1 },
  { label: 'Build', value: 'Next.js + React', icon: Code2, pos: '-left-8 -bottom-3', delay: 1.3 },
  { label: 'Pipeline', value: 'Qualified leads', icon: TrendingUp, pos: '-right-8 bottom-[2%]', delay: 1.5 },
];

/**
 * Layered "product surface" composition used behind the hero copy:
 * a glass dashboard, orbiting rings, floating metric chips.
 */
export default function HeroVisual() {
  const reduce = useReducedMotion();

  return (
    <div className="relative mx-auto w-full max-w-[560px]">
      {/* orbit rings */}
      <div className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center" aria-hidden="true">
        {[1, 1.28, 1.58].map((scale, i) => (
          <motion.div
            key={scale}
            className="absolute rounded-full border border-white/[0.07]"
            style={{ width: `${scale * 78}%`, height: `${scale * 78}%` }}
            animate={reduce ? {} : { rotate: i % 2 === 0 ? 360 : -360 }}
            transition={{ duration: 60 + i * 22, repeat: Infinity, ease: 'linear' }}
          >
            <span
              className="absolute h-1.5 w-1.5 rounded-full bg-cyan-300/80"
              style={{ left: '50%', top: '-3px', boxShadow: '0 0 14px 3px rgba(125,233,248,0.6)' }}
            />
          </motion.div>
        ))}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 28, rotateX: 8 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{ duration: 1.1, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="perspective-1000"
      >
        <motion.div
          animate={reduce ? {} : { y: [0, -12, 0] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="relative overflow-hidden rounded-[26px] border border-white/[0.1] bg-[#080C18]/90 p-2 shadow-[0_50px_120px_-45px_rgba(232,131,78,0.55)] backdrop-blur-xl sm:p-3"
        >
          <div className="pointer-events-none absolute inset-0 rounded-[26px] bg-gradient-to-br from-electric-500/12 via-transparent to-violet-500/12" aria-hidden="true" />

          {/* window chrome */}
          <div className="relative flex items-center gap-2 px-2 pb-3 pt-1">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <div className="flex h-6 min-w-0 flex-1 items-center rounded-md bg-white/[0.05] px-2.5 text-[10px] text-mist-400 sm:ml-3">
              beltuz.com/dashboard
            </div>
            <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-300">
              live
            </span>
          </div>

          <div className="relative rounded-[18px] border border-white/[0.06] bg-[#060A14] p-3 sm:p-4">
            {/* top row */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist-500">
                  Growth overview
                </p>
                <p className="mt-1 font-display text-lg font-semibold text-white sm:text-[22px]">Digital performance</p>
              </div>
              <div className="flex gap-1.5">
                {['7d', '30d', '90d'].map((r, i) => (
                  <span
                    key={r}
                    className={`rounded-md px-2 py-1 text-[9.5px] font-medium ${
                      i === 1 ? 'bg-electric-500/20 text-electric-200' : 'bg-white/[0.04] text-mist-500'
                    }`}
                  >
                    {r}
                  </span>
                ))}
              </div>
            </div>

            {/* chart */}
            <div className="mt-4 rounded-xl border border-white/[0.05] bg-white/[0.015] p-3">
              <svg viewBox="0 0 320 92" className="h-[92px] w-full" role="img" aria-label="Illustrative traffic trend chart">
                <defs>
                  <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop stopColor="#E8834E" stopOpacity="0.42" />
                    <stop offset="1" stopColor="#E8834E" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="lineGrad" x1="0" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#E8834E" />
                    <stop offset="0.5" stopColor="#E8834E" />
                    <stop offset="1" stopColor="#F2A779" />
                  </linearGradient>
                </defs>
                {[0, 22, 44, 66, 88].map((y) => (
                  <line key={y} x1="0" y1={y} x2="320" y2={y} stroke="#ffffff" strokeOpacity="0.05" />
                ))}
                <motion.path
                  d="M0 74C22 68 34 54 54 56C74 58 84 40 104 42C124 44 134 30 156 33C178 36 188 20 210 22C232 24 244 16 266 12C288 8 302 16 320 8L320 92L0 92Z"
                  fill="url(#areaFill)"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 1.2, delay: 1.1 }}
                />
                <motion.path
                  d="M0 74C22 68 34 54 54 56C74 58 84 40 104 42C124 44 134 30 156 33C178 36 188 20 210 22C232 24 244 16 266 12C288 8 302 16 320 8"
                  fill="none"
                  stroke="url(#lineGrad)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 2, delay: 0.8, ease: 'easeInOut' }}
                />
                <motion.circle
                  cx="320"
                  cy="8"
                  r="3.4"
                  fill="#FFD3B8"
                  initial={{ opacity: 0, scale: 0 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 2.6, duration: 0.4 }}
                />
              </svg>
              <div className="mt-2 flex items-center justify-between text-[9.5px] text-mist-500">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
            </div>

            {/* metric cards */}
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                { k: 'Sessions', v: 'Growth', tone: 'text-cyan-300' },
                { k: 'Leads', v: 'Qualified', tone: 'text-electric-300' },
                { k: 'Speed', v: 'Optimised', tone: 'text-violet-300' },
              ].map((m, i) => (
                <motion.div
                  key={m.k}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 1.2 + i * 0.12, duration: 0.5 }}
                  className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-2 py-2 sm:px-2.5"
                >
                  <p className="text-[9px] text-mist-500">{m.k}</p>
                  <p className={`mt-0.5 text-[11px] font-semibold ${m.tone}`}>{m.v}</p>
                </motion.div>
              ))}
            </div>

            {/* bars */}
            <div className="mt-3 flex items-end gap-1.5">
              {[34, 48, 38, 62, 54, 74, 58, 82, 70, 92, 78, 96].map((h, i) => (
                <motion.span
                  key={i}
                  initial={{ height: 4, opacity: 0.2 }}
                  animate={{ height: `${h * 0.42}px`, opacity: 1 }}
                  transition={{ delay: 1.3 + i * 0.045, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  className="flex-1 rounded-sm bg-gradient-to-t from-electric-600/40 to-violet-400/70"
                />
              ))}
            </div>
          </div>
        </motion.div>
      </motion.div>

      {/* floating chips */}
      {floating.map((chip) => (
        <motion.div
          key={chip.label}
          initial={{ opacity: 0, scale: 0.9, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ delay: chip.delay, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className={`absolute hidden items-center gap-2.5 rounded-2xl border border-white/15 bg-[#0A1020]/95 px-3 py-2.5 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)] backdrop-blur-md xl:flex ${chip.pos}`}
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-electric-500/25 to-violet-500/25 text-cyan-300">
            <chip.icon size={15} strokeWidth={1.9} />
          </span>
          <span>
            <span className="block text-[9px] uppercase tracking-[0.14em] text-mist-500">{chip.label}</span>
            <span className="block text-[11.5px] font-semibold text-white">{chip.value}</span>
          </span>
        </motion.div>
      ))}
    </div>
  );
}
