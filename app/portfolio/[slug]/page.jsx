import Link from 'next/link';
import { notFound } from 'next/navigation';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import PageHero from '@/components/sections/PageHero';
import ProjectVisual from '@/components/animations/ProjectVisual';
import Reveal from '@/components/animations/Reveal';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import { projects, projectBySlug } from '@/data/projects';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const project = projectBySlug(slug);
  if (!project) {
    return buildMetadata({
      title: 'Blueprint not found',
      description: 'The requested blueprint could not be found.',
      path: '/portfolio',
      noIndex: true,
    });
  }
  return buildMetadata({
    title: `${project.title} — Solution Blueprint`,
    description: project.summary,
    path: `/portfolio/${project.slug}`,
  });
}

export default async function ProjectPage({ params }) {
  const { slug } = await params;
  const project = projectBySlug(slug);
  if (!project) notFound();

  const others = projects.filter((p) => p.slug !== slug).slice(0, 3);

  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Portfolio', path: '/portfolio' },
            { name: project.title, path: `/portfolio/${project.slug}` },
          ]),
        ]}
      />

      <PageHero
        eyebrow={project.badge}
        title={project.title}
        description={project.summary}
        breadcrumbs={[
          { name: 'Portfolio', path: '/portfolio' },
          { name: project.title, path: `/portfolio/${project.slug}`, current: true },
        ]}
        size="lg"
      >
        <div className="mt-7 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-amber-200">
            Solution blueprint
          </span>
          <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10.5px] text-mist-300">
            {project.categoryLabel}
          </span>
          <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10.5px] text-mist-300">
            {project.year}
          </span>
        </div>
      </PageHero>

      <section className="section bg-white pb-0">
        <div className="container-x">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <Reveal>
              <div
                className={`overflow-hidden rounded-3xl border border-ink-900/[0.08] shadow-[0_40px_90px_-60px_rgba(6,12,28,0.5)] ${
                  project.image ? 'relative aspect-video bg-mist-100' : ''
                }`}
              >
                {project.image ? (
                  <Image
                    src={project.image}
                    alt={project.imageAlt || project.title}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 56vw"
                    className="object-contain"
                  />
                ) : (
                  <ProjectVisual kind={project.visual} accent={project.accent} className="h-[280px]" />
                )}
              </div>
            </Reveal>

            <div>
              <dl className="space-y-4">
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mist-400">
                    Typical challenge
                  </dt>
                  <dd className="mt-1.5 text-[13.5px] leading-relaxed text-ink-900/80">{project.problem}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mist-400">
                    Our approach
                  </dt>
                  <dd className="mt-1.5 text-[13.5px] leading-relaxed text-ink-900/80">{project.approach}</dd>
                </div>
                <div>
                  <dt className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-mist-400">
                    Technology
                  </dt>
                  <dd className="mt-2 flex flex-wrap gap-1.5">
                    {project.stack.map((t) => (
                      <span
                        key={t}
                        className="rounded-lg bg-mist-100 px-2 py-1 text-[11px] font-medium text-mist-600"
                      >
                        {t}
                      </span>
                    ))}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section className="section bg-white">
        <div className="container-x">
          <h2 className="h3 text-ink-900">Core modules</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {project.modules.map((m, i) => (
              <Reveal key={m} delay={i * 0.04}>
                <div className="flex items-start gap-2.5 rounded-2xl border border-ink-900/[0.07] bg-white p-4 transition-colors hover:border-ink-900/[0.14]">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                    <Check size={11} strokeWidth={3} />
                  </span>
                  <span className="text-[13px] text-ink-900/85">{m}</span>
                </div>
              </Reveal>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-ink-900/[0.07] pt-6">
            <Link
              href="/portfolio"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-900 hover:text-electric-600"
            >
              <ArrowLeft size={14} /> All Websites
            </Link>
            <Link href="/contact" className="btn-primary group text-[13px]">
              <span className="relative z-10 inline-flex items-center gap-2">
                Discuss this blueprint
                <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </div>
        </div>
      </section>

      <section className="section bg-mist-50">
        <div className="container-x">
          <h2 className="h3 text-ink-900">Related blueprints</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {others.map((o) => (
              <Link
                key={o.slug}
                href={`/portfolio/${o.slug}`}
                className="group overflow-hidden rounded-2xl border border-ink-900/[0.07] bg-white transition-all duration-400 hover:-translate-y-1 hover:shadow-lift"
              >
                {o.image ? (
                  <Image
                    src={o.image}
                    alt={o.imageAlt || o.title}
                    width={1672}
                    height={941}
                    sizes="(max-width: 640px) 100vw, 33vw"
                    className="h-[130px] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <ProjectVisual kind={o.visual} accent={o.accent} className="h-[130px]" />
                )}
                <div className="p-4">
                  <p className="text-[9.5px] uppercase tracking-[0.14em] text-mist-400">{o.categoryLabel}</p>
                  <p className="mt-1 text-[13px] font-semibold text-ink-900">{o.title}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
