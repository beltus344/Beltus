'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Mail, Megaphone, MousePointerClick, Share2, Target, Video } from 'lucide-react';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';

const channels = [
  { icon: Share2, label: 'Social Media', note: 'Platform-native content plus paid amplification' },
  { icon: MousePointerClick, label: 'PPC', note: 'Search and social ads with tight negatives' },
  { icon: Mail, label: 'Email', note: 'Lifecycle flows and newsletters' },
  { icon: Video, label: 'YouTube', note: 'Channel positioning and video SEO' },
  { icon: Megaphone, label: 'Content', note: 'Editorial mapped to funnel stages' },
  { icon: Target, label: 'Automation', note: 'Routing, follow-up and CRM sync' },
];

const funnel = [
  { stage: 'Reach', note: 'Search, social, video', width: 100 },
  { stage: 'Engage', note: 'Landing pages & content', width: 80 },
  { stage: 'Capture', note: 'Forms, chat, calls', width: 60 },
  { stage: 'Qualify', note: 'Scoring & routing', width: 42 },
  { stage: 'Convert', note: 'Proposal & follow-up', width: 26 },
];

export default function MarketingShowcase() {
  const reduce = useReducedMotion();

  return (
    <section className="section relative overflow-hidden bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(85%_60%_at_15%_0%,rgba(242,167,121,0.22),transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(70%_50%_at_90%_90%,rgba(232,131,78,0.2),transparent_65%)]" />
        <div className="absolute inset-0 grid-lines opacity-[0.13]" />
      </div>

      <div className="container-x relative">
        <div className="grid gap-12 lg:grid-cols-[1fr_0.95fr] lg:gap-16">
          <div>
            <Reveal>
              <span className="eyebrow eyebrow-dark">
                <Megaphone size={12} strokeWidth={2.2} className="text-cyan-300" /> Digital marketing & lead generation
              </span>
            </Reveal>
            <Reveal delay={0.06}>
              <h2 className="h2 mt-5 text-white">
                Campaigns planned around the buyer,
                <br className="hidden lg:block" /> not the channel list.
              </h2>
            </Reveal>
            <Reveal delay={0.12}>
              <p className="lead-dark mt-4 max-w-xl">
                We start from the audience and the offer, then choose the mix that reaches them — with
                creative and landing pages produced together, and follow-up automated so nothing leaks
                between click and conversation.
              </p>
            </Reveal>

            <StaggerGroup className="mt-8 grid gap-2.5 sm:grid-cols-2">
              {channels.map((c) => (
                <StaggerItem key={c.label}>
                  <div className="group flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3.5 transition-colors hover:border-white/20 hover:bg-white/[0.05]">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-cyan-300">
                      <c.icon size={15} strokeWidth={1.9} />
                    </span>
                    <span>
                      <span className="block text-[12.5px] font-semibold text-white">{c.label}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-mist-400">{c.note}</span>
                    </span>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>

            <Reveal delay={0.24}>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/services/digital-marketing" className="btn-ghost-dark group text-[13px]">
                  Marketing services
                  <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                </Link>
                <Link
                  href="/services/lead-generation"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[13px] font-semibold text-ink-950 transition-transform duration-300 hover:-translate-y-0.5"
                >
                  Lead generation
                </Link>
              </div>
            </Reveal>
          </div>

          {/* funnel visual */}
          <Reveal direction="left" delay={0.1}>
            <div className="relative overflow-hidden rounded-[26px] border border-white/[0.09] bg-[#070B16]/80 p-6 backdrop-blur sm:p-7">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mist-500">
                    Acquisition funnel
                  </p>
                  <p className="mt-1.5 font-display text-[17px] font-semibold text-white">
                    Visitor → qualified lead
                  </p>
                </div>
                <span className="rounded-full border border-white/10 px-2 py-0.5 text-[9.5px] text-mist-400">
                  illustrative
                </span>
              </div>

              <div className="mt-6 space-y-2.5">
                {funnel.map((f, i) => (
                  <div key={f.stage} className="group">
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="font-medium text-mist-200">
                        {i + 1}. {f.stage}
                      </span>
                      <span className="text-mist-500">{f.note}</span>
                    </div>
                    <div className="relative h-9 overflow-hidden rounded-lg bg-white/[0.03]">
                      <motion.div
                        initial={{ width: 0 }}
                        whileInView={{ width: `${f.width}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1, delay: 0.15 + i * 0.13, ease: [0.22, 1, 0.36, 1] }}
                        className="relative h-full rounded-lg bg-gradient-to-r from-electric-600/70 via-violet-500/60 to-cyan-400/40"
                      >
                        <motion.span
                          aria-hidden="true"
                          animate={reduce ? {} : { x: ['-30%', '130%'] }}
                          transition={{ duration: 3.4, repeat: Infinity, delay: i * 0.3, ease: 'easeInOut' }}
                          className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/25 to-transparent"
                        />
                      </motion.div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-5">
                {[
                  { k: 'Channels', v: 'One plan' },
                  { k: 'Follow-up', v: 'Automated' },
                  { k: 'Reporting', v: 'CPL & ROI' },
                ].map((m) => (
                  <div key={m.k} className="rounded-xl bg-white/[0.03] px-2.5 py-2">
                    <p className="text-[9px] uppercase tracking-[0.14em] text-mist-500">{m.k}</p>
                    <p className="mt-0.5 text-[11.5px] font-semibold text-cyan-300">{m.v}</p>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
