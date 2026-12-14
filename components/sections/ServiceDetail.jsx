'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, CircleDot } from 'lucide-react';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import ServiceVisual from '@/components/animations/ServiceVisual';
import SectionHeading from '@/components/sections/SectionHeading';
import Icon from '@/components/ui/Icon';

export default function ServiceDetail({ service, related = [], children }) {
  const reduce = useReducedMotion();

  return (
    <>
      {/* capability list */}
      <section className="section relative overflow-hidden bg-white">
        <div
          className="pointer-events-none absolute inset-0 grid-lines-light opacity-60 [mask-image:radial-gradient(ellipse_at_25%_10%,#000_10%,transparent_65%)]"
          aria-hidden="true"
        />
        <div className="container-x relative">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <SectionHeading
              eyebrow="What we deliver"
              title={service.capabilitiesHeading ?? 'Capabilities inside this service'}
              description="Each capability below is scoped independently, so you can start with what matters most."
              className="max-w-2xl"
            />
            <Reveal delay={0.1}>
              <Link
                href="/contact"
                className="group inline-flex items-center gap-2 rounded-full border border-ink-900/10 bg-white px-5 py-3 text-[13px] font-semibold text-ink-900 transition-colors hover:border-ink-900/25"
              >
                Request a quote
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </Link>
            </Reveal>
          </div>

          <StaggerGroup className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" stagger={0.055}>
            {service.highlights.map((item, i) => (
              <StaggerItem key={item.label} className="h-full">
                <div className="group relative h-full overflow-hidden rounded-2xl border border-ink-900/[0.07] bg-white p-5 transition-all duration-400 hover:-translate-y-1 hover:border-ink-900/[0.14] hover:shadow-lift">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-mist-50 text-electric-600 ring-1 ring-inset ring-ink-900/[0.06] transition-transform duration-400 group-hover:rotate-6">
                      <CircleDot size={14} />
                    </span>
                    <span className="text-[10px] font-semibold tracking-[0.14em] text-mist-300">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <h3 className="mt-3.5 text-[14px] font-semibold text-ink-900">{item.label}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-500">{item.body}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </section>

      {children}

      {/* process + capabilities */}
      <section className="section relative overflow-hidden bg-mist-50">
        <div className="container-x relative">
          <div className="grid gap-12 lg:grid-cols-[1fr_0.85fr] lg:gap-16">
            <div>
              <SectionHeading
                eyebrow="Our process"
                title={service.processHeading ?? 'How this engagement runs'}
                description="Five stages with review points. You always know what is being worked on and what comes next."
              />
              <div className="mt-8 space-y-3">
                {service.process.map((step, i) => (
                  <Reveal key={step.step} delay={i * 0.05}>
                    <div className="group flex gap-4 rounded-2xl border border-ink-900/[0.07] bg-white p-4 transition-all duration-400 hover:border-ink-900/[0.14] hover:shadow-lift">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-950 font-display text-[11.5px] font-semibold text-white">
                        {step.step}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-ink-900">{step.title}</p>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-mist-500">{step.body}</p>
                      </div>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>

            <div className="space-y-4 lg:sticky lg:top-28 lg:self-start">
              <Reveal>
                <div className="overflow-hidden rounded-3xl border border-ink-900/[0.08] bg-white p-6">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-electric-600">
                    {service.benefitsHeading ?? 'Why this works'}
                  </p>
                  <ul className="mt-4 space-y-3">
                    {service.benefits.map((b) => (
                      <li key={b} className="flex items-start gap-2.5">
                        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                          <Check size={11} strokeWidth={3} />
                        </span>
                        <span className="text-[12.5px] leading-relaxed text-ink-900/80">{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>

              <Reveal delay={0.06}>
                <div className="overflow-hidden rounded-3xl bg-ink-950 p-6 text-white">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
                    Tools & technology
                  </p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {service.capabilities.map((c) => (
                      <span
                        key={c}
                        className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] text-mist-300"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                  <div className="mt-6 border-t border-white/10 pt-5">
                    <p className="text-[12.5px] leading-relaxed text-mist-400">
                      Not sure which capability you need first? Send us a short brief and we will recommend
                      a starting scope.
                    </p>
                    <Link
                      href="/contact"
                      className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-[12.5px] font-semibold text-ink-950 transition-transform duration-300 hover:-translate-y-0.5"
                    >
                      Talk to Beltus <ArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              </Reveal>

              <Reveal delay={0.1}>
                <div className="rounded-3xl border border-ink-900/[0.08] bg-white p-5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-mist-400">
                    Visual reference
                  </p>
                  <div className="mt-3">
                    <ServiceVisual kind={service.key} />
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* related */}
      {related.length ? (
        <section className="section bg-white">
          <div className="container-x">
            <SectionHeading eyebrow="Related services" title="Often paired with" />
            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {related.map((r) => (
                <Link
                  key={r.slug}
                  href={`/services/${r.slug}`}
                  className="group rounded-2xl border border-ink-900/[0.07] bg-white p-5 transition-all duration-400 hover:-translate-y-1 hover:border-ink-900/[0.14] hover:shadow-lift"
                >
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-mist-50 text-electric-600">
                    <Icon name={r.icon} size={16} />
                  </span>
                  <p className="mt-3 text-[13.5px] font-semibold text-ink-900">{r.title}</p>
                  <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-mist-500">{r.summary}</p>
                  <span className="mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-electric-600">
                    View service <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
