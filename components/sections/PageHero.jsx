import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import Reveal from '@/components/animations/Reveal';
import NetworkCanvas from '@/components/animations/NetworkCanvas';
import ExpandableHeroDescription from '@/components/sections/ExpandableHeroDescription';

/**
 * Inner-page hero. Shares the home hero's visual language at a smaller scale.
 */
export default function PageHero({
  eyebrow,
  title,
  description,
  collapsibleDescription = false,
  breadcrumbs = [],
  children,
  align = 'left',
  size = 'md',
}) {
  return (
    <section className="relative -mt-[78px] overflow-hidden bg-ink-950 pb-16 pt-[calc(78px+64px)] text-white sm:pb-20 sm:pt-[calc(78px+80px)]">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(110%_75%_at_50%_-15%,rgba(232,131,78,0.3),transparent_62%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(70%_55%_at_88%_10%,rgba(242,167,121,0.22),transparent_65%)]" />
        <div className="absolute inset-0 grid-lines opacity-[0.16] [mask-image:radial-gradient(ellipse_at_50%_30%,#000_20%,transparent_78%)]" />
        <div className="noise" />
      </div>
      <NetworkCanvas className="pointer-events-none absolute inset-0 h-full w-full opacity-40" maxNodes={44} />

      <div className="container-x relative">
        {breadcrumbs.length ? (
          <nav aria-label="Breadcrumb" className="mb-6">
            <ol className="flex flex-wrap items-center gap-1 text-[11.5px] text-mist-400">
              <li>
                <Link href="/" className="transition-colors hover:text-white">
                  Home
                </Link>
              </li>
              {breadcrumbs.map((b) => (
                <li key={b.path} className="flex items-center gap-1">
                  <ChevronRight size={12} className="text-mist-600" />
                  {b.current ? (
                    <span aria-current="page" className="text-mist-200">
                      {b.name}
                    </span>
                  ) : (
                    <Link href={b.path} className="transition-colors hover:text-white">
                      {b.name}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        ) : null}

        <div className={align === 'center' ? 'mx-auto max-w-3xl text-center' : 'max-w-3xl'}>
          {eyebrow ? (
            <Reveal>
              <span className="eyebrow eyebrow-dark">{eyebrow}</span>
            </Reveal>
          ) : null}
          <Reveal delay={0.06}>
            <h1
              className={`mt-5 font-display font-semibold leading-[1.06] tracking-[-0.035em] text-white ${
                size === 'lg'
                  ? 'text-[2.4rem] sm:text-[3.1rem] lg:text-[3.6rem]'
                  : 'text-[2.1rem] sm:text-[2.7rem] lg:text-[3.05rem]'
              }`}
            >
              {title}
            </h1>
          </Reveal>
          {description ? (
            <Reveal delay={0.12}>
              {collapsibleDescription ? (
                <ExpandableHeroDescription>{description}</ExpandableHeroDescription>
              ) : (
                <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-mist-300 sm:text-[16.5px]">
                  {description}
                </p>
              )}
            </Reveal>
          ) : null}
          {children ? <Reveal delay={0.18}>{children}</Reveal> : null}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-white to-transparent" aria-hidden="true" />
    </section>
  );
}
