'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { ArrowUpRight, Clock3, Tag } from 'lucide-react';
import Journal from '@/components/sections/Journal';
import { formatDate } from '@/data/blog';
import styles from './Blog.module.css';

// Adapted from Rama's Card Spotlight on 21st.dev. Keep pointer movement out of React state.
function moveSpotlight(event) {
  if (event.pointerType === 'touch') return;
  const card = event.currentTarget;
  const bounds = card.getBoundingClientRect();
  card.style.setProperty('--spot-x', `${event.clientX - bounds.left}px`);
  card.style.setProperty('--spot-y', `${event.clientY - bounds.top}px`);
}

export default function ArticleCard({ post, index, reduced }) {
  const [failedCover, setFailedCover] = useState(null);
  const cover = post.featuredImage?.url;
  return (
    <motion.article
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : .32, delay: reduced ? 0 : (index % 3) * .05 }}
    >
      <Link
        href={`/blog/${post.slug}`}
        className={styles.card}
        onPointerMove={reduced ? undefined : moveSpotlight}
      >
        <div className={styles.cover}>
          {cover && cover !== failedCover ? (
            <Image
              src={cover}
              alt={post.title}
              fill
              unoptimized
              loading={index === 0 ? 'eager' : 'lazy'}
              onError={() => setFailedCover(cover)}
            />
          ) : <Journal />}
        </div>
        <div className={styles.body}>
          {!reduced && <motion.span
            aria-hidden="true"
            className={styles.glint}
            initial={{ x: '-90%', opacity: 0 }}
            whileInView={{ x: '90%', opacity: [0, .9, 0] }}
            transition={{ duration: 2.25, delay: index % 3 * .15, ease: 'easeInOut' }}
            viewport={{ once: true }}
          />}
          <div className={styles.meta}>
            <span>{post.categoryLabel}</span>
            <span><Clock3 size={14} aria-hidden="true" />{post.readTime}</span>
          </div>
          <h2>{post.title}</h2>
          {post.excerpt && <p className={styles.excerpt}>{post.excerpt}</p>}
          {post.tags.length > 0 && (
            <div className={styles.tags}>
              <Tag size={13} aria-hidden="true" />
              <span>{post.tags.slice(0, 3).join(' · ')}</span>
            </div>
          )}
          <footer className={styles.byline}>
            <div>
              <span>By {post.author}</span>
              {post.date && <time dateTime={post.date}>{formatDate(post.date)}</time>}
            </div>
            <span className={styles.arrow}><ArrowUpRight size={18} aria-hidden="true" /></span>
          </footer>
        </div>
      </Link>
    </motion.article>
  );
}
