import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { services } from '@/data/services';
import ServiceCard from '@/components/cards/ServiceCard';
import SectionHeading from '@/components/sections/SectionHeading';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import Reveal from '@/components/animations/Reveal';

export default function ServicesOverview({ theme = 'light' }) {
  const dark = theme === 'dark';

  return (
    <section
      id="services"
      className={`section relative overflow-hidden ${dark ? 'bg-ink-950 text-white' : 'bg-mist-50'}`}
    >
      {dark ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-0 grid-lines opacity-[0.14]" />
          <div className="glow-blob right-[-10%] top-[10%] h-[420px] w-[420px] bg-electric-600/20" />
        </div>
      ) : (
        <div
          className="pointer-events-none absolute inset-0 grid-lines-light opacity-60 [mask-image:radial-gradient(ellipse_at_50%_0%,#000_20%,transparent_70%)]"
          aria-hidden="true"
        />
      )}

      <div className="container-x relative">
        <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <SectionHeading
            eyebrow="What we do"
            title={
              <>
                Five connected practices,
                <br className="hidden sm:block" /> one accountable team.
              </>
            }
            description="Most agencies sell a channel. Beltus builds the whole chain — the product, the platform it runs on, and the demand engine that fills it. Every engagement is scoped so you know exactly what ships and when."
            theme={theme}
            className="max-w-2xl"
          />
          <Reveal delay={0.1} className="shrink-0">
            <Link
              href="/services"
              className={`group inline-flex items-center gap-2 rounded-full px-5 py-3 text-[13px] font-semibold transition-colors ${
                dark
                  ? 'border border-white/15 text-white hover:border-white/35 hover:bg-white/[0.06]'
                  : 'border border-ink-900/10 bg-white text-ink-900 hover:border-ink-900/25'
              }`}
            >
              All services
              <ArrowRight size={15} className="transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
          </Reveal>
        </div>

        <StaggerGroup className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" stagger={0.08}>
          {services.map((service, index) => (
            <StaggerItem key={service.slug} className="h-full">
              <ServiceCard service={service} index={index} theme={theme} />
            </StaggerItem>
          ))}

          <StaggerItem className="h-full">
            <div
              className={`relative flex h-full flex-col justify-between overflow-hidden rounded-3xl p-7 ${
                dark
                  ? 'border border-white/[0.08] bg-gradient-to-br from-electric-600/25 via-violet-600/15 to-transparent'
                  : 'bg-ink-950 text-white'
              }`}
            >
              <div className="pointer-events-none absolute inset-0 opacity-70" aria-hidden="true">
                <div className="absolute inset-0 grid-lines opacity-25" />
                <div className="glow-blob bottom-[-30%] left-[-20%] h-[260px] w-[260px] bg-violet-500/40" />
              </div>
              <div className="relative">
                <span className="eyebrow eyebrow-dark">Not sure where to start?</span>
                <h3 className="mt-5 font-display text-[21px] font-semibold leading-snug">
                  Tell us the outcome. We&apos;ll map the route.
                </h3>
                <p className="mt-2.5 text-[13.5px] leading-relaxed text-mist-300">
                  A short conversation is usually enough to tell you whether you need a rebuild, a
                  targeted fix, or a growth plan.
                </p>
              </div>
              <div className="relative mt-6 flex flex-col gap-2.5">
                <Link
                  href="/contact"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-[13px] font-semibold text-ink-950 transition-transform duration-300 hover:-translate-y-0.5"
                >
                  Get a free quote <ArrowRight size={14} />
                </Link>
                <Link
                  href="/portfolio"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 px-5 py-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/[0.08]"
                >
                  See solution blueprints
                </Link>
              </div>
            </div>
          </StaggerItem>
        </StaggerGroup>
      </div>
    </section>
  );
}
