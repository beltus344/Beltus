'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Cpu, GitBranch, Lock, Rocket, Server, Workflow } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import LazyNetworkCanvas from '@/components/animations/LazyNetworkCanvas';
import { techStack } from '@/data/content';

const principles = [
  { icon: Server, title: 'Chosen for fit', body: 'We pick the stack that suits the problem and the team maintaining it — not whatever is trending.' },
  { icon: GitBranch, title: 'Versioned & documented', body: 'Repositories, environment notes and handover docs so your business is never locked in.' },
  { icon: Lock, title: 'Secure by default', body: 'Access control, input validation, HTTPS, dependency hygiene and least-privilege roles.' },
  { icon: Cpu, title: 'Performance budget', body: 'Page weight, load time and interaction latency treated as features with limits.' },
  { icon: Workflow, title: 'Integrated from day one', body: 'Analytics, Search Console, CRM and form routing wired before launch, not after.' },
  { icon: Rocket, title: 'Built to extend', body: 'Component systems and clean data models so the next phase is an addition, not a rewrite.' },
];

export default function TechInnovation() {
  const reduce = useReducedMotion();

  return (
    <section className="section relative overflow-hidden bg-white">
      <div className="container-x relative">
        <SectionHeading
          eyebrow="Technology & innovation"
          title={
            <>
              Engineering decisions that keep working
              <br className="hidden lg:block" /> after launch day.
            </>
          }
          description="Innovation is not novelty. It is choosing architecture that holds up under real traffic, real content and next year's feature requests."
          align="center"
        />

        <div className="mt-14 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          {/* orbit panel */}
          <Reveal>
            <div className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-ink-950 p-6 text-white sm:p-8">
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                <div className="absolute inset-0 grid-lines opacity-20" />
                <div className="glow-blob left-1/2 top-1/2 h-[320px] w-[320px] -translate-x-1/2 -translate-y-1/2 bg-electric-600/30" />
              </div>
              <LazyNetworkCanvas className="pointer-events-none absolute inset-0 h-full w-full opacity-40" maxNodes={36} />

              <div className="relative">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-cyan-300">
                  The Beltus stack
                </p>
                <h3 className="mt-3 font-display text-[22px] font-semibold leading-snug">
                  Modern, maintainable, and chosen per project
                </h3>

                <div className="relative mt-7 flex items-center justify-center py-4">
                  {[1, 1.35, 1.72].map((scale, i) => (
                    <motion.div
                      key={scale}
                      className="absolute rounded-full border border-white/[0.08]"
                      style={{ width: `${scale * 150}px`, height: `${scale * 150}px` }}
                      animate={reduce ? {} : { rotate: i % 2 ? 360 : -360 }}
                      transition={{ duration: 44 + i * 16, repeat: Infinity, ease: 'linear' }}
                    >
                      <span className="absolute left-1/2 top-0 h-1 w-1 -translate-x-1/2 rounded-full bg-cyan-300/70" />
                    </motion.div>
                  ))}
                  <div className="relative flex h-[112px] w-[112px] flex-col items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-electric-600/30 to-violet-600/20 backdrop-blur">
                    <span className="font-display text-[15px] font-semibold">Beltus</span>
                    <span className="mt-0.5 text-[9px] uppercase tracking-[0.16em] text-mist-400">core stack</span>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap justify-center gap-1.5">
                  {techStack.slice(0, 9).map((t) => (
                    <span
                      key={t.name}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-mist-300"
                    >
                      {t.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </Reveal>

          <StaggerGroup className="grid gap-3 sm:grid-cols-2" stagger={0.06}>
            {principles.map((p) => (
              <StaggerItem key={p.title} className="h-full">
                <div className="group h-full rounded-2xl border border-ink-900/[0.07] bg-white p-5 transition-all duration-400 hover:-translate-y-1 hover:border-ink-900/[0.12] hover:shadow-lift">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-mist-50 text-electric-600 ring-1 ring-inset ring-ink-900/[0.06] transition-colors group-hover:bg-electric-50">
                    <p.icon size={17} strokeWidth={1.85} />
                  </span>
                  <h3 className="mt-3.5 text-[14px] font-semibold text-ink-900">{p.title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-500">{p.body}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </div>
    </section>
  );
}
