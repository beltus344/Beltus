'use client';

import { motion, useReducedMotion } from 'framer-motion';

/**
 * Small, relevant animated vignettes — one per service category.
 * Rendered inside service cards and page heroes. All SVG/CSS, no WebGL.
 */
export default function ServiceVisual({ kind = 'web', theme = 'light', className = '' }) {
  const reduce = useReducedMotion();
  const dark = theme === 'dark';
  const stroke = dark ? 'rgba(255,255,255,0.22)' : 'rgba(6,12,28,0.14)';
  const anim = (i) => (reduce ? {} : { y: [0, -5, 0] });

  const Frame = ({ children }) => (
    <div
      className={`relative overflow-hidden rounded-2xl border ${
        dark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-ink-900/[0.06] bg-mist-50'
      } ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(to right, ${stroke} 1px, transparent 1px), linear-gradient(to bottom, ${stroke} 1px, transparent 1px)`,
          backgroundSize: '22px 22px',
          maskImage: 'radial-gradient(ellipse at 50% 20%, #000 30%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 50% 20%, #000 30%, transparent 78%)',
        }}
        aria-hidden="true"
      />
      <div className="relative p-4">{children}</div>
    </div>
  );

  if (kind === 'web') {
    return (
      <Frame>
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-ink-900/20" />
            <span className="h-1.5 w-1.5 rounded-full bg-ink-900/20" />
            <span className="h-1.5 w-1.5 rounded-full bg-ink-900/20" />
          </div>
          {/* wireframe turning into finished UI */}
          <div className="relative h-[104px] overflow-hidden rounded-lg border border-ink-900/[0.07] bg-white">
            <motion.div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-electric-500/10 to-violet-500/5"
              initial={{ width: '100%' }}
              animate={reduce ? { width: '0%' } : { width: ['100%', '0%'] }}
              transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 1.6, ease: 'easeInOut' }}
            />
            <div className="relative grid h-full grid-cols-[1fr_0.9fr] gap-2 p-2.5">
              <div className="space-y-1.5">
                <div className="h-2 w-3/4 rounded-sm bg-gradient-to-r from-electric-500/70 to-violet-500/60" />
                <div className="h-1.5 w-full rounded-sm bg-ink-900/10" />
                <div className="h-1.5 w-5/6 rounded-sm bg-ink-900/10" />
                <div className="mt-2 h-4 w-14 rounded-full bg-gradient-to-r from-electric-600 to-violet-500" />
              </div>
              <div className="rounded-md bg-gradient-to-br from-mist-100 to-mist-200/70" />
            </div>
          </div>
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                animate={reduce ? {} : { opacity: [0.35, 1, 0.35] }}
                transition={{ duration: 2.2, delay: i * 0.35, repeat: Infinity }}
                className="h-1.5 flex-1 rounded-sm bg-electric-500/40"
              />
            ))}
          </div>
        </div>
      </Frame>
    );
  }

  if (kind === 'seo') {
    const nodes = [
      { x: 26, y: 30, r: 12 },
      { x: 74, y: 20, r: 9 },
      { x: 96, y: 54, r: 7 },
      { x: 60, y: 68, r: 10 },
      { x: 20, y: 78, r: 6 },
    ];
    return (
      <Frame>
        <svg viewBox="0 0 150 110" className="h-[112px] w-full" role="img" aria-label="Illustrative keyword network">
          {nodes.map((n, i) =>
            nodes.slice(i + 1).map((m, j) => (
              <line
                key={`${i}-${j}`}
                x1={n.x}
                y1={n.y}
                x2={m.x}
                y2={m.y}
                stroke="#E8834E"
                strokeOpacity="0.18"
                strokeWidth="0.7"
              />
            ))
          )}
          {nodes.map((n, i) => (
            <g key={i}>
              <motion.circle
                cx={n.x}
                cy={n.y}
                r={n.r}
                fill="#E8834E"
                fillOpacity="0.1"
                animate={reduce ? {} : { r: [n.r, n.r * 1.25, n.r] }}
                transition={{ duration: 3 + i * 0.4, repeat: Infinity, ease: 'easeInOut' }}
              />
              <circle cx={n.x} cy={n.y} r={2.4} fill={i === 0 ? '#E8834E' : '#E8834E'} />
            </g>
          ))}
          <motion.path
            d="M14 96 L48 82 L78 86 L104 64 L136 40"
            fill="none"
            stroke="#E8834E"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeDasharray="200"
            initial={{ strokeDashoffset: 200 }}
            animate={reduce ? { strokeDashoffset: 0 } : { strokeDashoffset: [200, 0, 0, 200] }}
            transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
          />
        </svg>
      </Frame>
    );
  }

  if (kind === 'marketing') {
    return (
      <Frame>
        <div className="space-y-2">
          <div className="flex items-end justify-between gap-1.5">
            {[30, 52, 42, 66, 48, 78, 62].map((h, i) => (
              <motion.div
                key={i}
                initial={{ height: 6 }}
                animate={reduce ? { height: h * 0.75 } : { height: [h * 0.4, h * 0.9, h * 0.55] }}
                transition={{ duration: 3.4, delay: i * 0.16, repeat: Infinity, ease: 'easeInOut' }}
                className="flex-1 rounded-t-sm bg-gradient-to-t from-violet-500/30 to-electric-400/80"
              />
            ))}
          </div>
          <div className="flex items-center justify-between rounded-lg border border-ink-900/[0.06] bg-white px-2.5 py-2">
            <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-mist-400">
              Campaign
            </span>
            <div className="flex items-center gap-1.5">
              {['Search', 'Social', 'Email'].map((c, i) => (
                <motion.span
                  key={c}
                  animate={reduce ? {} : { opacity: [0.45, 1, 0.45] }}
                  transition={{ duration: 2.6, delay: i * 0.5, repeat: Infinity }}
                  className="rounded-full bg-electric-500/10 px-1.5 py-0.5 text-[8.5px] font-medium text-electric-700"
                >
                  {c}
                </motion.span>
              ))}
            </div>
          </div>
        </div>
      </Frame>
    );
  }

  if (kind === 'leads') {
    return (
      <Frame>
        <svg viewBox="0 0 150 110" className="h-[112px] w-full" role="img" aria-label="Illustrative lead funnel">
          <defs>
            <linearGradient id="funnelGrad" x1="0" y1="0" x2="150" y2="110" gradientUnits="userSpaceOnUse">
              <stop stopColor="#E8834E" />
              <stop offset="1" stopColor="#E8834E" />
            </linearGradient>
          </defs>
          {[
            { y: 12, w: 130, o: 0.85 },
            { y: 36, w: 100, o: 0.65 },
            { y: 60, w: 70, o: 0.5 },
            { y: 84, w: 40, o: 0.9 },
          ].map((b, i) => (
            <motion.rect
              key={i}
              x={75 - b.w / 2}
              y={b.y}
              width={b.w}
              height="16"
              rx="7"
              fill="url(#funnelGrad)"
              fillOpacity={b.o}
              animate={reduce ? {} : { opacity: [b.o * 0.55, b.o, b.o * 0.55] }}
              transition={{ duration: 2.8, delay: i * 0.4, repeat: Infinity }}
            />
          ))}
          {[20, 44, 68, 92].map((x, i) => (
            <motion.circle
              key={x}
              cx={x}
              cy={i % 2 === 0 ? 104 : 104}
              r="2"
              fill="#E8834E"
              animate={reduce ? {} : { y: [0, -76], opacity: [0, 1, 0] }}
              transition={{ duration: 3.2, delay: i * 0.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          ))}
        </svg>
      </Frame>
    );
  }

  // saas
  return (
    <Frame>
      <div className="relative h-[112px]">
        <motion.div
          animate={reduce ? {} : { y: [0, -4, 0] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute left-0 top-0 w-[64%] rounded-lg border border-ink-900/[0.07] bg-white p-2 shadow-sm"
        >
          <div className="mb-1.5 flex gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-electric-500/60" />
            <span className="h-1.5 flex-1 rounded-full bg-ink-900/[0.08]" />
          </div>
          <div className="space-y-1">
            {[1, 0.7, 0.85].map((w, i) => (
              <div key={i} className="h-1 rounded-sm bg-ink-900/[0.07]" style={{ width: `${w * 100}%` }} />
            ))}
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-4 rounded bg-gradient-to-br from-electric-500/15 to-violet-500/10" />
            ))}
          </div>
        </motion.div>
        <motion.div
          animate={reduce ? {} : { y: [0, 5, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
          className="absolute bottom-0 right-0 w-[58%] rounded-lg border border-ink-900/[0.07] bg-white p-2 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="h-1.5 w-8 rounded-full bg-violet-500/50" />
            <div className="h-1.5 w-3 rounded-full bg-ink-900/10" />
          </div>
          <div className="mt-1.5 flex items-end gap-1">
            {[8, 14, 10, 20, 16].map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm bg-gradient-to-t from-electric-500/40 to-cyan-400/60"
                style={{ height: h }}
              />
            ))}
          </div>
        </motion.div>
      </div>
    </Frame>
  );
}
