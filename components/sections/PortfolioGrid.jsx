'use client';

import styles from './Explorer.module.css';
import { useMemo } from 'react';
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
    <section className={styles.explorer}>
      <div className="container-x">
        <div className={styles.filters} role="group" aria-label="Filter blueprints">
          {portfolioFilters.map((f) => {
            const isActive = activeFilter === f.id;
            const count = f.id === 'all' ? projects.length : projects.filter((p) => p.category === f.id).length;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => dispatch(setFilter(f.id))}
              >
                {f.label}
                <span>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className={`mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 ${styles.projectGrid}`}>
          {filtered.map((project, i) => (
            <ProjectCard key={project.slug} project={project} index={i} />
          ))}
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
