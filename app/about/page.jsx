import Kolkata from '@/components/sections/Kolkata';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, ArrowUpRight, Compass, Flag, Rocket, Target } from 'lucide-react';
import PublicHero from '@/components/sections/PublicHero';
import styles from '@/components/sections/PublicHero.module.css';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import Process from '@/components/sections/Process';
import WhyChoose from '@/components/sections/WhyChoose';
import CtaBand from '@/components/sections/CtaBand';
import Faq from '@/components/sections/Faq';
import JsonLd from '@/components/seo/JsonLd';
import Icon from '@/components/ui/Icon';
import { buildMetadata, breadcrumbSchema, organizationSchema } from '@/lib/seo';
import { values, commitments } from '@/data/content';
import { site } from '@/data/site';

export const metadata = buildMetadata({
  title: 'About Beltus — A Kolkata IT Solutions & Digital Transformation Company',
  description:
    'Beltus is a Kolkata-based IT solutions company helping startups, businesses and institutions build websites, software and digital growth programmes. Learn about our story, values and approach.',
  path: '/about',
});

const pillars = [
  {
    icon: Target,
    label: 'Mission',
    body: 'To empower businesses to embrace the digital age, unlock new possibilities and achieve sustainable growth — bridging the gap between analog limitations and digital potential.',
  },
  {
    icon: Compass,
    label: 'Vision',
    body: 'To be the partner businesses call first when an idea needs to become a working digital product — trusted for judgement as much as for delivery.',
  },
  {
    icon: Rocket,
    label: 'Approach',
    body: 'Understand the objective, define the architecture, design the experience, then build and measure. Short feedback loops over long silent stretches.',
  },
  {
    icon: Flag,
    label: 'Commitment',
    body: 'Written scope, honest timelines, transparent reporting and full ownership handover of code, domain, hosting and analytics.',
  },
];

const timeline = [
  {
    year: 'The beginning',
    title: 'A studio built around client outcomes',
    body: 'Beltus began as a web design and development practice in Kolkata, working with local businesses that needed more than a template — sites that could actually be found, used and updated.',
  },
  {
    year: 'Growing scope',
    title: 'From websites to systems',
    body: 'As clients asked for portals, booking flows and internal tools, the practice expanded into custom software and SaaS builds — school, hospital, hotel and billing applications.',
  },
  {
    year: 'One integrated team',
    title: 'Design, engineering and growth together',
    body: 'SEO, digital marketing and lead generation were brought in-house so the site that shipped was already structured to rank and convert.',
  },
  {
    year: 'Today',
    title: 'A full-service digital partner',
    body: 'Beltus works across web design & development, SEO, digital marketing, lead generation and custom software — with a single accountable team from first brief to post-launch iteration.',
  },
];

export default function AboutPage() {
  return (
    <>
      <JsonLd
        data={[
          organizationSchema(),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'About', path: '/about' },
          ]),
        ]}
      />

      <PublicHero
        eyebrow="About Beltus"
        title="We build the digital infrastructure your business grows into."
        description="Beltus is an IT solutions and digital transformation company based in Kolkata, West Bengal. We design, build and grow the websites, software and search presence that businesses rely on every day."
        breadcrumbs={[{ name: 'About', path: '/about', current: true }]}
        accentWords={3}
        visual={<Kolkata />}
      >
        <div className={styles.actions}>
          <Link href="/contact" className={styles.primary}>
            <span className="relative z-10 inline-flex items-center gap-2">
              Start a conversation
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
          <Link href="/services" className={styles.secondary}>
            See our services
          </Link>
        </div>
      </PublicHero>

      {/* Story */}
      <section className="section relative overflow-hidden bg-white !pt-16 sm:!pt-20">
        <div
          className="pointer-events-none absolute inset-0 grid-lines-light opacity-60 [mask-image:radial-gradient(ellipse_at_20%_10%,#000_10%,transparent_65%)]"
          aria-hidden="true"
        />
        <div className="container-x relative">
          <div className="grid gap-12 lg:grid-cols-[1fr_0.85fr] lg:gap-16">
            <div>
              <SectionHeading
                eyebrow="Our story"
                title="Where ideas are taken seriously — and shipped."
                description="Beltus exists because good ideas often stall between ambition and execution. We close that gap with a small, senior team that can move from strategy to interface to code without handing your project between departments."
              />
              <div className="mt-6 space-y-4 text-[14.5px] leading-relaxed text-mist-500">
                <p>
                  We do not believe every business needs a rebuild, and we say so when a targeted fix is
                  the better answer. When a rebuild is right, we scope it in stages so you can see progress
                  and adjust priorities before the budget is spent.
                </p>
                <p>
                  Our clients include startups finding their first audience, established businesses
                  replacing outdated sites, and institutions moving from spreadsheets to systems their teams
                  actually use — schools, clinics, hotels and service organisations.
                </p>
                <p>
                  Everything we publish about ourselves is verifiable. We do not display client logos,
                  ratings or performance claims we cannot substantiate — that restraint is part of how we
                  work.
                </p>
              </div>
              <section
                aria-labelledby="about-ccnp-title"
                className="mt-8 flex flex-col items-start gap-4 rounded-[26px] border border-electric-500/20 bg-gradient-to-br from-ink-900 to-ink-950 p-5 text-white min-[400px]:flex-row sm:p-6"
              >
                <Image
                  src="/ciscologo.jpg"
                  alt="Cisco logo"
                  width={88}
                  height={88}
                  className="h-[72px] w-[72px] shrink-0 rounded-2xl object-contain ring-1 ring-white/15 sm:h-[88px] sm:w-[88px]"
                />
                <div className="min-w-0">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-electric-200">Team credential</p>
                  <h3 id="about-ccnp-title" className="mt-2 font-display text-xl font-semibold leading-tight">
                    Cisco Certified Network Professional (CCNP)
                  </h3>
                  <a
                    href="https://www.cisco.com/site/us/en/learn/training-certifications/certifications/professional/index.html"
                    className="mt-3 inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-mist-200 underline underline-offset-4 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-electric-300"
                  >
                    About the CCNP credential <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                </div>
              </section>
            </div>

            <Reveal direction="left">
              <div className="relative overflow-hidden rounded-[26px] border border-ink-900/[0.08] bg-mist-50 p-6 sm:p-7">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-electric-600">
                  Company facts
                </p>
                <dl className="mt-5 space-y-4">
                  {[
                    { k: 'Company', v: site.name },
                    { k: 'Based in', v: 'Kolkata, West Bengal, India' },
                    { k: 'Registered address', v: site.address.full },
                    { k: 'Services', v: 'Web design & development · SEO · Digital marketing · Lead generation · SaaS & custom software' },
                    { k: 'Office hours', v: 'Monday–Saturday, 10:30 AM – 7:00 PM (Sunday closed)' },
                    { k: 'Contact', v: `${site.email} · ${site.phoneDisplay}` },
                  ].map((row) => (
                    <div key={row.k} className="border-b border-ink-900/[0.06] pb-3.5 last:border-0 last:pb-0">
                      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-400">
                        {row.k}
                      </dt>
                      <dd className="mt-1 text-[13px] leading-relaxed text-ink-900/85">{row.v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Mission / vision / approach / commitment */}
      <section className="section relative overflow-hidden bg-mist-50">
        <div className="container-x relative">
          <SectionHeading
            eyebrow="What guides us"
            title="Mission, vision and the way we actually operate"
            description="Statements are easy. These are the ones we hold ourselves to in project decisions."
            align="center"
          />
          <StaggerGroup className="mt-12 grid gap-4 sm:grid-cols-2" stagger={0.08}>
            {pillars.map((p) => (
              <StaggerItem key={p.label} className="h-full">
                <div className="group h-full rounded-3xl border border-ink-900/[0.07] bg-white p-6 transition-all duration-400 hover:-translate-y-1 hover:border-ink-900/[0.14] hover:shadow-lift sm:p-7">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-electric-500/12 to-violet-500/12 text-electric-600 ring-1 ring-inset ring-electric-500/15 transition-transform duration-400 group-hover:-translate-y-1">
                    <p.icon size={19} strokeWidth={1.8} />
                  </span>
                  <h3 className="mt-4 font-display text-[17px] font-semibold text-ink-900">{p.label}</h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-mist-500">{p.body}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </section>

      {/* Values */}
      <section className="section relative overflow-hidden bg-white">
        <div className="container-x relative">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <SectionHeading
                eyebrow="Core values"
                title="Five values that shape our decisions"
                description="These come from how Beltus describes itself today — inclusivity, integrity, adaptability, excellence and sustainability."
              />
            </div>
            <StaggerGroup className="space-y-3">
              {values.map((v, i) => (
                <StaggerItem key={v.title}>
                  <div className="group flex items-start gap-4 rounded-2xl border border-ink-900/[0.07] bg-white p-5 transition-all duration-400 hover:border-ink-900/[0.14] hover:shadow-lift">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mist-50 text-electric-600 ring-1 ring-inset ring-ink-900/[0.06]">
                      <Icon name={v.icon} size={18} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-[14.5px] font-semibold text-ink-900">{v.title}</h3>
                        <span className="text-[10px] font-semibold tracking-[0.14em] text-mist-300">
                          0{i + 1}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-mist-500">{v.body}</p>
                    </div>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </div>
      </section>

      {/* Timeline */}
      <section className="section relative overflow-hidden bg-ink-950 text-white">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-0 grid-lines opacity-[0.12]" />
          <div className="absolute inset-0 bg-[radial-gradient(80%_60%_at_20%_0%,rgba(232,131,78,0.22),transparent_60%)]" />
        </div>
        <div className="container-x relative">
          <SectionHeading
            eyebrow="How we got here"
            title="A practice that grew by following the work"
            description="No invented milestones or award badges — just the shape of the journey from web design studio to full-service digital partner."
            theme="dark"
            align="center"
          />
          <div className="relative mx-auto mt-12 max-w-3xl">
            <div className="absolute left-[15px] top-2 h-[calc(100%-1rem)] w-px bg-gradient-to-b from-electric-500/60 via-violet-500/30 to-transparent sm:left-1/2" aria-hidden="true" />
            <div className="space-y-8">
              {timeline.map((item, i) => (
                <Reveal key={item.title} delay={i * 0.05}>
                  <div className="relative pl-11 sm:pl-0">
                    <span
                      className={`absolute left-0 top-1.5 inline-flex h-[31px] w-[31px] items-center justify-center rounded-full border border-white/15 bg-ink-950 text-[10px] font-semibold text-cyan-300 sm:left-1/2 sm:-translate-x-1/2`}
                    >
                      0{i + 1}
                    </span>
                    <div className={`sm:w-[calc(50%-2.5rem)] ${i % 2 === 0 ? 'sm:mr-auto sm:text-right' : 'sm:ml-auto'}`}>
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
                        {item.year}
                      </p>
                      <h3 className="mt-1.5 font-display text-[16.5px] font-semibold text-white">{item.title}</h3>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-mist-400">{item.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      <WhyChoose />
      <Process />

      {/* Team note */}
      <section className="section bg-mist-50">
        <div className="container-x">
          <div className="mx-auto max-w-3xl rounded-3xl border border-ink-900/[0.07] bg-white p-7 text-center sm:p-9">
            <span className="eyebrow eyebrow-light">Our team</span>
            <h2 className="mt-4 font-display text-[22px] font-semibold text-ink-900 sm:text-[26px]">
              A small, senior team — and we keep it that way on purpose
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-[13.5px] leading-relaxed text-mist-500">
              Beltus does not publish individual team profiles or headcount claims, because we would rather
              you judge us by the work and the conversation. When you engage us you work directly with the
              designers and developers delivering the project — not a layer of account managers.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {commitments.map((c) => (
                <div key={c.title} className="rounded-2xl bg-mist-50 px-3.5 py-3 text-left">
                  <p className="text-[12px] font-semibold text-ink-900">{c.title}</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-mist-500">{c.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <Faq
        title="Questions about working with Beltus"
        description="Practical answers on engagement, pricing and support."
        eyebrow="FAQ"
      />

      <CtaBand
        title="Let's talk about what you're building."
        description="Share the objective and any constraints. We will tell you what is realistic, what it takes and where to start."
      />
    </>
  );
}
