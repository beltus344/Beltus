import Link from 'next/link';
import { Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import Logo from '@/components/ui/Logo';
import SocialLinks from '@/components/layout/SocialLinks';
import { CookieSettingsButton } from '@/components/privacy/CookieConsent';
import NewsletterForm from '@/components/forms/NewsletterForm';
import { legalLinks, footerQuickLinks, footerServiceLinks, site, whatsappHref } from '@/data/site';

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden bg-ink-950 text-mist-300">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 grid-lines opacity-[0.35]" />
        <div className="glow-blob left-[-10%] top-[-20%] h-[420px] w-[420px] bg-electric-600/25" />
        <div className="glow-blob right-[-5%] top-[10%] h-[360px] w-[360px] bg-violet-600/20" />
        <div className="noise" />
      </div>

      <div className="container-x relative">
        {/* Top CTA band */}
        <div className="flex flex-col gap-6 border-b border-white/10 py-12 md:flex-row md:items-center md:justify-between md:py-14">
          <div>
            <p className="eyebrow eyebrow-dark">Start a conversation</p>
            <h2 className="mt-4 max-w-lg font-display text-2xl font-semibold leading-tight text-white sm:text-[30px]">
              Have a project in mind? Let&apos;s build something that performs.
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[13.5px] font-semibold text-ink-950 transition-transform duration-300 hover:-translate-y-0.5"
            >
              Get a Free Quote
            </Link>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-3 text-[13.5px] font-semibold text-white transition-colors hover:border-white/35 hover:bg-white/[0.06]"
            >
              <MessageCircle size={15} /> WhatsApp us
            </a>
          </div>
        </div>

        {/* Columns */}
        <div className="grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-4">
            <Logo variant="light" />
            <p className="mt-5 max-w-sm text-[13.5px] leading-relaxed text-mist-400">
              {site.shortIntro}
            </p>

            <div className="mt-6 space-y-3 text-[13px]">
              <a href={`mailto:${site.email}`} className="flex items-start gap-2.5 transition-colors hover:text-white">
                <Mail size={15} className="mt-0.5 shrink-0 text-cyan-300" />
                {site.email}
              </a>
              <a href={`tel:${site.phoneHref}`} className="flex items-start gap-2.5 transition-colors hover:text-white">
                <Phone size={15} className="mt-0.5 shrink-0 text-cyan-300" />
                {site.phoneDisplay}
              </a>
              <p className="flex items-start gap-2.5">
                <MapPin size={15} className="mt-0.5 shrink-0 text-cyan-300" />
                <span>
                  {site.legalName}
                  <br />
                  {site.address.street},
                  <br />
                  {site.address.city} {site.address.postalCode}, {site.address.region}, {site.address.country}
                </span>
              </p>
              <p className="flex items-start gap-2.5">
                <Clock size={15} className="mt-0.5 shrink-0 text-cyan-300" />
                <span>
                  Mon – Sat: 10:30 AM – 7:00 PM
                  <br />
                  Sunday: Closed
                </span>
              </p>
            </div>
          </div>

          <div className="lg:col-span-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist-500">Company</h3>
            <ul className="mt-4 space-y-2.5">
              {footerQuickLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-[13.5px] text-mist-300 transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist-500">Services</h3>
            <ul className="mt-4 space-y-2.5">
              {footerServiceLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-[13.5px] text-mist-300 transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div id="newsletter" className="scroll-mt-28 lg:col-span-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist-500">Insights</h3>
            <p className="mt-4 text-[13.5px] leading-relaxed text-mist-400">
              Join the list for practical notes on web performance, search visibility and software.
            </p>
            <div className="mt-4">
              <NewsletterForm />
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link
                href="/careers"
                className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1.5 text-[11.5px] font-semibold text-cyan-300 transition-colors hover:bg-cyan-400/20"
              >
                We&apos;re hiring
              </Link>
              <Link
                href="/services"
                className="rounded-full border border-white/12 px-3 py-1.5 text-[11.5px] font-medium text-mist-300 transition-colors hover:border-white/30 hover:text-white"
              >
                All services
              </Link>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-white/10 py-7 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12.5px] text-mist-500">
            © {year} {site.name}. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-5 text-[12.5px]">
            {legalLinks.map((link) => (
              <Link key={link.href} href={link.href} className="text-mist-400 transition-colors hover:text-white">
                {link.label}
              </Link>
            ))}
            <CookieSettingsButton className="text-mist-400 transition-colors hover:text-white" />
            <Link href="/sitemap.xml" className="text-mist-500 transition-colors hover:text-white">
              Sitemap
            </Link>
          </div>
          <div className="self-end sm:self-auto">
            <SocialLinks iconSize={20} />
          </div>
        </div>
      </div>
    </footer>
  );
}
