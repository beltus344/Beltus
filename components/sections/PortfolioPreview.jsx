import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import SectionHeading from '@/components/sections/SectionHeading';
import Reveal from '@/components/animations/Reveal';
import ProjectCard from '@/components/cards/ProjectCard';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import { projects } from '@/data/projects';

export default function PortfolioPreview() {
  const featured = projects.slice(0, 3);

  return (
    <section className="section relative overflow-hidden bg-white">
      <div className="container-x relative">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            eyebrow="Selected work"
            title="Solution blueprints"
            description="Beltus does not publish client names or results we cannot substantiate. These blueprints show exactly how we structure each type of engagement — the modules, the data model and the decisions behind them."
            className="max-w-2xl"
          />
          <Reveal delay={0.1} className="shrink-0">
            <Link
              href="/portfolio"
              className="group inline-flex items-center gap-2 rounded-full border border-ink-900/10 bg-white px-5 py-3 text-[13px] font-semibold text-ink-900 transition-colors hover:border-ink-900/25"
            >
              View all websites
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
            </Link>
          </Reveal>
        </div>

        <StaggerGroup className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" stagger={0.08}>
          {featured.map((project, i) => (
            <StaggerItem key={project.slug} className="h-full">
              <ProjectCard project={project} index={i} />
            </StaggerItem>
          ))}
        </StaggerGroup>
      </div>
    </section>
  );
}
