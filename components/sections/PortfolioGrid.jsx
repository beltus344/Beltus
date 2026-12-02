'use client';

import { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useDispatch, useSelector } from 'react-redux';
import { setFilter } from '@/redux/slices/portfolioSlice';
import ProjectCard from '@/components/cards/ProjectCard';
import { portfolioFilters, projects } from '@/data/projects';

export default function PortfolioGrid() {
  const dispatch = useDispatch();
  const activeFilter = useSelector((s) => s.portfolio.activeFilter);

  const filtered = useMemo(
    () => (activeFilter === 'all' ? projects : projects.filter((p) => p.category === activeFilter)),
    [activeFilter]
  );

  return (
    <section className="section bg-white pt-0">
      <div className="container-x">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter blueprints">
          {portfolioFilters.map((f) => {
            const isActive = activeFilter === f.id;
            const count = f.id === 'all' ? projects.length : projects.filter((p) => p.category === f.id).length;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => dispatch(setFilter(f.id))}
                className={`rounded-full px-4 py-2 text-[12.5px] font-medium transition-all duration-300 ease-premium ${
                  isActive
                    ? 'bg-ink-950 text-white shadow-lift'
                    : 'border border-ink-900/10 bg-white text-mist-500 hover:border-ink-900/25 hover:text-ink-900'
                }`}
              >
                {f.label}
                <span className={`ml-1.5 text-[10.5px] ${isActive ? 'text-mist-400' : 'text-mist-300'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {filtered.map((project, i) => (
              <ProjectCard key={project.slug} project={project} index={i} />
            ))}
          </AnimatePresence>
        </div>

        {filtered.length === 0 ? (
          <p className="mt-10 text-center text-[13px] text-mist-500">
            No blueprints in this category yet.
          </p>
        ) : null}
      </div>
    </section>
  );
}
