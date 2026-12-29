import Link from 'next/link';
import pricing from './prices.module.css';
import {
  ArrowRight, BadgeCheck, Building2, Check, ChevronRight, CreditCard, Gift, Globe2, Megaphone,
  Search, ShieldCheck, ShoppingBag, Sparkles, Target,
} from 'lucide-react';
import { CategoryIndex, PlanDetails, PriceCatalogue } from './PriceControls';
import PricingIllustration from './PricingIllustration';
import styles from '@/components/sections/PublicHero.module.css';
import Reveal from '@/components/animations/Reveal';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';
import { paymentTerms, specialOffers } from '@/data/pricing';

export const metadata = buildMetadata({
  title: 'Prices & Packages — Websites, SEO, Marketing & Software',
  description: 'Explore Beltus website, e-commerce, SEO, digital marketing, lead generation, school software, custom ERP/CRM, and annual support prices.',
  path: '/prices',
  keywords: ['website development prices', 'SEO packages', 'digital marketing packages', 'software development pricing'],
});

const priceSections = [
  { id: 'websites', label: 'Websites', icon: Globe2, eyebrow: 'Web design & development', title: 'Website Development Packages', description: 'Responsive websites built around your business.' },
  { id: 'ecommerce', label: 'E-Commerce', icon: ShoppingBag, eyebrow: 'Online stores', title: 'E-Commerce Packages', description: 'Choose the store size and commerce tools that match your next stage of growth.' },
  { id: 'seo', label: 'SEO', icon: Search, eyebrow: 'Search visibility', title: 'SEO Packages', description: 'Compare search programmes and their minimum engagement periods.' },
  { id: 'marketing', label: 'Digital Marketing', icon: Megaphone, eyebrow: 'Brand & campaigns', title: 'Digital Marketing Packages', description: 'Social media management, creative production and paid campaign support, scoped by plan.' },
  { id: 'leads', label: 'Lead Generation', icon: Target, eyebrow: 'Enquiry growth', title: 'Lead Generation Packages', description: 'Compare packages for landing pages, campaigns and tracking.' },
  { id: 'amc', label: 'AMC & Support', icon: ShieldCheck, eyebrow: 'Care after launch', title: 'AMC & Support Plans', description: 'Annual maintenance options for websites, stores and business software.' },
];

const softwareSection = {
  id: 'software', label: 'Software', icon: Building2, eyebrow: 'Business systems', title: 'Software Development',
  description: 'School management software and custom ERP/CRM development options.',
};

async function loadPackages() {
  const clientApi = process.env.NEXT_PUBLIC_CRM_API_URL?.trim();
  const apiBase = /^https?:\/\//i.test(clientApi || '')
    ? clientApi
    : `${(process.env.CRM_API_INTERNAL_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '')}/api/v1`;
  try {
    const response = await fetch(`${apiBase.replace(/\/+$/, '')}/packages/public`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const { ok, data } = await response.json();
    return ok && Array.isArray(data?.packages) ? data.packages : null;
  } catch {
    return null;
  }
}

export default async function PricesPage() {
  const packages = await loadPackages();
  const categories = new Map();
  for (const plan of packages ?? []) {
    if (!categories.has(plan.category)) categories.set(plan.category, []);
    categories.get(plan.category).push(plan);
  }

  const sections = priceSections.map((section) => ({ ...section, plans: categories.get(section.id) }));
  const softwareGroups = [
    { title: 'School Management Software', plans: categories.get('school') },
    { title: 'Custom ERP / CRM Development', plans: categories.get('software') },
  ].filter(({ plans }) => plans?.length);
  sections.splice(5, 0, { ...softwareSection, groups: softwareGroups });
  const builtInCategories = new Set([...priceSections.map(({ id }) => id), 'school', 'software']);
  for (const [category, plans] of categories) {
    if (builtInCategories.has(category)) continue;
    sections.push({ id: `category-${encodeURIComponent(category)}`, label: category, title: category, icon: Building2, plans });
  }
  const visibleSections = sections.filter(({ plans, groups }) => plans?.length || groups?.length);
  const categoryLinks = visibleSections.map(({ id, label, icon: Icon, plans, groups }) => ({
    id, label, icon: <Icon size={16} aria-hidden="true" />,
    count: plans?.length ?? groups.reduce((sum, group) => sum + group.plans.length, 0),
  }));
  categoryLinks.push({ id: 'terms', label: 'Payment & Offers', icon: <Gift size={16} aria-hidden="true" /> });

  return <>
    <JsonLd data={[breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Prices', path: '/prices' }])]} />

    <section className={styles.hero} data-page="prices" aria-labelledby="public-heading">
      <div className={`container-x ${pricing.masthead}`}>
        <div>
          <nav className={styles.crumb} aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <span aria-current="page"><ChevronRight size={14} aria-hidden="true" />Prices</span>
          </nav>
          <h1 id="public-heading" className={styles.title}>Our Pricing &amp; <span>Packages</span></h1>
          <div className={pricing.intro}>
            <p>Choose the right solution to grow your business. Explore clear starting prices for digital services, websites, software and ongoing support.</p>
            <p>From a focused website launch to long-term growth and custom business software, compare the package details below and choose the level that fits your goals.</p>
          </div>
        </div>
        <PricingIllustration />
      </div>
    </section>

    <PriceCatalogue>
      <BackgroundPaths />
      <div className={`container-x ${pricing.layout}`}>
        <CategoryIndex items={categoryLinks} label="Prices & packages" />
        <div>
          {visibleSections.length === 0 && <p className="py-8 text-mist-500">
            {packages ? 'No packages are currently listed.' : 'Package prices are temporarily unavailable.'}
          </p>}
          {visibleSections.map(({ id, plans, groups, ...heading }) => (
            <section key={id} id={id} className={pricing.section}>
              <PriceSectionHeading {...heading} />
              {groups ? groups.map((group) => (
                <div className={pricing.group} key={group.title}>
                  <h3>{group.title}</h3>
                  <PriceGrid plans={group.plans} grouped />
                </div>
              )) : <PriceGrid plans={plans} />}
            </section>
          ))}
        </div>
      </div>
    </PriceCatalogue>

    <section id="terms" className={`section ${pricing.terms} bg-ink-950 text-white`}>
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
    <div className={pricing.contactBar}><ContactLink /></div>
  </>;
}

function ContactLink() {
  return <Link href="/contact">Talk to our team <ArrowRight size={14} aria-hidden="true" /></Link>;
}

function PriceSectionHeading({ icon: Icon, eyebrow, title, description }) {
  return <div className={pricing.heading}>
    <div>
      {eyebrow && <span><Icon size={14} aria-hidden="true" />{eyebrow}</span>}
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
    <ContactLink />
  </div>;
}

function PriceGrid({ plans, grouped }) {
  return <div className={pricing.grid} data-count={plans.length}>
    {plans.map((plan) => <PriceCard key={plan._id} plan={plan} Heading={grouped ? 'h4' : 'h3'} />)}
  </div>;
}

// Adapted from Kokonut UI's Background Paths on 21st.dev.
// One set of curves serves every card, with a smaller sweep that leaves the price clear.
function BackgroundPaths() {
  return <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
    <g id="price-paths">
      {Array.from({ length: 17 }, (_, i) => (
        <path key={i} pathLength="1" strokeWidth={0.8 + i * 0.035}
          d={`M${30 + i * 9} 168
            C${95 + i * 8} ${96 + i * 4} ${190 + i * 3} ${170 - i * 1.5} ${239 + i * 2.5} ${86 + i * 2.5}
            S${305 + i * 2} ${30 + i * 5.5} 374 ${-25 + i * 7}`} />
      ))}
    </g>
  </svg>;
}

function FeatureList({ items }) {
  if (!items?.length) return null;
  return <ul className={pricing.features}>
    {items.map((feature, i) => <li key={i}><Check size={14} aria-hidden="true" /><span>{feature}</span></li>)}
  </ul>;
}

function PriceCard({ plan, Heading }) {
  const timing = [
    ['Delivery', plan.delivery],
    ['Completion Time', plan.completionTime],
    ['Minimum Duration', plan.minimumDuration],
    ['Support', plan.support],
  ].filter(([, value]) => value);
  const facts = [
    ...timing,
    ['Suitable for', plan.suitableFor],
    ['Reporting', plan.reporting],
  ].filter(([, value]) => value);
  const features = plan.features || [];
  const preview = features.slice(0, timing.length >= 3 ? 3 : timing.length === 2 ? 4 : 5);
  const period = String(plan.price).match(/\/(month|year)$/i)?.[0];
  const price = <p className={pricing.price} data-long={String(plan.price).length > 22 || undefined}>
    {period ? <>{plan.price.slice(0, -period.length)}<span className={pricing.period}>{period}</span></> : plan.price}
  </p>;
  const badge = plan.badge && <span className={pricing.badge}><BadgeCheck size={14} aria-hidden="true" />{plan.badge}</span>;
  const start = <Link href="/contact" className={pricing.cta}>Get Started <ArrowRight size={14} aria-hidden="true" /></Link>;

  return <article className={pricing.card} data-highlight={plan.badge ? 'yes' : undefined}>
    <div className={pricing.plan}>
      <svg className={pricing.paths} viewBox="0 0 320 146" preserveAspectRatio="none" fill="none"
        stroke="currentColor" aria-hidden="true" focusable="false">
        <use href="#price-paths" />
        <use href="#price-paths" className={pricing.trace} />
      </svg>
      <div className={pricing.kicker}><span>{plan.priceType}</span>{badge}</div>
      <Heading>{plan.name}</Heading>
      {price}
    </div>
    <div className={pricing.preview}>
      {timing.length > 0 && <dl className={pricing.timing} data-count={timing.length}>
        {timing.map(([label, value]) => <div key={label}><dt>{label}<span>:</span></dt><dd>{value}</dd></div>)}
      </dl>}
      <FeatureList items={preview} />
      {!preview.length && !timing.length && <p>{plan.suitableFor || plan.note || plan.reporting}</p>}
    </div>
    <div className={pricing.actions}>
      <PlanDetails name={plan.name} action={start}>
        <div className={pricing.kicker}><span>{plan.priceType}</span>{badge}</div>
        {price}
        {facts.length > 0 && <dl className={pricing.facts}>
          {facts.map(([label, value]) => <div key={label}><dt>{label}:</dt><dd>{value}</dd></div>)}
        </dl>}
        {plan.note && <p className={pricing.note}>{plan.note}</p>}
        {features.length > 0 && <>
          <h4>Features <span>{features.length}</span></h4>
          <FeatureList items={features} />
        </>}
        {plan.benefits?.length > 0 && <>
          <h4>Benefits</h4>
          <FeatureList items={plan.benefits} />
        </>}
      </PlanDetails>
      {start}
    </div>
  </article>;
}
