'use client';

import { motion, useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Search, TrendingUp } from 'lucide-react';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';

const rows = [
  { term: 'web development company kolkata', phase: 'On-page', intent: 'Commercial' },
  { term: 'custom school management software', phase: 'Content', intent: 'Evaluation' },
  { term: 'local seo services near me', phase: 'Local', intent: 'Transactional' },
  { term: 'saas development india', phase: 'Authority', intent: 'Commercial' },
];

const phases = [
  { label: 'Audit', pct: 100 },
  { label: 'Technical', pct: 92 },
  { label: 'On-page', pct: 78 },
  { label: 'Content', pct: 64 },
  { label: 'Authority', pct: 46 },
];

export default function SeoShowcase() {
  const reduce = useReducedMotion();

  return (
    <section className="section relative overflow-hidden bg-white">
      <div
        className="pointer-events-none absolute inset-0 grid-lines-light opacity-70 [mask-image:radial-gradient(ellipse_at_80%_20%,#000_10%,transparent_65%)]"
        aria-hidden="true"
      />
      <div className="container-x relative">
        <div className="grid items-center gap-12 lg:grid-cols-[0.92fr_1.08fr] lg:gap-16">
          <div>
            <Reveal>
              <span className="eyebrow eyebrow-light">
                <Search size={12} strokeWidth={2.2} className="text-electric-600" /> SEO & search visibility
              </span>
            </Reveal>
            <Reveal delay={0.06}>
              <h2 className="h2 mt-5 text-ink-900">
                Search visibility built as a <span className="text-gradient-blue">system</span>, not a sprint.
              </h2>
            </Reveal>
            <Reveal delay={0.12}>
              <p className="lead mt-4">
                Keyword research decides what to write. Technical SEO decides whether it can rank. Content
                and authority decide whether it does. We work all three in sequence, with a prioritised
                roadmap instead of an endless checklist.
              </p>
            </Reveal>

            <StaggerGroup className="mt-7 space-y-2.5">
              {[
                'Technical audit and crawl hygiene before content spend',
                'Keyword clusters mapped to real search intent',
                'On-page structure, schema and internal linking',
                'Search Console and GA4 reporting in plain language',
              ].map((item) => (
                <StaggerItem key={item}>
                  <div className="flex items-start gap-2.5 rounded-xl border border-ink-900/[0.06] bg-mist-50/60 px-3.5 py-2.5">
                    <ArrowUpRight size={14} className="mt-0.5 shrink-0 text-electric-600" />
                    <p className="text-[12.5px] leading-relaxed text-ink-900/80">{item}</p>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>

            <Reveal delay={0.2}>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/services/seo" className="btn-primary group text-[13px]">
                  <span className="relative z-10 inline-flex items-center gap-2">
                    SEO services
                    <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
                <Link href="/contact" className="btn-ghost-light text-[13px]">
                  Request an audit
                </Link>
              </div>
            </Reveal>
          </div>

          {/* dashboard mock */}
          <Reveal direction="left" delay={0.1}>
            <div className="relative">
              <div
                className="absolute -inset-3 -z-10 rounded-[32px] bg-gradient-to-br from-cyan-400/10 via-electric-500/10 to-violet-500/10 blur-lg"
                aria-hidden="true"
              />
              <div className="overflow-hidden rounded-[26px] border border-ink-900/[0.08] bg-white shadow-[0_50px_100px_-60px_rgba(6,12,28,0.55)]">
                <div className="flex items-center justify-between border-b border-ink-900/[0.06] px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-electric-50 text-electric-600">
                      <Search size={12} />
                    </span>
                    <p className="text-[12.5px] font-semibold text-ink-900">Search performance</p>
                  </div>
                  <span className="rounded-full bg-mist-100 px-2 py-0.5 text-[10px] font-medium text-mist-500">
                    illustrative
                  </span>
                </div>

                <div className="grid gap-3 p-5 sm:grid-cols-2">
                  {[
                    { label: 'Indexable pages', value: 'Clean crawl', tone: 'text-electric-600' },
                    { label: 'Core Web Vitals', value: 'In budget', tone: 'text-emerald-600' },
                  ].map((m) => (
                    <div key={m.label} className="rounded-xl border border-ink-900/[0.06] bg-mist-50/70 px-3.5 py-3">
                      <p className="text-[10px] uppercase tracking-[0.14em] text-mist-400">{m.label}</p>
                      <p className={`mt-1 text-[13.5px] font-semibold ${m.tone}`}>{m.value}</p>
                    </div>
                  ))}
                </div>

                <div className="px-5">
                  <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-mist-400">
                    Programme progress
                  </p>
                  <div className="space-y-2">
                    {phases.map((p, i) => (
                      <div key={p.label} className="flex items-center gap-3">
                        <span className="w-[62px] shrink-0 text-[11px] text-mist-500">{p.label}</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-mist-100">
                          <motion.div
                            initial={{ width: 0 }}
                            whileInView={{ width: `${p.pct}%` }}
                            viewport={{ once: true }}
                            transition={{ duration: 1.1, delay: 0.15 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                            className="h-full rounded-full bg-gradient-to-r from-electric-500 to-violet-500"
                          />
                        </div>
                        <span className="w-8 shrink-0 text-right text-[10.5px] font-medium text-mist-400">
                          {p.pct}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-5 border-t border-ink-900/[0.06] px-5 py-4">
                  <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-mist-400">
                    Keyword clusters
                  </p>
                  <ul className="space-y-1.5">
                    {rows.map((r, i) => (
                      <motion.li
                        key={r.term}
                        initial={{ opacity: 0, y: 6 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.1 + i * 0.08, duration: 0.4 }}
                        className="flex items-center justify-between gap-3 rounded-lg bg-mist-50/80 px-3 py-2"
                      >
                        <span className="truncate text-[11.5px] text-ink-900/75">{r.term}</span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span className="rounded bg-white px-1.5 py-0.5 text-[9.5px] font-medium text-mist-500 ring-1 ring-inset ring-ink-900/[0.05]">
                            {r.phase}
                          </span>
                          <span className="rounded bg-electric-500/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-electric-700">
                            {r.intent}
                          </span>
                        </span>
                      </motion.li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-between bg-ink-950 px-5 py-3 text-white">
                  <span className="flex items-center gap-1.5 text-[11px] text-mist-300">
                    <TrendingUp size={12} className="text-cyan-300" /> Priority roadmap, reviewed monthly
                  </span>
                  <ArrowRight size={13} className="text-cyan-300" />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
