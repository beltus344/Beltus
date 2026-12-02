import PageHero from '@/components/sections/PageHero';
import PortfolioGrid from '@/components/sections/PortfolioGrid';
import SectionHeading from '@/components/sections/SectionHeading';
import CtaBand from '@/components/sections/CtaBand';
import JsonLd from '@/components/seo/JsonLd';
import { buildMetadata, breadcrumbSchema } from '@/lib/seo';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';

export const metadata = buildMetadata({
  title: 'Our Work — Solution Blueprints & Product Concepts',
  description:
    'Explore Beltus solution blueprints: school and hospital management systems, booking platforms, billing apps, e-commerce and local SEO growth models — the architecture we apply to each engagement.',
  path: '/portfolio',
});

const principles = [
  { k: 'Transparent', v: 'Everything is labelled as a blueprint, never as a claimed client result.' },
  { k: 'Specific', v: 'Each concept lists real modules, data flows and technology choices.' },
  { k: 'Reusable', v: 'Patterns carry across sectors, so a first draft starts closer to right.' },
];

export default function PortfolioPage() {
  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Portfolio', path: '/portfolio' },
          ]),
        ]}
      />

      <PageHero
        eyebrow="Our work"
        title="Solution blueprints — how we structure each engagement."
        description="We publish blueprints rather than invented case studies. Each one shows the modules, the data model and the decisions behind a type of product we build."
        breadcrumbs={[{ name: 'Portfolio', path: '/portfolio', current: true }]}
        size="lg"
      />

      <section className="bg-white pb-2 pt-14">
        <div className="container-x">
          <StaggerGroup className="grid gap-4 sm:grid-cols-3">
            {principles.map((p) => (
              <StaggerItem key={p.k}>
                <div className="rounded-2xl border border-ink-900/[0.07] bg-mist-50/70 p-5">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-electric-600">
                    {p.k}
                  </p>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-mist-500">{p.v}</p>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </section>

      <PortfolioGrid />

      <section className="section bg-mist-50">
        <div className="container-x">
          <SectionHeading
            eyebrow="What happens next"
            title="Your project would start with a blueprint like these"
            description="Before design, we agree the modules, the records and the reports. That conversation is usually the most valuable hour of the project."
            align="center"
          />
        </div>
      </section>

      <CtaBand
        title="Want a blueprint for your project?"
        description="Describe your workflow and we will map the modules, screens and data model it needs — before anyone talks about pricing."
        primaryLabel="Request a blueprint"
      />
    </>
  );
}
