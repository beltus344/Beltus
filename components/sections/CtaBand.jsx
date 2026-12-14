'use client';

import Link from 'next/link';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Mail, MessageCircle, Phone } from 'lucide-react';
import Reveal from '@/components/animations/Reveal';
import LazyNetworkCanvas from '@/components/animations/LazyNetworkCanvas';
import { site, whatsappHref } from '@/data/site';

export default function CtaBand({
  title = "Let's build something that performs.",
  description = 'Tell us the outcome you need. We will come back with a scope, a timeline and an honest view of what it takes.',
  primaryLabel = "Let's Discuss Your Project",
}) {
  const reduce = useReducedMotion();

  return (
    <section className="relative overflow-hidden bg-ink-950 py-20 text-white sm:py-24">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_50%_0%,rgba(232,131,78,0.3),transparent_65%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_85%_100%,rgba(242,167,121,0.25),transparent_70%)]" />
        <div className="absolute inset-0 grid-lines opacity-[0.15]" />
        <div className="noise" />
      </div>
      <LazyNetworkCanvas className="pointer-events-none absolute inset-0 h-full w-full opacity-40" maxNodes={44} />

      <div className="container-x relative">
        <div className="mx-auto max-w-3xl text-center">
          <Reveal>
            <span className="eyebrow eyebrow-dark">Next step</span>
          </Reveal>
          <Reveal delay={0.06}>
            <h2 className="mt-5 font-display text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[2.9rem]">
              {title}
            </h2>
          </Reveal>
          <Reveal delay={0.12}>
            <p className="mx-auto mt-4 max-w-xl text-[14.5px] leading-relaxed text-mist-300">{description}</p>
          </Reveal>

          <Reveal delay={0.18}>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Magnetic primaryLabel={primaryLabel} />
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost-dark text-[13.5px]"
              >
                <MessageCircle size={15} /> WhatsApp
              </a>
            </div>
          </Reveal>

          <Reveal delay={0.24}>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-[12.5px] text-mist-400">
              <a href={`mailto:${site.email}`} className="inline-flex items-center gap-1.5 transition-colors hover:text-white">
                <Mail size={13} className="text-cyan-300" /> {site.email}
              </a>
              <a href={`tel:${site.phoneHref}`} className="inline-flex items-center gap-1.5 transition-colors hover:text-white">
                <Phone size={13} className="text-cyan-300" /> {site.phoneDisplay}
              </a>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Mon–Sat · 10:30 AM – 7:00 PM
              </span>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function Magnetic({ primaryLabel }) {
  const reduce = useReducedMotion();
  return (
    <motion.div whileHover={reduce ? {} : { scale: 1.02 }} whileTap={reduce ? {} : { scale: 0.99 }}>
      <Link href="/contact" className="btn-primary group text-[13.5px]">
        <span className="relative z-10 inline-flex items-center gap-2">
          {primaryLabel}
          <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
        </span>
      </Link>
    </motion.div>
  );
}
