import Link from 'next/link';
import {
  ArrowRight, BadgeCheck, Building2, Check, CreditCard, Gift, Globe2, Megaphone,
  Search, ShieldCheck, ShoppingBag, Sparkles, Target,
} from 'lucide-react';
import PageHero from '@/components/sections/PageHero';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';
import {
  amcPlans, customSoftwarePackages, ecommercePackages, leadPackages, marketingPackages,
  paymentTerms, schoolPackages, seoPackages, specialOffers, websitePackages,
} from '@/data/pricing';

export const metadata = buildMetadata({
  title: 'Prices & Packages — Websites, SEO, Marketing & Software',
  description: 'Explore Beltus website, e-commerce, SEO, digital marketing, lead generation, school software, custom ERP/CRM, and annual support prices.',
  path: '/prices',
  keywords: ['website development prices', 'SEO packages', 'digital marketing packages', 'software development pricing'],
});

const categoryLinks = [
  ['websites', 'Websites'], ['ecommerce', 'E-Commerce'], ['seo', 'SEO'], ['marketing', 'Digital Marketing'],
  ['leads', 'Lead Generation'], ['software', 'Software'], ['amc', 'AMC & Support'], ['terms', 'Payment & Offers'],
];

export default function PricesPage() {
  return <>
    <JsonLd data={[breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Prices', path: '/prices' }])]} />

    <PageHero
      eyebrow="Prices & packages"
      title="Our Pricing & Packages"
      description="Choose the right solution to grow your business. Explore clear starting prices for digital services, websites, software and ongoing support."
      breadcrumbs={[{ name: 'Prices', path: '/prices', current: true }]}
      size="lg"
    >
      <p className="mt-4 max-w-2xl text-[13.5px] leading-relaxed text-mist-300">
        From a focused website launch to long-term growth and custom business software, compare the package details below and choose the level that fits your goals.
      </p>
      <div className="mt-7 flex flex-wrap gap-2">
        {categoryLinks.map(([id, label]) => <a key={id} href={`#${id}`} className="rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-2 text-[11.5px] font-medium text-mist-200 transition-colors hover:border-white/30 hover:bg-white/[0.08] hover:text-white">{label}</a>)}
      </div>
    </PageHero>

    <section id="websites" className="section scroll-mt-24 bg-white">
      <div className="container-x">
        <PriceSectionHeading icon={Globe2} eyebrow="Web design & development" title="Website Development Packages" description="Responsive websites built around your business, with support included for the period shown." />
        <PriceGrid plans={websitePackages} />
      </div>
    </section>

    <section id="ecommerce" className="section scroll-mt-24 bg-mist-50">
      <div className="container-x">
        <PriceSectionHeading icon={ShoppingBag} eyebrow="Online stores" title="E-Commerce Packages" description="Choose the store size and commerce tools that match your next stage of growth." />
        <PriceGrid plans={ecommercePackages} columns={2} />
      </div>
    </section>

    <section id="seo" className="section scroll-mt-24 bg-white">
      <div className="container-x">
        <PriceSectionHeading icon={Search} eyebrow="Search visibility" title="SEO Packages" description="Monthly search programmes with a minimum contract duration shown on every plan." />
        <PriceGrid plans={seoPackages} />
      </div>
    </section>

    <section id="marketing" className="section scroll-mt-24 bg-mist-50">
      <div className="container-x">
        <PriceSectionHeading icon={Megaphone} eyebrow="Brand & campaigns" title="Digital Marketing Packages" description="Social media management, creative production and paid campaign support, scoped by plan." />
        <PriceGrid plans={marketingPackages} />
      </div>
    </section>

    <section id="leads" className="section scroll-mt-24 bg-white">
      <div className="container-x">
        <PriceSectionHeading icon={Target} eyebrow="Enquiry growth" title="Lead Generation Packages" description="Landing pages, campaigns and tracking arranged into three monthly engagement levels." />
        <PriceGrid plans={leadPackages} />
      </div>
    </section>

    <section id="software" className="section scroll-mt-24 bg-mist-50">
      <div className="container-x">
        <PriceSectionHeading icon={Building2} eyebrow="Business systems" title="Software Development" description="School management software packages and custom ERP/CRM development options." />
        <div className="space-y-14">
          <div>
            <div className="mb-7 flex flex-wrap items-end justify-between gap-3"><div><h3 className="font-display text-2xl font-semibold tracking-tight text-ink-900">School Management Software</h3><p className="mt-2 text-[13px] text-mist-500">School operations, student records and administration.</p></div><span className="rounded-full border border-ink-900/[0.08] bg-white px-3 py-1.5 text-[11px] font-medium text-mist-500">Support: 1 Year on both packages</span></div>
            <PriceGrid plans={schoolPackages} columns={2} />
          </div>
          <div>
            <div className="mb-7"><h3 className="font-display text-2xl font-semibold tracking-tight text-ink-900">Custom ERP / CRM Development</h3><p className="mt-2 text-[13px] text-mist-500">Custom workflows and modules, with project completion time shown below.</p></div>
            <PriceGrid plans={customSoftwarePackages} columns={2} />
          </div>
        </div>
      </div>
    </section>

    <section id="amc" className="section scroll-mt-24 bg-white">
      <div className="container-x">
        <PriceSectionHeading icon={ShieldCheck} eyebrow="Care after launch" title="AMC & Support Plans" description="Annual maintenance options for websites, stores and business software." />
        <PriceGrid plans={amcPlans} columns={4} compact />
        <div className="mt-6 rounded-3xl border border-ink-900/[0.07] bg-mist-50 p-5 sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-electric-700">Every AMC includes</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {['Technical Support', 'Security Updates', 'Bug Fixes', 'Server Monitoring', 'Backup Management'].map((feature) => <li key={feature} className="flex items-center gap-2 text-[12.5px] text-ink-900/75"><Check size={15} className="shrink-0 text-electric-600" />{feature}</li>)}
          </ul>
        </div>
      </div>
    </section>

    <section id="terms" className="section scroll-mt-24 bg-ink-950 text-white">
      <div className="container-x">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
          <Reveal>
            <div>
              <span className="eyebrow eyebrow-dark"><CreditCard size={13} /> Clear payment terms</span>
              <h2 className="mt-5 max-w-lg font-display text-3xl font-semibold tracking-tight sm:text-[2.5rem]">Payment Terms & Special Offers</h2>
              <p className="mt-4 max-w-lg text-[13.5px] leading-relaxed text-mist-300">Plan your investment with confidence. Payment schedules are tied to the service type and delivery milestones.</p>
              <div className="mt-7 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04]">
                {paymentTerms.map((item, index) => <div key={item.project} className={`flex flex-col gap-1.5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${index ? 'border-t border-white/10' : ''}`}><span className="text-[12.5px] font-semibold text-white">{item.project}</span><span className="text-[12.5px] text-mist-300">{item.terms}</span></div>)}
              </div>
            </div>
          </Reveal>
          <Reveal direction="left" delay={0.08}>
            <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/[0.09] to-white/[0.025] p-6 sm:p-8">
              <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-electric-500/20 blur-3xl" aria-hidden="true" />
              <span className="relative inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-electric-500/15 text-electric-200 ring-1 ring-inset ring-electric-300/20"><Gift size={19} /></span>
              <h3 className="relative mt-5 font-display text-2xl font-semibold">Special Offers</h3>
              <p className="relative mt-2 text-[13px] text-mist-300">Added value for longer engagements and new clients.</p>
              <ul className="relative mt-6 space-y-3">
                {specialOffers.map((offer) => <li key={offer} className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-ink-950/35 px-4 py-3 text-[12.5px] text-mist-100"><Sparkles size={15} className="mt-0.5 shrink-0 text-electric-300" />{offer}</li>)}
              </ul>
            </div>
          </Reveal>
        </div>
      </div>
    </section>

    <CtaBand title="Not sure which package fits?" description="Tell us what you want to achieve and we’ll help you compare the right options." primaryLabel="Request a Quote" />
  </>;
}

function PriceSectionHeading({ icon: Icon, eyebrow, title, description }) {
  return <div className="mb-10 flex flex-col gap-4 sm:mb-12 sm:flex-row sm:items-end sm:justify-between">
    <div className="max-w-2xl">
      <span className="inline-flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-electric-700"><Icon size={14} />{eyebrow}</span>
      <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-ink-900 sm:text-[2.5rem]">{title}</h2>
      <p className="mt-3 max-w-xl text-[13.5px] leading-relaxed text-mist-500">{description}</p>
    </div>
    <Link href="/contact" className="inline-flex w-fit items-center gap-2 text-[12.5px] font-semibold text-ink-800 transition-colors hover:text-electric-700">Talk to our team <ArrowRight size={15} /></Link>
  </div>;
}

function PriceGrid({ plans, columns = 3, compact = false }) {
  const columnClass = columns === 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : columns === 2 ? 'md:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3';
  return <div className={`grid items-stretch gap-4 sm:gap-5 ${columnClass}`}>
    {plans.map((plan) => <PriceCard key={plan.name} plan={plan} compact={compact} />)}
  </div>;
}

function PriceCard({ plan, compact }) {
  return <article className={`group relative flex h-full flex-col rounded-3xl border bg-white p-5 shadow-[0_22px_55px_-42px_rgba(6,12,28,0.35)] transition-all duration-300 hover:-translate-y-1 hover:border-electric-500/35 hover:shadow-[0_35px_70px_-45px_rgba(6,12,28,0.35)] sm:p-6 ${plan.badge ? 'border-electric-500/25 ring-1 ring-electric-500/10' : 'border-ink-900/[0.08]'}`}>
    {plan.badge && <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-electric-50 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.09em] text-electric-700 ring-1 ring-inset ring-electric-500/15"><BadgeCheck size={11} />{plan.badge}</span>}
    <div className={plan.badge ? 'pr-24' : ''}>
      <h3 className="font-display text-[17px] font-semibold leading-snug text-ink-900">{plan.name}</h3>
      <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-mist-400">{plan.priceType}</p>
      <p className={`mt-1 font-display font-semibold tracking-tight text-ink-950 ${plan.price.length > 22 ? 'text-[18px] leading-snug' : 'text-[27px]'}`}>{plan.price}</p>
    </div>

    <div className="mt-4 space-y-2 border-y border-ink-900/[0.07] py-3 text-[11.5px] text-mist-500">
      {plan.delivery && <p><span className="font-semibold text-ink-800">Delivery:</span> {plan.delivery}</p>}
      {plan.completionTime && <p><span className="font-semibold text-ink-800">Completion Time:</span> {plan.completionTime}</p>}
      {plan.minimumDuration && <p><span className="font-semibold text-ink-800">Minimum Duration:</span> {plan.minimumDuration}</p>}
      {plan.suitableFor && <p><span className="font-semibold text-ink-800">Suitable for:</span> {plan.suitableFor}</p>}
      {plan.support && <p><span className="font-semibold text-ink-800">Support:</span> {plan.support}</p>}
    </div>

    {plan.note && <p className="mt-3 rounded-xl bg-electric-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-electric-800">{plan.note}</p>}
    <ul className={`mt-5 space-y-2.5 ${compact ? 'mb-5' : 'mb-6'}`}>
      {plan.features.map((feature) => <li key={feature} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-ink-900/75"><Check size={15} className="mt-0.5 shrink-0 text-electric-600" /><span>{feature}</span></li>)}
    </ul>

    {plan.reporting && <p className="mb-4 rounded-xl bg-mist-50 px-3 py-2.5 text-[11px] text-mist-500"><span className="font-semibold text-ink-800">Reporting:</span> {plan.reporting}</p>}
    {plan.benefits && <div className="mb-5 rounded-2xl bg-emerald-50/70 p-3.5"><p className="text-[9px] font-bold uppercase tracking-[0.12em] text-emerald-800">Benefits</p><ul className="mt-2 space-y-1.5">{plan.benefits.map((benefit) => <li key={benefit} className="flex items-center gap-2 text-[11px] text-emerald-900/80"><Check size={12} />{benefit}</li>)}</ul></div>}

    <Link href="/contact" className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink-950 px-4 text-[12px] font-semibold text-white transition-colors duration-300 hover:bg-electric-600">Get Started <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" /></Link>
  </article>;
}
