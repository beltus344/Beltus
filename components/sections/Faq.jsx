'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Minus, Plus } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import { faqs } from '@/data/content';

export default function Faq({ items = faqs, theme = 'light', eyebrow = 'FAQ', title, description }) {
  const [open, setOpen] = useState(0);
  const dark = theme === 'dark';

  return (
    <section className={`section relative overflow-hidden ${dark ? 'bg-ink-950 text-white' : 'bg-white'}`}>
      {dark ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-0 grid-lines opacity-[0.12]" />
          <div className="glow-blob left-[-5%] top-[20%] h-[360px] w-[360px] bg-electric-600/20" />
        </div>
      ) : null}

      <div className="container-x relative">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionHeading
              eyebrow={eyebrow}
              title={title || 'Questions we get asked before the first call'}
              description={
                description ||
                'Straight answers on timelines, pricing, support and what happens after launch.'
              }
              theme={theme}
            />
            <Reveal delay={0.14}>
              <div
                className={`mt-7 rounded-2xl border p-5 ${
                  dark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-ink-900/[0.07] bg-mist-50'
                }`}
              >
                <p className={`text-[13px] font-semibold ${dark ? 'text-white' : 'text-ink-900'}`}>
                  Still unsure?
                </p>
                <p className={`mt-1.5 text-[12.5px] leading-relaxed ${dark ? 'text-mist-400' : 'text-mist-500'}`}>
                  Email <a className="font-medium underline decoration-dotted" href="mailto:contact.beltuz@gmail.com">contact.beltuz@gmail.com</a> or
                  call <a className="font-medium underline decoration-dotted" href="tel:+919477542637">+91 94775 42637</a> during
                  office hours.
                </p>
              </div>
            </Reveal>
          </div>

          <div className="divide-y divide-ink-900/[0.07]">
            {items.map((item, i) => {
              const isOpen = open === i;
              return (
                <div key={item.q} className={dark ? 'divide-white/[0.08]' : ''}>
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? -1 : i)}
                    aria-expanded={isOpen}
                    className="flex w-full items-start justify-between gap-4 py-4 text-left"
                  >
                    <span
                      className={`text-[14px] font-semibold leading-snug transition-colors ${
                        dark ? (isOpen ? 'text-cyan-300' : 'text-white') : isOpen ? 'text-electric-600' : 'text-ink-900'
                      }`}
                    >
                      {item.q}
                    </span>
                    <span
                      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isOpen
                          ? dark
                            ? 'border-cyan-300/40 bg-cyan-300/10 text-cyan-300'
                            : 'border-electric-500/30 bg-electric-50 text-electric-600'
                          : dark
                            ? 'border-white/15 text-mist-400'
                            : 'border-ink-900/10 text-mist-400'
                      }`}
                    >
                      {isOpen ? <Minus size={12} strokeWidth={2.6} /> : <Plus size={12} strokeWidth={2.6} />}
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen ? (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <p
                          className={`max-w-2xl pb-5 pr-8 text-[13.5px] leading-relaxed ${
                            dark ? 'text-mist-400' : 'text-mist-500'
                          }`}
                        >
                          {item.a}
                        </p>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
