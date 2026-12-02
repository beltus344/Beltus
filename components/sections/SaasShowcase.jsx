'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Bell, Calendar, CreditCard, LayoutDashboard, ShieldCheck, Users } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';

const modules = [
  { icon: LayoutDashboard, title: 'Admin dashboard', body: 'Live counts, pending approvals and the exceptions that need attention today.' },
  { icon: Users, title: 'Role-based access', body: 'Separate views for admin, staff, and end users — each seeing only what they need.' },
  { icon: Calendar, title: 'Scheduling & records', body: 'Appointments, terms, trips or bookings modelled against real availability.' },
  { icon: CreditCard, title: 'Billing & payments', body: 'Invoices, dues, receipts and gateway integration with status tracking.' },
  { icon: Bell, title: 'Notifications', body: 'Email, SMS or in-app alerts triggered by the events that actually matter.' },
  { icon: ShieldCheck, title: 'Audit & permissions', body: 'Every change logged, with granular permission tiers per module.' },
];

export default function SaasShowcase() {
  const reduce = useReducedMotion();

  return (
    <section className="section relative overflow-hidden bg-white">
      <div
        className="pointer-events-none absolute inset-0 grid-lines-light opacity-60 [mask-image:radial-gradient(ellipse_at_70%_10%,#000_10%,transparent_68%)]"
        aria-hidden="true"
      />
      <div className="container-x relative">
        <SectionHeading
          eyebrow="Product showcase"
          title="What a Beltus build actually looks like"
          description="A consistent product shell: navigation, role-aware dashboards, data tables, record detail views and reporting — assembled from modules your operation needs."
          align="center"
        />

        <div className="mt-14 grid items-start gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          {/* dashboard mock */}
          <Reveal>
            <div className="overflow-hidden rounded-[26px] border border-ink-900/[0.08] bg-[#070B16] shadow-[0_50px_100px_-60px_rgba(6,12,28,0.7)]">
              <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3">
                <span className="h-2 w-2 rounded-full bg-white/15" />
                <span className="h-2 w-2 rounded-full bg-white/15" />
                <span className="h-2 w-2 rounded-full bg-white/15" />
                <span className="ml-3 rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] text-mist-400">
                  app.beltus — operations
                </span>
              </div>

              <div className="flex">
                {/* sidebar */}
                <div className="hidden w-[52px] shrink-0 flex-col items-center gap-3 border-r border-white/[0.06] py-4 sm:flex">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <motion.span
                      key={i}
                      animate={reduce ? {} : { opacity: [0.35, 1, 0.35] }}
                      transition={{ duration: 3.4, delay: i * 0.3, repeat: Infinity }}
                      className="h-6 w-6 rounded-lg"
                      style={{
                        background: i === 0 ? 'linear-gradient(135deg,#E8834E,#E8834E)' : 'rgba(255,255,255,0.07)',
                      }}
                    />
                  ))}
                </div>

                <div className="min-w-0 flex-1 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.16em] text-mist-500">Operations overview</p>
                      <p className="mt-1 font-display text-[15px] font-semibold text-white">Today</p>
                    </div>
                    <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[9px] font-semibold text-emerald-300">
                      live
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {['Pending', 'Completed', 'Flagged'].map((k, i) => (
                      <div key={k} className="rounded-lg border border-white/[0.06] bg-white/[0.03] p-2">
                        <p className="text-[9px] text-mist-500">{k}</p>
                        <motion.div
                          initial={{ width: 0 }}
                          whileInView={{ width: `${[72, 90, 34][i]}%` }}
                          viewport={{ once: true }}
                          transition={{ duration: 0.9, delay: 0.2 + i * 0.12 }}
                          className="mt-1.5 h-1 rounded-full bg-gradient-to-r from-electric-500 to-violet-400"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 overflow-hidden rounded-lg border border-white/[0.06]">
                    <div className="grid grid-cols-[1.5fr_1fr_0.8fr] gap-2 bg-white/[0.04] px-3 py-1.5 text-[9px] uppercase tracking-[0.12em] text-mist-500">
                      <span>Record</span>
                      <span>Owner</span>
                      <span>Status</span>
                    </div>
                    {[
                      ['Record #1042', 'Front desk', 'Active'],
                      ['Record #1041', 'Accounts', 'Pending'],
                      ['Record #1040', 'Operations', 'Complete'],
                      ['Record #1039', 'Front desk', 'Active'],
                    ].map((row, i) => (
                      <motion.div
                        key={row[0]}
                        initial={{ opacity: 0, x: -6 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.15 + i * 0.08, duration: 0.35 }}
                        className="grid grid-cols-[1.5fr_1fr_0.8fr] gap-2 border-t border-white/[0.05] px-3 py-2 text-[10.5px]"
                      >
                        <span className="truncate text-mist-200">{row[0]}</span>
                        <span className="truncate text-mist-400">{row[1]}</span>
                        <span
                          className={`truncate text-[9.5px] font-medium ${
                            row[2] === 'Active'
                              ? 'text-cyan-300'
                              : row[2] === 'Pending'
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          {row[2]}
                        </span>
                      </motion.div>
                    ))}
                  </div>

                  <div className="mt-3 flex items-end gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5">
                    {[38, 56, 44, 68, 52, 80, 64, 90, 72].map((h, i) => (
                      <motion.span
                        key={i}
                        initial={{ height: 4 }}
                        whileInView={{ height: `${h * 0.5}%` }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.2 + i * 0.05, duration: 0.5 }}
                        className="h-0 flex-1 rounded-sm bg-gradient-to-t from-electric-600/40 to-cyan-400/70"
                        style={{ minHeight: 4 }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          <StaggerGroup className="grid gap-3 sm:grid-cols-2" stagger={0.06}>
            {modules.map((m) => (
              <StaggerItem key={m.title} className="h-full">
                <div className="h-full rounded-2xl border border-ink-900/[0.07] bg-white p-4 transition-all duration-400 hover:-translate-y-1 hover:border-ink-900/[0.14] hover:shadow-lift">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-mist-50 text-electric-600 ring-1 ring-inset ring-ink-900/[0.06]">
                    <m.icon size={15} strokeWidth={1.9} />
                  </span>
                  <p className="mt-3 text-[13px] font-semibold text-ink-900">{m.title}</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-mist-500">{m.body}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </div>
    </section>
  );
}
