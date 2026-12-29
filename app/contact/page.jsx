import OfficeMap from '@/components/privacy/OfficeMap';
import Link from 'next/link';
import { ArrowUpRight, Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import PublicHero from '@/components/sections/PublicHero';
import styles from '@/components/sections/PublicHero.module.css';
import ContactForm from '@/components/forms/ContactForm';
import Reveal from '@/components/animations/Reveal';
import Faq from '@/components/sections/Faq';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema, localBusinessSchema, faqSchema } from '@/lib/seo';
import { site, whatsappHref } from '@/data/site';
import { faqs } from '@/data/content';

export const metadata = buildMetadata({
  title: 'Contact Beltus — Kolkata Web Development & Digital Agency',
  description: `Contact Beltus at ${site.address.building}, ${site.address.city} ${site.address.postalCode}. Call ${site.phoneDisplay} or send a project enquiry.`,
  path: '/contact',
});

const contactFaqs = faqs.slice(0, 4);

export default function ContactPage() {
  return (
    <>
      <JsonLd
        data={[
          localBusinessSchema(),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Contact', path: '/contact' },
          ]),
          faqSchema(contactFaqs),
        ]}
      />

      <PublicHero
        eyebrow="Contact"
        title="Let's talk about what you need built."
        description="Send a short brief, call during office hours, or message us on WhatsApp. Every enquiry gets a reply within one working day."
        breadcrumbs={[{ name: 'Contact', path: '/contact', current: true }]}
        accentWords={2}
        visual={
          <div className={styles.formCard}>
            <ContactForm />
          </div>
        }
      >
        <div className={styles.reach}>
          <a href={`tel:${site.phoneHref}`}>
            <span><Phone size={20} /></span> {site.phoneDisplay} <ArrowUpRight size={19} />
          </a>
          <a href={`mailto:${site.email}`}>
            <span><Mail size={20} /></span> {site.email} <ArrowUpRight size={19} />
          </a>
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
            <span><MessageCircle size={20} /></span> WhatsApp <ArrowUpRight size={19} />
          </a>
        </div>
      </PublicHero>

      <section className={styles.contact}>
        <div className="container-x">
          <div className={styles.visit}>
            <Reveal direction="left">
              <div className={styles.address}>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
                  Reach us
                </p>
                <ul className="mt-4 space-y-4">
                  <li className="flex items-start gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-cyan-300">
                      <MapPin size={15} />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-semibold text-white">Office</p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-400">
                        {site.legalName}<br />
                        {site.address.street},<br />
                        {site.address.city} {site.address.postalCode},<br />
                        {site.address.region}, {site.address.country}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-cyan-300">
                      <Phone size={15} />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-semibold text-white">Phone / WhatsApp</p>
                      <a
                        href={`tel:${site.phoneHref}`}
                        className="mt-0.5 block text-[12.5px] text-mist-400 transition-colors hover:text-white"
                      >
                        {site.phoneDisplay}
                      </a>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-cyan-300">
                      <Mail size={15} />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-semibold text-white">Email</p>
                      <a
                        href={`mailto:${site.email}`}
                        className="mt-0.5 block text-[12.5px] text-mist-400 transition-colors hover:text-white"
                      >
                        {site.email}
                      </a>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-cyan-300">
                      <Clock size={15} />
                    </span>
                    <div>
                      <p className="text-[12.5px] font-semibold text-white">Office hours</p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-400">
                        Monday – Saturday: 10:30 AM – 7:00 PM
                        <br />
                        Sunday: Closed
                      </p>
                    </div>
                  </li>
                </ul>
              </div>
            </Reveal>

            <div className="self-start overflow-hidden rounded-3xl border border-ink-900/[0.08] bg-white">
              <OfficeMap />
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <p className="text-[11.5px] text-mist-500">
                  {site.address.building}, {site.address.city} {site.address.postalCode}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address.mapQuery)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-[11.5px] font-semibold text-electric-600 hover:text-electric-700"
                >
                  Open in Maps →
                </a>
              </div>
            </div>

            <Reveal direction="left" delay={0.12}>
              <div className="rounded-3xl border border-ink-900/[0.08] bg-mist-50 p-5">
                <p className="text-[12.5px] font-semibold text-ink-900">Prefer to talk first?</p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-mist-500">
                  Call during office hours and you will speak to someone who understands the work — not a
                  call centre.
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <a
                    href={`tel:${site.phoneHref}`}
                    className="rounded-full bg-ink-950 px-4 py-2 text-[12px] font-semibold text-white"
                  >
                    Call now
                  </a>
                  <Link
                    href="/services"
                    className="rounded-full border border-ink-900/15 px-4 py-2 text-[12px] font-semibold text-ink-900"
                  >
                    Browse services
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      <Faq
        items={contactFaqs}
        title="Before you send that message"
        description="A few answers that save a round trip."
        eyebrow="FAQ"
      />
    </>
  );
}
