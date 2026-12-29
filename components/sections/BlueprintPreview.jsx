'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import styles from './PublicHero.module.css';

export default function BlueprintPreview({ projects }) {
  const [index, setIndex] = useState(0);
  const project = projects[index];
  const step = (direction) => setIndex((current) => (current + direction + projects.length) % projects.length);

  return (
    <div className={styles.preview} role="region" aria-label="Featured blueprints" aria-roledescription="carousel">
      <Link className={styles.screen} href={`/portfolio/${project.slug}`}>
        <span className={styles.bar} aria-hidden="true"><i /><i /><i /> {project.categoryLabel}</span>
        <Image
          key={project.slug}
          src={project.image}
          width={1672}
          height={941}
          sizes="(max-width: 760px) 94vw, (max-width: 1200px) 42vw, 510px"
          alt={project.title}
          loading="eager"
        />
      </Link>
      <div className={styles.switcher}>
        <Link href={`/portfolio/${project.slug}`} aria-live="polite" aria-atomic="true">
          <small>{String(index + 1).padStart(2, '0')} / {String(projects.length).padStart(2, '0')}</small>
          {project.title} <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
        <button type="button" aria-label="Previous blueprint" onClick={() => step(-1)}><ArrowLeft size={18} /></button>
        <button type="button" aria-label="Next blueprint" onClick={() => step(1)}><ArrowRight size={18} /></button>
      </div>
    </div>
  );
}
