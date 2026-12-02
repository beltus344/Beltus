'use client';

import { motion, useReducedMotion } from 'framer-motion';
import SectionHeading from '@/components/sections/SectionHeading';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import { approach } from '@/data/content';

export default function Process() {
  const reduce = useReducedMotion();

  return (
    <section className="section relative overflow-hidden bg-white">
      <div
        className="pointer-events-none absolute inset-0 grid-lines-light opacity-60 [mask-image:radial-gradient(ellipse_at_50%_0%,#000_15%,transparent_70%)]"
        aria-hidden="true"
      />
      <div className="container-x relative">
        <SectionHeading
          eyebrow="How we work"
          title="A process with checkpoints, not surprises"
          description="Six stages from first conversation to post-launch iteration. Each stage ends with something you can review, so feedback lands early instead of at the end."
          align="center"
        />

        <div className="relative mt-14">
          {/* connector */}
          <div className="pointer-events-none absolute left-1/2 top-0 hidden h-full w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-ink-900/10 to-transparent lg:block" aria-hidden="true" />

          <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" stagger={0.08}>
            {approach.map((step, i) => (
              <StaggerItem key={step.step} className="h-full">
                <div className="group relative h-full overflow-hidden rounded-2xl border border-ink-900/[0.07] bg-white p-6 transition-all duration-400 hover:-translate-y-1 hover:border-ink-900/[0.14] hover:shadow-lift">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-ink-950 font-display text-[12px] font-semibold text-white">
                      {step.step}
                    </span>
                    <span className="h-px flex-1 bg-ink-900/[0.08]" />
                    {i === approach.length - 1 ? (
                      <motion.span
                        animate={reduce ? {} : { opacity: [0.4, 1, 0.4] }}
                        transition={{ duration: 2.4, repeat: Infinity }}
                        className="h-2 w-2 rounded-full bg-emerald-500"
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                  <h3 className="mt-4 text-[15px] font-semibold text-ink-900">{step.title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-500">{step.body}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </div>
    </section>
  );
}
