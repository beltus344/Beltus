import { whyChoose } from '@/data/content';
import Icon from '@/components/ui/Icon';
import SectionHeading from '@/components/sections/SectionHeading';
import { StaggerGroup, StaggerItem } from '@/components/animations/StaggerGroup';
import TiltCard from '@/components/ui/TiltCard';

export default function WhyChoose() {
  return (
    <section className="section relative overflow-hidden bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(90%_60%_at_80%_0%,rgba(242,167,121,0.22),transparent_60%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(70%_50%_at_10%_100%,rgba(232,131,78,0.12),transparent_65%)]" />
        <div className="absolute inset-0 grid-lines opacity-[0.14]" />
      </div>

      <div className="container-x relative">
        <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <SectionHeading
              eyebrow="Why Beltus"
              title={
                <>
                  Chosen for judgement,
                  <br className="hidden sm:block" /> not just deliverables.
                </>
              }
              description="Anyone can ship a template. The difference shows up in the decisions nobody sees: what gets cut, what gets documented, and how the site behaves on a slow phone in a hurry."
              theme="dark"
            />
            <div className="mt-8 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-mist-500">
                Our working hours
              </p>
              <p className="text-[13.5px] text-mist-200">Monday – Saturday · 10:30 AM – 7:00 PM IST</p>
              <p className="text-[12.5px] text-mist-400">Sunday closed. Enquiries answered the next working day.</p>
            </div>
          </div>

          <StaggerGroup className="grid gap-4 sm:grid-cols-2" stagger={0.07}>
            {whyChoose.map((item) => (
              <StaggerItem key={item.title} className="h-full">
                <TiltCard className="h-full" intensity={4}>
                  <div className="group relative h-full overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.025] p-6 transition-colors duration-500 hover:border-white/20 hover:bg-white/[0.05]">
                    <span className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full bg-electric-500/20 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100" />
                    <span className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-white/[0.12] to-white/[0.02] text-cyan-300 ring-1 ring-inset ring-white/10 transition-transform duration-500 group-hover:-translate-y-1">
                      <Icon name={item.icon} size={18} />
                    </span>
                    <h3 className="relative mt-4 font-display text-[16.5px] font-semibold leading-snug text-white">
                      {item.title}
                    </h3>
                    <p className="relative mt-2 text-[13px] leading-relaxed text-mist-400">{item.body}</p>
                  </div>
                </TiltCard>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </div>
    </section>
  );
}
