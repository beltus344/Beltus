'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDown, MousePointerClick, PhoneCall, Send, UserCheck } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';

const stages = [
  {
    id: 'traffic',
    label: 'Traffic',
    icon: MousePointerClick,
    headline: 'Bring the right people to the page',
    body: 'Search, social, paid and referral traffic pointed at a page that matches the intent behind the click — not a generic homepage.',
    tactics: ['Search-optimised landing pages', 'Targeted paid campaigns', 'Geofenced audiences', 'Content that answers the query'],
  },
  {
    id: 'capture',
    label: 'Capture',
    icon: Send,
    headline: 'Make the next step obvious',
    body: 'One offer, one action. Short first forms, visible phone and WhatsApp options, and inline validation that explains rather than scolds.',
    tactics: ['Single-goal landing pages', 'Progressive profiling', 'Chat & call options', 'Lead magnets'],
  },
  {
    id: 'qualify',
    label: 'Qualify',
    icon: UserCheck,
    headline: 'Separate interest from intent',
    body: 'Scoring questions, service selection and routing rules mean your team calls the people most likely to convert first.',
    tactics: ['Qualification fields', 'Lead scoring', 'Territory / service routing', 'CRM sync'],
  },
  {
    id: 'convert',
    label: 'Convert',
    icon: PhoneCall,
    headline: 'Respond while interest is warm',
    body: 'Instant acknowledgement, a clear owner and a follow-up sequence for anyone not ready on day one.',
    tactics: ['Instant auto-reply', 'Owned follow-up SLA', 'Nurture sequences', 'Proposal templates'],
  },
];

export default function FunnelDemo() {
  const [active, setActive] = useState('traffic');
  const reduce = useReducedMotion();
  const current = stages.find((s) => s.id === active) || stages[0];

  return (
    <section className="section relative overflow-hidden bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 grid-lines opacity-[0.12]" />
        <div className="absolute inset-0 bg-[radial-gradient(75%_60%_at_80%_10%,rgba(232,131,78,0.16),transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_10%_90%,rgba(242,167,121,0.2),transparent_65%)]" />
      </div>

      <div className="container-x relative">
        <SectionHeading
          eyebrow="Acquisition funnel"
          title="Four stages, each with a job to do"
          description="Most lead problems sit at one specific stage. Diagnose which — then fix only that."
          theme="dark"
          align="center"
        />

        <div className="mt-12 grid gap-6 lg:grid-cols-[0.95fr_1.05fr] lg:gap-10">
          {/* funnel */}
          <div className="space-y-2">
            {stages.map((stage, i) => {
              const isActive = stage.id === active;
              return (
                <div key={stage.id}>
                  <button
                    type="button"
                    onClick={() => setActive(stage.id)}
                    aria-pressed={isActive}
                    className={`group relative w-full overflow-hidden rounded-2xl border text-left transition-all duration-400 ${
                      isActive ? 'border-white/25 bg-white/[0.07]' : 'border-white/[0.08] bg-white/[0.025] hover:bg-white/[0.05]'
                    }`}
                    style={{ marginLeft: `${i * 3}%`, width: `${100 - i * 3}%` }}
                  >
                    <div className="flex items-center gap-3 px-4 py-4">
                      <span
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                          isActive ? 'bg-gradient-to-br from-electric-500 to-violet-500 text-white' : 'bg-white/[0.06] text-cyan-300'
                        }`}
                      >
                        <stage.icon size={16} strokeWidth={1.9} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-semibold text-white">{stage.label}</span>
                        <span className="mt-0.5 block truncate text-[11.5px] text-mist-400">{stage.headline}</span>
                      </span>
                      <span className="text-[10px] font-semibold tracking-[0.14em] text-mist-500">
                        0{i + 1}
                      </span>
                    </div>
                    <motion.span
                      aria-hidden="true"
                      animate={reduce ? {} : { x: ['-40%', '140%'] }}
                      transition={{ duration: 4, repeat: Infinity, delay: i * 0.5, ease: 'easeInOut' }}
                      className="pointer-events-none absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/[0.06] to-transparent"
                    />
                  </button>
                  {i < stages.length - 1 ? (
                    <div className="flex justify-center py-0.5 text-mist-600" aria-hidden="true">
                      <ArrowDown size={12} />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* detail panel */}
          <div className="relative">
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="h-full rounded-3xl border border-white/[0.09] bg-[#070B16]/80 p-6 backdrop-blur sm:p-7"
            >
              <div className="flex items-center justify-between">
                <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-300">
                  Stage detail
                </span>
                <span className="text-[10.5px] text-mist-500">{current.label}</span>
              </div>
              <h3 className="mt-4 font-display text-[19px] font-semibold leading-snug text-white">
                {current.headline}
              </h3>
              <p className="mt-2.5 text-[13px] leading-relaxed text-mist-400">{current.body}</p>

              <StaggerGroup className="mt-5 grid gap-2 sm:grid-cols-2" stagger={0.06}>
                {current.tactics.map((t) => (
                  <StaggerItem key={t}>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-[11.5px] text-mist-200">
                      {t}
                    </div>
                  </StaggerItem>
                ))}
              </StaggerGroup>

              <div className="mt-6 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-5">
                {[
                  { k: 'Measure', v: 'Source & cost' },
                  { k: 'Route', v: 'Owner & SLA' },
                  { k: 'Improve', v: 'Test backlog' },
                ].map((m) => (
                  <div key={m.k}>
                    <p className="text-[9px] uppercase tracking-[0.14em] text-mist-500">{m.k}</p>
                    <p className="mt-0.5 text-[11.5px] font-medium text-cyan-300">{m.v}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
