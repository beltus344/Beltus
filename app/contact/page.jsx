import Link from 'next/link';
import { Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import PageHero from '@/components/sections/PageHero';
import ContactForm from '@/components/forms/ContactForm';
import Reveal from '@/components/animations/Reveal';
import Faq from '@/components/sections/Faq';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema, localBusinessSchema, faqSchema } from '@/lib/seo';
import { mapEmbedSrc, site, whatsappHref } from '@/data/site';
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

      <PageHero
        eyebrow="Contact"
        title="Let's talk about what you need built."
        description="Send a short brief, call during office hours, or message us on WhatsApp. Every enquiry gets a reply within one working day."
        breadcrumbs={[{ name: 'Contact', path: '/contact', current: true }]}
        size="lg"
      >
        <div className="mt-7 flex flex-wrap gap-2.5">
          <a
            href={`tel:${site.phoneHref}`}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2.5 text-[12.5px] font-medium text-white transition-colors hover:border-white/35"
          >
            <Phone size={14} className="text-cyan-300" /> {site.phoneDisplay}
          </a>
          <a
            href={`mailto:${site.email}`}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2.5 text-[12.5px] font-medium text-white transition-colors hover:border-white/35"
          >
            <Mail size={14} className="text-cyan-300" /> {site.email}
          </a>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-[12.5px] font-semibold text-white transition-transform hover:-translate-y-0.5"
          >
            <MessageCircle size={14} /> WhatsApp
          </a>
        </div>
      </PageHero>

      <section className="section bg-white pt-14">
        <div className="container-x">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            {/* form */}
            <Reveal>
              <div className="rounded-3xl border border-ink-900/[0.08] bg-white p-6 shadow-[0_40px_90px_-60px_rgba(6,12,28,0.45)] sm:p-8">
                <ContactForm />
              </div>
            </Reveal>

            {/* details */}
            <div className="space-y-4">
              <Reveal direction="left">
                <div className="overflow-hidden rounded-3xl bg-ink-950 p-6 text-white">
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

              {/* map */}
              <Reveal direction="left" delay={0.08}>
                <div className="overflow-hidden rounded-3xl border border-ink-900/[0.08] bg-white">
                  <iframe
                    title="Beltus office location on Google Maps"
                    src={mapEmbedSrc}
                    width="100%"
                    height="260"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    style={{ border: 0 }}
                    allowFullScreen
                  />
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <p className="text-[11.5px] text-mist-500">
                      {site.address.building}, {site.address.city} {site.address.postalCode}
                    </p>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(site.address.mapQuery)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11.5px] font-semibold text-electric-600 hover:text-electric-700"
                    >
                      Open in Maps →
                    </a>
                  </div>
                </div>
              </Reveal>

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
