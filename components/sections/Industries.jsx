import Icon from '@/components/ui/Icon';
import SectionHeading from '@/components/sections/SectionHeading';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import { industries } from '@/data/content';

export default function Industries() {
  return (
    <section className="section relative overflow-hidden bg-mist-50">
      <div className="container-x relative">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <SectionHeading
            eyebrow="Industries we serve"
            title="Sector context changes the build"
            description="A hospital does not need the same architecture as a retail brand. We bring patterns from each sector so the first draft is closer to right."
            className="max-w-2xl"
          />
          <p className="max-w-xs text-[12.5px] leading-relaxed text-mist-400">
            Not listed? Most of our work is transferable — tell us your process and we will map it to a
            proven pattern.
          </p>
        </div>

        <StaggerGroup className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" stagger={0.06}>
          {industries.map((industry) => (
            <StaggerItem key={industry.title} className="h-full">
              <div className="group relative h-full overflow-hidden rounded-2xl border border-ink-900/[0.07] bg-white p-5 transition-all duration-400 hover:-translate-y-1 hover:border-ink-900/[0.14] hover:shadow-lift">
                <span className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gradient-to-br from-electric-500/10 to-violet-500/10 opacity-0 blur-xl transition-opacity duration-500 group-hover:opacity-100" />
                <span className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl bg-mist-50 text-electric-600 ring-1 ring-inset ring-ink-900/[0.06] transition-transform duration-400 group-hover:-translate-y-1 group-hover:bg-electric-50">
                  <Icon name={industry.icon} size={18} />
                </span>
                <h3 className="relative mt-4 text-[14px] font-semibold text-ink-900">{industry.title}</h3>
                <p className="relative mt-1.5 text-[12px] leading-relaxed text-mist-500">{industry.body}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </div>
    </section>
  );
}
