import Link from 'next/link';
import { ArrowLeft, ArrowRight, Compass, Search } from 'lucide-react';

export const metadata = {
  title: 'Page not found (404) | Beltus',
  description: 'The page you were looking for could not be found. Explore Beltus services, blueprints or get in touch.',
  robots: { index: false, follow: true },
};

const links = [
  { href: '/services', label: 'Our services', icon: Compass, note: 'Web, SEO, marketing, SaaS' },
  { href: '/portfolio', label: 'Solution blueprints', icon: Search, note: 'How we structure builds' },
  { href: '/contact', label: 'Contact us', icon: ArrowRight, note: 'Talk to the team' },
];

export default function NotFound() {
  return (
    <section className="relative -mt-[78px] flex min-h-[86vh] items-center overflow-hidden bg-ink-950 pb-20 pt-[calc(78px+40px)] text-white">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(90%_70%_at_50%_0%,rgba(232,131,78,0.3),transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_85%_90%,rgba(242,167,121,0.22),transparent_65%)]" />
        <div className="absolute inset-0 grid-lines opacity-[0.15] [mask-image:radial-gradient(ellipse_at_50%_40%,#000_20%,transparent_75%)]" />
        <div className="noise" />
      </div>

      <div className="container-x relative">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-display text-[72px] font-semibold leading-none tracking-[-0.04em] text-white/10 sm:text-[110px]">
            404
          </p>
          <h1 className="mt-2 font-display text-[1.9rem] font-semibold leading-tight tracking-[-0.03em] sm:text-[2.5rem]">
            This page took a different route.
          </h1>
          <p className="mx-auto mt-4 max-w-md text-[14px] leading-relaxed text-mist-400">
            The URL you followed does not exist — it may have moved, or the link may be outdated. Here are the
            places people usually want next.
          </p>

          <div className="mt-8 grid gap-2.5 sm:grid-cols-3">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="group rounded-2xl border border-white/[0.1] bg-white/[0.03] p-4 text-left transition-colors hover:border-white/25 hover:bg-white/[0.06]"
              >
                <l.icon size={16} className="text-cyan-300" />
                <p className="mt-2.5 text-[13px] font-semibold text-white">{l.label}</p>
                <p className="mt-0.5 text-[11px] text-mist-400">{l.note}</p>
              </Link>
            ))}
          </div>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/" className="btn-primary group text-[13px]">
              <span className="relative z-10 inline-flex items-center gap-2">
                <ArrowLeft size={14} className="transition-transform group-hover:-translate-x-1" /> Back to home
              </span>
            </Link>
            <Link href="/contact" className="btn-ghost-dark text-[13px]">
              Report a broken link
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
