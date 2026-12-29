import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import styles from './PublicHero.module.css';

export default function PublicHero({ eyebrow, title, description, breadcrumbs, children, visual, accentWords = 2 }) {
  const words = title.split(' ');
  return (
    <section className={styles.hero} data-page={breadcrumbs[0].path.slice(1)} aria-labelledby="public-heading">
      <div className={`container-x ${styles.shell}`}>
        <div className={styles.grid}>
          <div className={styles.copy}>
            <nav className={styles.crumb} aria-label="Breadcrumb">
              <Link href="/">Home</Link>
              {breadcrumbs.map((item) => (
                <span key={item.path} aria-current={item.current ? 'page' : undefined}>
                  <ChevronRight size={14} aria-hidden="true" /> {item.name}
                </span>
              ))}
            </nav>
            <p className={styles.label}>{eyebrow}</p>
            <h1 className={styles.title} id="public-heading">
              {words.slice(0, -accentWords).join(' ')}{' '}
              <span>{words.slice(-accentWords).join(' ')}</span>
            </h1>
            <p className={styles.description}>{description}</p>
            {children}
          </div>
          <div className={styles.visual}>{visual}</div>
        </div>
      </div>
    </section>
  );
}
