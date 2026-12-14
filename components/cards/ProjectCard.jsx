'use client';

import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import ProjectVisual from '@/components/animations/ProjectVisual';

export default function ProjectCard({ project, index = 0 }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.45, delay: Math.min(index * 0.06, 0.3), ease: [0.22, 1, 0.36, 1] }}
      className="group h-full"
    >
      <Link
        href={`/portfolio/${project.slug}`}
        className="flex h-full flex-col overflow-hidden rounded-3xl border border-ink-900/[0.07] bg-white transition-all duration-500 ease-premium hover:-translate-y-1.5 hover:border-ink-900/[0.14] hover:shadow-lift"
      >
        <div className="relative overflow-hidden">
          {project.image ? (
            <Image
              src={project.image}
              alt={project.imageAlt || project.title}
              loading="lazy"
              width={1672}
              height={941}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="h-[190px] w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
            />
          ) : (
            <ProjectVisual kind={project.visual} accent={project.accent} />
          )}
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-[0.14em] text-mist-400">
            <span>{project.categoryLabel}</span>
            <span className="h-1 w-1 rounded-full bg-mist-300" />
            <span>{project.year}</span>
          </div>
          <h3 className="mt-2.5 font-display text-[17px] font-semibold leading-snug text-ink-900">
            {project.title}
          </h3>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-500">{project.subtitle}</p>

          <div className="mt-auto flex items-center justify-between pt-4">
            <div className="flex flex-wrap gap-1">
              {project.stack.slice(0, 3).map((t) => (
                <span
                  key={t}
                  className="rounded-md bg-mist-50 px-1.5 py-0.5 text-[10px] font-medium text-mist-500 ring-1 ring-inset ring-ink-900/[0.05]"
                >
                  {t}
                </span>
              ))}
            </div>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-ink-900/10 text-ink-900 transition-all duration-300 group-hover:border-transparent group-hover:bg-ink-950 group-hover:text-white">
              <ArrowUpRight size={14} strokeWidth={2.2} />
            </span>
          </div>
        </div>
      </Link>
    </motion.article>
  );
}
