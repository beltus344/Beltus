import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import Parallax from '@/components/animations/Parallax';
import { commitments } from '@/data/content';

const pillars = [
  { k: 'Design', v: 'Interfaces shaped around the decision the visitor needs to make.' },
  { k: 'Engineering', v: 'Modern stacks, clean data models and performance budgets.' },
  { k: 'Growth', v: 'Search, campaigns and funnels wired to the same measurement.' },
];

export default function BrandIntro() {
  return (
    <section className="section relative overflow-hidden bg-white">
      <div
        className="pointer-events-none absolute inset-0 grid-lines-light opacity-70 [mask-image:radial-gradient(ellipse_at_15%_10%,#000_10%,transparent_65%)]"
        aria-hidden="true"
      />
      <div className="container-x relative">
        <div className="grid items-start gap-14 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
          {/* left: statement + visual */}
          <div>
            <Reveal>
              <span className="eyebrow eyebrow-light">Who we are</span>
            </Reveal>
            <Reveal delay={0.06}>
              <h2 className="h2 mt-5 text-ink-900">
                A digital partner that treats your <span className="text-gradient-blue">online presence</span> as
                an operating asset.
              </h2>
            </Reveal>
            <Reveal delay={0.12}>
              <p className="lead mt-5">
                Beltus is a Kolkata-based IT solutions and digital transformation company. We build the
                website, the software behind it and the search and marketing programmes that bring people
                to it — so decisions stay consistent from the first wireframe to the monthly report.
              </p>
            </Reveal>
            <Reveal delay={0.16}>
              <p className="mt-4 text-[15px] leading-relaxed text-mist-500">
                Our clients range from startups finding their first audience to institutions replacing
                spreadsheets with systems their teams actually use.
              </p>
            </Reveal>

            <Reveal delay={0.2}>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/about" className="btn-primary group text-[13.5px]">
                  <span className="relative z-10 inline-flex items-center gap-2">
                    More about Beltus
                    <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
                <Link href="/contact" className="btn-ghost-light text-[13.5px]">
                  Talk to us
                </Link>
              </div>
            </Reveal>

            <StaggerGroup className="mt-10 grid gap-3 sm:grid-cols-3">
              {pillars.map((p) => (
                <StaggerItem key={p.k}>
                  <div className="rounded-2xl border border-ink-900/[0.07] bg-mist-50/70 p-4">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-electric-600">
                      {p.k}
                    </p>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-mist-500">{p.v}</p>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>

          {/* right: commitments card stack */}
          <Parallax offset={26}>
            <div className="relative">
              <div
                className="absolute -inset-4 -z-10 rounded-[36px] bg-gradient-to-br from-electric-500/10 via-violet-500/5 to-cyan-400/10 blur-xl"
                aria-hidden="true"
              />
              <div className="overflow-hidden rounded-[28px] border border-ink-900/[0.08] bg-white shadow-[0_50px_100px_-60px_rgba(6,12,28,0.6)]">
                <div className="relative overflow-hidden bg-ink-950 px-6 py-7 text-white sm:px-8">
                  <div className="pointer-events-none absolute inset-0 opacity-60" aria-hidden="true">
                    <div className="absolute inset-0 grid-lines opacity-25" />
                    <div className="glow-blob right-[-20%] top-[-40%] h-[240px] w-[240px] bg-electric-500/40" />
                  </div>
                  <div className="relative">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-cyan-300">
                      How we work
                    </p>
                    <h3 className="mt-3 font-display text-[22px] font-semibold leading-snug">
                      Four commitments we make in writing
                    </h3>
                    <p className="mt-2 text-[13px] leading-relaxed text-mist-400">
                      Clear expectations before the first invoice — and for every stage after it.
                    </p>
                  </div>
                </div>

                <ul className="divide-y divide-ink-900/[0.06]">
                  {commitments.map((c, i) => (
                    <li key={c.title} className="flex gap-3.5 px-6 py-4.5 py-5 sm:px-8">
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                        <Check size={13} strokeWidth={3} />
                      </span>
                      <div>
                        <p className="text-[13.5px] font-semibold text-ink-900">{c.title}</p>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-mist-500">{c.body}</p>
                      </div>
                      <span className="ml-auto shrink-0 pt-0.5 text-[10px] font-semibold tracking-[0.14em] text-mist-300">
                        0{i + 1}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-900/[0.06] bg-mist-50 px-6 py-4 sm:px-8">
                  <p className="text-[12px] text-mist-500">Based in Kolkata · Serving clients across India</p>
                  <Link
                    href="/contact"
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-electric-600 hover:text-electric-700"
                  >
                    Start a project <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </Parallax>
        </div>
      </div>
    </section>
  );
}
