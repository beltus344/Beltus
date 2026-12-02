import Link from 'next/link';
import { ArrowRight, Briefcase, Clock, MapPin, Send } from 'lucide-react';
import PageHero from '@/components/sections/PageHero';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';
import { site } from '@/data/site';

export const metadata = buildMetadata({
  title: 'Careers at Beltus — Open Roles in Kolkata',
  description:
    'Beltus is hiring in Kolkata: Web Designer & Web Developer, Telecallers & Sales Marketing Executives, and Digital Marketing Executives. Send your CV to contact.beltuz@gmail.com.',
  path: '/careers',
});

// Roles exactly as currently advertised on beltuz.com. No salary or benefit claims added.
const roles = site.hiring.roles.map((title, i) => ({
  id: i + 1,
  title,
  type: 'Full-time',
  location: 'Kolkata, West Bengal (on-site)',
  summary:
    i === 0
      ? 'Design and build responsive websites and interfaces — from layout and typography to front-end implementation and QA across devices.'
      : i === 1
        ? 'Speak with prospective clients, qualify enquiries and support the sales pipeline for web, SEO and software projects.'
        : 'Plan and execute campaigns across search, social and email — creative, scheduling, reporting and optimisation.',
  skills:
    i === 0
      ? ['HTML, CSS and modern JavaScript', 'Responsive layout and design systems', 'Attention to typography and detail', 'Portfolio of work you can walk us through']
      : i === 1
        ? ['Clear spoken and written communication', 'Comfort with calls and follow-ups', 'Organised pipeline tracking', 'Bengali / Hindi / English helpful']
        : ['Search and social campaign fundamentals', 'Content and copy judgement', 'Analytics literacy (GA4 basics)', 'Reporting and optimisation habits'],
}));

const culture = [
  { k: 'Small team, real ownership', v: 'You work on live projects with direct input into decisions, not a single slice of a giant pipeline.' },
  { k: 'Learning by building', v: 'Exposure across design, development and growth work if you want it.' },
  { k: 'Kolkata, on-site', v: 'Office hours Monday–Saturday, 10:30 AM – 7:00 PM, at our M.M Feeder Road office.' },
  { k: 'Straight feedback', v: 'Reviews happen in the work, not once a year.' },
];

export default function CareersPage() {
  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Careers', path: '/careers' },
          ]),
          ...roles.map((r) => ({
            '@context': 'https://schema.org',
            '@type': 'JobPosting',
            title: r.title,
            description: r.summary,
            employmentType: 'FULL_TIME',
            hiringOrganization: { '@type': 'Organization', name: site.name, sameAs: site.url },
            jobLocation: {
              '@type': 'Place',
              address: {
                '@type': 'PostalAddress',
                streetAddress: site.address.street,
                addressLocality: site.address.city,
                addressRegion: site.address.region,
                postalCode: site.address.postalCode,
                addressCountry: site.address.countryCode,
              },
            },
          })),
        ]}
      />

      <PageHero
        eyebrow="Careers"
        title="Build real products with a small, senior team."
        description="Beltus is hiring in Kolkata across design, development, sales and digital marketing. If you would rather ship work you can point to than sit in a large queue, we should talk."
        breadcrumbs={[{ name: 'Careers', path: '/careers', current: true }]}
        size="lg"
      >
        <div className="mt-7">
          <a href={`mailto:${site.email}?subject=Application`} className="btn-primary group text-[13.5px]">
            <span className="relative z-10 inline-flex items-center gap-2">
              Send your CV
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
            </span>
          </a>
        </div>
      </PageHero>

      <section className="section bg-white">
        <div className="container-x">
          <SectionHeading
            eyebrow="Open roles"
            title="Current openings"
            description="These are the roles currently advertised by Beltus. Details are deliberately general — write to us and we will share the specifics for the role you are interested in."
          />

          <div className="mt-10 space-y-4">
            {roles.map((role, i) => (
              <Reveal key={role.id} delay={i * 0.06}>
                <div className="group rounded-3xl border border-ink-900/[0.07] bg-white p-6 transition-all duration-400 hover:border-ink-900/[0.14] hover:shadow-lift sm:p-7">
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                    <div className="max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-electric-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-electric-700">
                          <Briefcase size={10} /> {role.type}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist-100 px-2.5 py-1 text-[10px] font-medium text-mist-600">
                          <MapPin size={10} /> {role.location}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-mist-100 px-2.5 py-1 text-[10px] font-medium text-mist-600">
                          <Clock size={10} /> 10:30 AM – 7:00 PM
                        </span>
                      </div>
                      <h3 className="mt-3 font-display text-[19px] font-semibold text-ink-900">{role.title}</h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-mist-500">{role.summary}</p>
                      <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
                        {role.skills.map((s) => (
                          <li key={s} className="flex items-start gap-2 text-[12px] text-ink-900/75">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-electric-500" />
                            {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <a
                      href={`mailto:${site.email}?subject=${encodeURIComponent(`Application — ${role.title}`)}`}
                      className="inline-flex shrink-0 items-center gap-2 rounded-full bg-ink-950 px-5 py-3 text-[12.5px] font-semibold text-white transition-transform duration-300 hover:-translate-y-0.5"
                    >
                      <Send size={13} /> Apply by email
                    </a>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section bg-mist-50">
        <div className="container-x">
          <SectionHeading
            eyebrow="Working here"
            title="What to expect"
            description="No ping-pong tables or invented perks. An honest picture of the working environment."
          />
          <StaggerGroup className="mt-10 grid gap-4 sm:grid-cols-2">
            {culture.map((c) => (
              <StaggerItem key={c.k} className="h-full">
                <div className="h-full rounded-2xl border border-ink-900/[0.07] bg-white p-5">
                  <p className="text-[13px] font-semibold text-ink-900">{c.k}</p>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-500">{c.v}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>

          <div className="mt-10 rounded-3xl border border-ink-900/[0.07] bg-white p-6 sm:p-8">
            <h3 className="font-display text-[18px] font-semibold text-ink-900">How to apply</h3>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-mist-500">
              Email your CV (and a portfolio or links to work, if you have them) to{' '}
              <a href={`mailto:${site.email}`} className="font-semibold text-ink-900 underline decoration-dotted">
                {site.email}
              </a>{' '}
              with the role name in the subject line. You can also call {site.phoneDisplay} during office
              hours. Shortlisted candidates are contacted for a conversation about the role and your work.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <a href={`mailto:${site.email}`} className="btn-primary text-[12.5px]">
                <span className="relative z-10">Email {site.email}</span>
              </a>
              <Link href="/about" className="btn-ghost-light text-[12.5px]">
                About Beltus
              </Link>
            </div>
          </div>
        </div>
      </section>

      <CtaBand
        title="Not seeing your role?"
        description="We are always interested in people who can build and grow things. Send a note about what you do."
        primaryLabel="Contact us"
      />
    </>
  );
}
