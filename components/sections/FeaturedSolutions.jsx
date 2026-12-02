'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import Icon from '@/components/ui/Icon';

const solutions = [
  {
    id: 'school',
    label: 'School Management',
    icon: 'GraduationCap',
    headline: 'Run admissions, attendance, fees and results from one console.',
    body: 'A multi-role campus system. Administrators manage the academic year, teachers mark registers and assessments, parents see progress and dues — all against one student record.',
    modules: ['Admissions pipeline', 'Attendance registers', 'Fee cycles & receipts', 'Exams & report cards', 'Parent portal', 'Staff & timetables'],
  },
  {
    id: 'hospital',
    label: 'Hospital Management',
    icon: 'HeartPulse',
    headline: 'Patient journeys, appointments and billing in a single flow.',
    body: 'Registration, consultation notes, department hand-offs and billing share one patient record with permission tiers, so clinical detail stays restricted while accounts get what they need.',
    modules: ['OPD / IPD scheduling', 'Patient records', 'Doctor rosters', 'Pharmacy notes', 'Billing & receipts', 'Management reporting'],
  },
  {
    id: 'booking',
    label: 'Booking Systems',
    icon: 'CalendarCheck',
    headline: 'Hotel and cab bookings with live availability and clear trip states.',
    body: 'A single availability and state model powers both the customer-facing booking flow and the internal operations view — reducing double-bookings and support calls.',
    modules: ['Availability calendar', 'Rate plans & packages', 'Direct checkout', 'Trip state tracking', 'Fare / tariff logic', 'Ops console'],
  },
  {
    id: 'business',
    label: 'Business Software',
    icon: 'Receipt',
    headline: 'Billing, portals and internal tools shaped to your process.',
    body: 'Quotations, invoices, payment status, job and news portals — software built around the roles, approvals and reports that define how your organisation actually operates.',
    modules: ['Quotation to invoice', 'Tax rules & totals', 'Recurring billing', 'Job & news portals', 'Role-based access', 'Exportable statements'],
  },
];

export default function FeaturedSolutions() {
  const [active, setActive] = useState('school');
  const current = solutions.find((s) => s.id === active) || solutions[0];

  return (
    <section className="section relative overflow-hidden bg-mist-50">
      <div
        className="pointer-events-none absolute inset-0 grid-lines-light opacity-60 [mask-image:radial-gradient(ellipse_at_70%_10%,#000_15%,transparent_70%)]"
        aria-hidden="true"
      />
      <div className="container-x relative">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            eyebrow="Featured solutions"
            title="Software for the processes that run your business"
            description="Modules chosen by industry, delivered in stages. Start with the workflow that costs you the most time, then extend."
            className="max-w-2xl"
          />
          <Reveal delay={0.1}>
            <Link
              href="/services/custom-software"
              className="group inline-flex items-center gap-2 rounded-full border border-ink-900/10 bg-white px-5 py-3 text-[13px] font-semibold text-ink-900 transition-colors hover:border-ink-900/25"
            >
              All SaaS & software
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
            </Link>
          </Reveal>
        </div>

        <div className="mt-12 grid gap-5 lg:grid-cols-[0.4fr_0.6fr]">
          {/* tabs */}
          <div className="flex flex-col gap-2.5">
            {solutions.map((s) => {
              const isActive = s.id === active;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActive(s.id)}
                  aria-pressed={isActive}
                  className={`group relative flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all duration-400 ease-premium ${
                    isActive
                      ? 'border-ink-900/10 bg-ink-950 text-white shadow-lift'
                      : 'border-ink-900/[0.07] bg-white text-ink-900 hover:border-ink-900/15'
                  }`}
                >
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      isActive
                        ? 'bg-white/10 text-cyan-300'
                        : 'bg-mist-50 text-electric-600 ring-1 ring-inset ring-ink-900/[0.06]'
                    }`}
                  >
                    <Icon name={s.icon} size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold">{s.label}</span>
                    <span
                      className={`mt-0.5 block truncate text-[11.5px] ${
                        isActive ? 'text-mist-400' : 'text-mist-400'
                      }`}
                    >
                      {s.modules.length} core modules
                    </span>
                  </span>
                  <ArrowRight
                    size={15}
                    className={`shrink-0 transition-all duration-300 ${
                      isActive ? 'text-cyan-300' : 'text-mist-300 group-hover:translate-x-0.5'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* panel */}
          <div className="relative min-h-[330px]">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="h-full overflow-hidden rounded-3xl border border-ink-900/[0.08] bg-white p-6 shadow-[0_40px_80px_-55px_rgba(6,12,28,0.55)] sm:p-8"
              >
                <div className="flex items-start justify-between gap-4">
                  <h3 className="max-w-md font-display text-[19px] font-semibold leading-snug text-ink-900">
                    {current.headline}
                  </h3>
                  <span className="shrink-0 rounded-full bg-mist-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-500">
                    Blueprint
                  </span>
                </div>
                <p className="mt-3 text-[13.5px] leading-relaxed text-mist-500">{current.body}</p>

                <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                  {current.modules.map((m, i) => (
                    <motion.li
                      key={m}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.05 + i * 0.045, duration: 0.35 }}
                      className="flex items-center gap-2 rounded-xl bg-mist-50 px-3 py-2 text-[12.5px] text-ink-900/80"
                    >
                      <Check size={12} strokeWidth={3} className="shrink-0 text-emerald-500" />
                      {m}
                    </motion.li>
                  ))}
                </ul>

                <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-ink-900/[0.06] pt-5">
                  <Link href="/services/custom-software" className="btn-primary text-[12.5px]">
                    <span className="relative z-10">Explore capability</span>
                  </Link>
                  <Link
                    href="/contact"
                    className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-900 hover:text-electric-600"
                  >
                    Discuss your workflow <ArrowRight size={13} />
                  </Link>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
