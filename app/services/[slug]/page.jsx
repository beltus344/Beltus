import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Check } from 'lucide-react';
import PageHero from '@/components/sections/PageHero';
import ServiceDetail from '@/components/sections/ServiceDetail';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import CtaBand from '@/components/sections/CtaBand';
import Faq from '@/components/sections/Faq';
import JsonLd from '@/components/seo/JsonLd';
import WebShowcase from '@/components/sections/WebShowcase';
import FunnelDemo from '@/components/sections/FunnelDemo';
import SaasShowcase from '@/components/sections/SaasShowcase';
import SeoShowcase from '@/components/sections/SeoShowcase';
import MarketingShowcase from '@/components/sections/MarketingShowcase';
import { services, serviceBySlug, getRelatedServices } from '@/data/services';
import { faqs } from '@/data/content';
import { buildMetadata, breadcrumbSchema, serviceSchema, faqSchema } from '@/lib/seo';

export function generateStaticParams() {
  return services.map((service) => ({ slug: service.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const service = serviceBySlug(slug);
  if (!service) {
    return buildMetadata({
      title: 'Service not found',
      description: 'The requested service could not be found.',
      path: '/services',
      noIndex: true,
    });
  }
  return buildMetadata({
    title: service.metaTitle ?? `${service.title} in Kolkata`,
    description: service.metaDescription ?? service.summary,
    path: `/services/${service.slug}`,
    keywords: service.highlights.map((h) => h.label),
  });
}

function ServiceExtras({ slug }) {
  if (slug === 'web-design-development') return <WebShowcase />;
  if (slug === 'seo') return <SeoShowcase />;
  if (slug === 'digital-marketing') return <MarketingShowcase />;
  if (slug === 'lead-generation') return <FunnelDemo />;
  if (slug === 'custom-software') return <SaasShowcase />;
  return null;
}

export default async function ServicePage({ params }) {
  const { slug } = await params;
  const service = serviceBySlug(slug);
  if (!service) notFound();

  const related = getRelatedServices(slug);
  const serviceFaqs = faqs.slice(0, 5);

  return (
    <>
      <JsonLd
        data={[
          serviceSchema({
            name: service.title,
            description: service.summary,
            path: `/services/${service.slug}`,
          }),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Services', path: '/services' },
            { name: service.shortTitle, path: `/services/${service.slug}` },
          ]),
          faqSchema(serviceFaqs),
        ]}
      />

      <PageHero
        eyebrow={service.eyebrow}
        title={service.tagline}
        description={service.summary}
        collapsibleDescription={slug === 'custom-software'}
        breadcrumbs={[
          { name: 'Services', path: '/services' },
          { name: service.shortTitle, path: `/services/${service.slug}`, current: true },
        ]}
        size="lg"
      >
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link href="/contact" className="btn-primary group text-[13.5px]">
            <span className="relative z-10 inline-flex items-center gap-2">
              Get a free quote
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
          <a href="tel:+919477542637" className="btn-ghost-dark text-[13.5px]">
            Call +91 94775 42637
          </a>
        </div>
        <div className="mt-8 flex flex-wrap gap-1.5">
          {service.capabilities.map((c) => (
            <span
              key={c}
              className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-mist-300"
            >
              {c}
            </span>
          ))}
        </div>
      </PageHero>

      {/* intro */}
      <section className="section bg-white pb-0">
        <div className="container-x">
          <div className="grid gap-10 lg:grid-cols-[1fr_0.75fr] lg:gap-16">
            <div>
              <span className="eyebrow eyebrow-light">Overview</span>
              <h2 className="h2 mt-5 max-w-2xl text-ink-900">
                {service.overviewHeading ?? service.title}
              </h2>
              <p className="lead mt-4">{service.intro}</p>
            </div>
            <Reveal direction="left">
              <div className="rounded-3xl border border-ink-900/[0.07] bg-mist-50 p-6">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-electric-600">
                  At a glance
                </p>
                <ul className="mt-4 space-y-2.5">
                  {service.highlights.slice(0, 5).map((h) => (
                    <li key={h.label} className="flex items-start gap-2.5 text-[12.5px] text-ink-900/80">
                      <Check size={13} strokeWidth={3} className="mt-0.5 shrink-0 text-emerald-500" />
                      {h.label}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/contact"
                  className="mt-5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-electric-600 hover:text-electric-700"
                >
                  Discuss your requirement <ArrowRight size={13} />
                </Link>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      <ServiceDetail service={service} related={related}>
        <ServiceExtras slug={service.slug} />
      </ServiceDetail>

      <Faq items={serviceFaqs} title="Common questions about this service" eyebrow="FAQ" />
      <CtaBand
        title={`Ready to start with ${service.shortTitle.toLowerCase()}?`}
        description="Send a short brief and we will respond with a scope, a timeline and the questions we need answered."
      />
    </>
  );
}
