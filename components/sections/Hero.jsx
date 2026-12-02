'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, MapPin, PlayCircle, Sparkles } from 'lucide-react';
import Link from 'next/link';
import NetworkCanvas from '@/components/animations/NetworkCanvas';
import WordReveal from '@/components/animations/WordReveal';
import HeroVisual from '@/components/animations/HeroVisual';
import Magnetic from '@/components/animations/MagneticButton';

const stats = [
  { label: 'What we do', value: 'Design · Development · Growth' },
  { label: 'Based in', value: 'Kolkata, West Bengal' },
  { label: 'Working hours', value: 'Mon – Sat · 10:30 AM – 7:00 PM' },
];

const chips = ['Next.js', 'React', 'Node.js', 'SEO', 'SaaS', 'Automation'];

export default function Hero() {
  const reduce = useReducedMotion();

  return (
    <section className="relative -mt-[78px] overflow-hidden bg-ink-950 pb-20 pt-[calc(78px+56px)] text-white sm:pb-24 sm:pt-[calc(78px+72px)] lg:pb-28 lg:pt-[calc(78px+88px)]">
      {/* backdrop layers */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_-10%,rgba(232,131,78,0.32),transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(80%_60%_at_85%_15%,rgba(242,167,121,0.24),transparent_65%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(70%_50%_at_10%_80%,rgba(232,131,78,0.12),transparent_70%)]" />
        <div className="absolute inset-0 grid-lines opacity-[0.18] [mask-image:radial-gradient(ellipse_at_50%_35%,#000_20%,transparent_75%)]" />
        <div className="noise" />
      </div>

      <NetworkCanvas className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.55]" />

      <div className="container-x relative">
        <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
          {/* copy */}
          <div className="relative z-10">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-wrap items-center gap-3"
            >
              <span className="eyebrow eyebrow-dark">
                <Sparkles size={12} strokeWidth={2.4} className="text-cyan-300" />
                IT Solutions & Digital Transformation
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-mist-400">
                <MapPin size={12} className="text-cyan-300" /> Kolkata, India
              </span>
            </motion.div>

            <WordReveal
              as="h1"
              text="Transforming Ideas Into Powerful Digital Experiences."
              className="mt-6 max-w-[16ch] text-[2.55rem] font-semibold leading-[1.04] tracking-[-0.035em] text-white sm:text-[3.4rem] lg:max-w-[15ch] lg:text-[4.05rem]"
              highlight={['Powerful', 'Digital', 'Experiences.']}
              highlightClassName="text-gradient"
              delay={0.15}
              stagger={0.05}
            />

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.75, ease: [0.22, 1, 0.36, 1] }}
              className="mt-6 max-w-[52ch] text-[15px] leading-relaxed text-mist-300 sm:text-[16.5px]"
            >
              From innovative web development and intelligent software solutions to SEO and digital
              growth strategies, Beltus helps businesses build, scale and succeed in the digital world.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.9, ease: [0.22, 1, 0.36, 1] }}
              className="mt-9 flex flex-wrap items-center gap-3"
            >
              <Magnetic>
                <Link href="/contact" className="btn-primary group text-[14px]">
                  <span className="relative z-10 inline-flex items-center gap-2">
                    Let&apos;s Discuss Your Project
                    <ArrowRight
                      size={16}
                      strokeWidth={2.2}
                      className="transition-transform duration-300 group-hover:translate-x-1"
                    />
                  </span>
                </Link>
              </Magnetic>
              <Link href="/services" className="btn-ghost-dark group text-[14px]">
                <PlayCircle size={16} strokeWidth={1.9} />
                Explore Our Services
              </Link>
            </motion.div>

            {/* chips */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.9, delay: 1.15 }}
              className="mt-10 flex flex-wrap items-center gap-2"
            >
              {chips.map((chip, i) => (
                <motion.span
                  key={chip}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 1.15 + i * 0.06, duration: 0.5 }}
                  className="rounded-full border border-white/10 bg-white/[0.035] px-3 py-1.5 text-[11.5px] font-medium text-mist-300 backdrop-blur"
                >
                  {chip}
                </motion.span>
              ))}
            </motion.div>

            {/* verified-info strip */}
            <motion.dl
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.9, delay: 1.4 }}
              className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] sm:grid-cols-3"
            >
              {stats.map((s) => (
                <div key={s.label} className="bg-ink-950/40 px-4 py-3.5">
                  <dt className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-mist-500">
                    {s.label}
                  </dt>
                  <dd className="mt-1 text-[12.5px] font-medium leading-snug text-mist-100">{s.value}</dd>
                </div>
              ))}
            </motion.dl>
          </div>

          {/* visual */}

          <div className="relative lg:pl-10 xl:pl-14">
            <HeroVisual />
          </div>
        </div>
      </div>

      {/* bottom fade into next section */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-white to-transparent" aria-hidden="true" />
    </section>
  );
}
