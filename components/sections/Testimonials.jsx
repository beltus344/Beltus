import Link from 'next/link';
import { ArrowRight, Quote, ShieldCheck } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';

/**
 * The live beltuz.com site displays no verifiable client testimonials, so no
 * quotes, names or ratings are published here. This section is honest about that
 * and redirects the reader to an alternative form of proof.
 */
export default function Testimonials() {
  return (
    <section className="section relative overflow-hidden bg-mist-50">
      <div className="container-x relative">
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-16">
          <div>
            <SectionHeading
              eyebrow="Proof, honestly"
              title="We would rather show the method than invent a review."
              description="Beltus does not publish client testimonials, star ratings or award badges we cannot verify. Instead, here is what we can commit to before you spend anything."
            />
            <Reveal delay={0.14}>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/contact" className="btn-primary group text-[13px]">
                  <span className="relative z-10 inline-flex items-center gap-2">
                    Request references
                    <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
                <Link href="/portfolio" className="btn-ghost-light text-[13px]">
                  Review our approach
                </Link>
              </div>
            </Reveal>
          </div>

          <Reveal direction="left" delay={0.1}>
            <div className="relative overflow-hidden rounded-[26px] border border-ink-900/[0.08] bg-white p-6 shadow-[0_40px_90px_-60px_rgba(6,12,28,0.5)] sm:p-8">
              <span className="absolute right-6 top-6 text-electric-500/15" aria-hidden="true">
                <Quote size={64} strokeWidth={1.2} />
              </span>
              <div className="relative">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  <ShieldCheck size={11} strokeWidth={2.4} /> What you can verify
                </span>
                <ul className="mt-5 space-y-3.5">
                  {[
                    'A written scope with deliverables, stages and dates before work begins',
                    'Direct conversations with the people doing the work — no account-handoff layer',
                    'Staging links you can review at each milestone',
                    'Handover of code, domain, hosting and analytics ownership to you',
                    'Honest advice: if a rebuild is not needed, we say so',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-br from-electric-500 to-violet-500" />
                      <span className="text-[13px] leading-relaxed text-ink-900/80">{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 rounded-2xl bg-ink-950 p-4 text-white">
                  <p className="text-[12.5px] leading-relaxed text-mist-300">
                    &ldquo;Client testimonials will be published here once we have written permission
                    from the client to share them — with the work they can point to.&rdquo;
                  </p>
                  <p className="mt-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-cyan-300">
                    Beltus — editorial policy
                  </p>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
