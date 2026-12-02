'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Code2, Layers, Smartphone, Zap } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';

const buildTypes = [
  {
    id: 'static',
    label: 'Static site',
    icon: Zap,
    headline: 'Fast, focused, minimal maintenance',
    body: 'Pre-rendered pages for brochure, portfolio and service sites. Excellent load times, tiny hosting cost and very little to break.',
    specs: ['Pre-rendered pages', 'Headless CMS optional', 'Near-zero server cost', 'Ideal for 5–40 pages'],
    file: 'static-site.jsx',
    code: ['export const metadata = { title: "Services" };', '', 'export default function Page() {', '  return <ServicePage data={cms} />;', '}'],
  },
  {
    id: 'dynamic',
    label: 'Dynamic platform',
    icon: Layers,
    headline: 'Database-backed with real content workflows',
    body: 'Accounts, dashboards, editable content and role-based access. Built when the site needs to remember things.',
    specs: ['Database + API layer', 'Role-based access', 'Editor workflows', 'Search & filters'],
    file: 'api/route.js',
    code: ['export async function GET(request) {', '  const items = await db.query({', '    where: { status: "published" },', '  });', '  return Response.json(items);', '}'],
  },
  {
    id: 'commerce',
    label: 'E-commerce',
    icon: Code2,
    headline: 'Catalogue to checkout, tuned to convert',
    body: 'Variants, tier pricing, inventory and payments handled in a flow designed around how your products are actually bought.',
    specs: ['Catalogue & variants', 'Cart & checkout', 'Payment gateway', 'Order management'],
    file: 'cart/checkout.js',
    code: ['const order = await createOrder({', '  items: cart.items,', '  customer,', '  totals: calculateTax(cart),', '});', 'return redirect(`/order/${order.id}`);'],
  },
  {
    id: 'responsive',
    label: 'Responsive build',
    icon: Smartphone,
    headline: 'One codebase across every breakpoint',
    body: 'Layouts designed at phone, tablet and desktop widths — with touch targets, typography and motion tuned per device.',
    specs: ['Mobile-first CSS', 'Fluid typography', 'Touch-friendly controls', 'Reduced-motion support'],
    file: 'ui/Grid.jsx',
    code: ['<div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">', '  {items.map((item) => (', '    <Card key={item.id} {...item} />', '  ))}', '</div>'],
  },
];

export default function WebShowcase() {
  const [active, setActive] = useState('static');
  const current = buildTypes.find((b) => b.id === active) || buildTypes[0];
  const Icon = current.icon;

  return (
    <section className="section relative overflow-hidden bg-white">
      <div
        className="pointer-events-none absolute inset-0 grid-lines-light opacity-60 [mask-image:radial-gradient(ellipse_at_20%_20%,#000_10%,transparent_65%)]"
        aria-hidden="true"
      />
      <div className="container-x relative">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            eyebrow="Web development showcase"
            title="Four ways to build. One standard of craft."
            description="The right foundation depends on your content, your team and your growth plan. Here is how each approach differs in practice."
            className="max-w-2xl"
          />
          <Reveal delay={0.1}>
            <Link
              href="/services/web-design-development"
              className="group inline-flex items-center gap-2 rounded-full border border-ink-900/10 bg-white px-5 py-3 text-[13px] font-semibold text-ink-900 transition-colors hover:border-ink-900/25"
            >
              Web design & development
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
            </Link>
          </Reveal>
        </div>

        <div className="mt-12 grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
          <div className="flex flex-col gap-2.5">
            {buildTypes.map((b) => {
              const isActive = b.id === active;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActive(b.id)}
                  aria-pressed={isActive}
                  className={`group flex items-center gap-3 rounded-2xl border p-4 text-left transition-all duration-400 ${
                    isActive
                      ? 'border-electric-500/30 bg-electric-50/60'
                      : 'border-ink-900/[0.07] bg-white hover:border-ink-900/15'
                  }`}
                >
                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      isActive ? 'bg-electric-600 text-white' : 'bg-mist-50 text-electric-600'
                    }`}
                  >
                    <b.icon size={16} strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold text-ink-900">{b.label}</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-mist-400">{b.headline}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                className="h-full overflow-hidden rounded-3xl border border-ink-900/[0.08] bg-white shadow-[0_40px_90px_-60px_rgba(6,12,28,0.5)]"
              >
                <div className="flex items-center gap-2 border-b border-ink-900/[0.06] px-4 py-3">
                  <span className="h-2 w-2 rounded-full bg-rose-400/70" />
                  <span className="h-2 w-2 rounded-full bg-amber-400/70" />
                  <span className="h-2 w-2 rounded-full bg-emerald-400/70" />
                  <span className="ml-2 font-mono text-[10.5px] text-mist-400">{current.file}</span>
                  <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-mist-100 px-2 py-0.5 text-[9.5px] font-medium text-mist-500">
                    <Icon size={10} /> {current.label}
                  </span>
                </div>

                <div className="bg-ink-950 p-4 sm:p-5">
                  <pre className="overflow-x-auto font-mono text-[11.5px] leading-relaxed text-mist-300">
                    <code>
                      {current.code.map((line, i) => (
                        <motion.span
                          key={`${current.id}-${i}`}
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: 0.08 + i * 0.06, duration: 0.28 }}
                          className="block whitespace-pre"
                        >
                          <span className="mr-3 inline-block w-4 select-none text-right text-mist-600">{i + 1}</span>
                          <span className={line.includes('className') || line.includes('const') ? 'text-cyan-300' : ''}>
                            {line || ' '}
                          </span>
                        </motion.span>
                      ))}
                    </code>
                  </pre>
                </div>

                <div className="p-5 sm:p-6">
                  <h3 className="font-display text-[17px] font-semibold text-ink-900">{current.headline}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-mist-500">{current.body}</p>
                  <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
                    {current.specs.map((s) => (
                      <li
                        key={s}
                        className="flex items-center gap-2 rounded-lg bg-mist-50 px-2.5 py-1.5 text-[11.5px] text-ink-900/75"
                      >
                        <span className="h-1 w-1 rounded-full bg-electric-500" />
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
