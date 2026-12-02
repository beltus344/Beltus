import Link from 'next/link';
import { ArrowRight, Compass, Layers, LineChart, Puzzle, Rocket } from 'lucide-react';
import PageHero from '@/components/sections/PageHero';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import ServiceCard from '@/components/cards/ServiceCard';
import Process from '@/components/sections/Process';
import CtaBand from '@/components/sections/CtaBand';
import Faq from '@/components/sections/Faq';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema, serviceSchema } from '@/lib/seo';
import { services } from '@/data/services';
import { faqs } from '@/data/content';

export const metadata = buildMetadata({
  title: 'Services — Web Development, SEO, Digital Marketing, SaaS',
  description:
    'Explore Beltus services: web design & development, SEO and search optimization, digital marketing, lead generation, and SaaS / custom software development for businesses in India.',
  path: '/services',
});

const engagementTypes = [
  {
    icon: Rocket,
    title: 'Project build',
    body: 'A defined scope with a start and end date — website, platform or application delivered in stages.',
    points: ['Fixed deliverables', 'Staged milestones', 'Launch handover'],
  },
  {
    icon: LineChart,
    title: 'Growth retainer',
    body: 'Ongoing SEO, content and campaign work measured against traffic and enquiry quality.',
    points: ['Monthly roadmap', 'Reporting cadence', 'Continuous testing'],
  },
  {
    icon: Puzzle,
    title: 'Audit & advisory',
    body: 'A focused review of an existing site or funnel, with a prioritised list of what to fix first.',
    points: ['Technical audit', 'SEO review', 'Conversion analysis'],
  },
];

export default function ServicesPage() {
  return (
    <>
      <JsonLd
        data={[
          ...services.map((s) =>
            serviceSchema({
              name: s.title,
              description: s.summary,
              path: `/services/${s.slug}`,
            })
          ),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Services', path: '/services' },
          ]),
        ]}
      />

      <PageHero
        eyebrow="Services"
        title="Design, engineering and growth under one roof."
        description="Five practices that work as one system. Choose the piece you need now — or bring us the whole outcome and we will sequence it."
        breadcrumbs={[{ name: 'Services', path: '/services', current: true }]}
        size="lg"
      >
        <div className="mt-8 flex flex-wrap gap-2">
          {services.map((s) => (
            <Link
              key={s.slug}
              href={`/services/${s.slug}`}
              className="rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-[11.5px] font-medium text-mist-200 transition-colors hover:border-white/30 hover:text-white"
            >
              {s.shortTitle}
            </Link>
          ))}
        </div>
      </PageHero>

      <section className="section bg-white">
        <div className="container-x">
          <SectionHeading
            eyebrow="Core practices"
            title="Pick a starting point"
            description="Every service is documented with what is included, how the engagement runs and what you receive at the end."
            align="center"
          />
          <StaggerGroup className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" stagger={0.07}>
            {services.map((service, index) => (
              <StaggerItem key={service.slug} className="h-full">
                <ServiceCard service={service} index={index} />
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </section>

      <section className="section bg-mist-50">
        <div className="container-x">
          <SectionHeading
            eyebrow="Ways to engage"
            title="Three shapes of engagement"
            description="Depending on where you are — starting fresh, growing, or fixing something that is not working."
          />
          <StaggerGroup className="mt-10 grid gap-4 sm:grid-cols-3">
            {engagementTypes.map((e) => (
              <StaggerItem key={e.title} className="h-full">
                <div className="h-full rounded-3xl border border-ink-900/[0.07] bg-white p-6">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-electric-500/12 to-violet-500/12 text-electric-600 ring-1 ring-inset ring-electric-500/15">
                    <e.icon size={19} strokeWidth={1.8} />
                  </span>
                  <h3 className="mt-4 font-display text-[17px] font-semibold text-ink-900">{e.title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-mist-500">{e.body}</p>
                  <ul className="mt-4 space-y-1.5">
                    {e.points.map((p) => (
                      <li key={p} className="flex items-center gap-2 text-[12px] text-ink-900/75">
                        <span className="h-1 w-1 rounded-full bg-electric-500" /> {p}
                      </li>
                    ))}
                  </ul>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </section>

      <Process />
      <Faq items={faqs.slice(0, 6)} />
      <CtaBand />
    </>
  );
}
