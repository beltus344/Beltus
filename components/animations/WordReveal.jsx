'use client';

import { motion } from 'framer-motion';
import { useSelector } from 'react-redux';

/**
 * Splits a headline into words and reveals them with a mask + stagger.
 */
export default function WordReveal({
  text,
  className = '',
  wordClassName = '',
  delay = 0,
  stagger = 0.055,
  highlight = [],
  as = 'h1',
  highlightClassName = 'text-gradient',
}) {
  const reduce = useSelector((state) => state.ui.reducedMotion);
  const MotionTag = motion[as] || motion.h1;
  const words = text.split(' ');

  if (reduce) {
    const Tag = as;
    return (
      <Tag className={className}>
        {words.map((word, i) => (
          <span key={`${word}-${i}`} className={highlight.includes(word) ? highlightClassName : undefined}>
            {word}
            {i < words.length - 1 ? ' ' : ''}
          </span>
        ))}
      </Tag>
    );
  }

  return (
    <MotionTag
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: stagger, delayChildren: delay } } }}
      aria-label={text}
    >
      {words.map((word, i) => {
        const isHighlighted = highlight.includes(word);
        return (
          <span key={`${word}-${i}`} className="inline-flex overflow-hidden pb-[0.1em] align-bottom">
            <motion.span
              className={`inline-block ${isHighlighted ? highlightClassName : ''} ${wordClassName}`}
              variants={{
                hidden: { y: '110%', opacity: 0 },
                show: {
                  y: '0%',
                  opacity: 1,
                  transition: { duration: 0.85, ease: [0.22, 1, 0.36, 1] },
                },
              }}
            >
              {word}
              {i < words.length - 1 ? '\u00A0' : ''}
            </motion.span>
          </span>
        );
      })}
    </MotionTag>
  );
}
