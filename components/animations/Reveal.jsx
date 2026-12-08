'use client';

import { motion } from 'framer-motion';
import { useSelector } from 'react-redux';

const directions = {
  up: { y: 28, x: 0 },
  down: { y: -28, x: 0 },
  left: { y: 0, x: 34 },
  right: { y: 0, x: -34 },
  none: { y: 0, x: 0 },
};

export default function Reveal({
  children,
  as = 'div',
  delay = 0,
  duration = 0.7,
  direction = 'up',
  distance,
  once = true,
  amount = 0.25,
  className = '',
  ...rest
}) {
  const reduce = useSelector((state) => state.ui.reducedMotion);
  const MotionTag = motion[as] || motion.div;
  const offset = directions[direction] || directions.up;
  const d = distance ?? 1;
  // Horizontal entrances translate the element itself, which can extend past a
  // narrow viewport. When that is the case we wrap the element in a clipping
  // container so a sideways scrollbar can never appear.
  const needsClip = offset.x !== 0;

  if (reduce) {
    const Tag = as;
    return (
      <Tag className={className} {...rest}>
        {children}
      </Tag>
    );
  }

  const motionProps = {
    initial: { opacity: 0, y: offset.y * d, x: offset.x * d, filter: 'blur(6px)' },
    whileInView: { opacity: 1, y: 0, x: 0, filter: 'blur(0px)' },
    viewport: { once, amount },
    transition: { duration, delay, ease: [0.22, 1, 0.36, 1] },
    className,
    ...rest,
  };

  if (!needsClip) {
    return <MotionTag {...motionProps}>{children}</MotionTag>;
  }

  return (
    <div style={{ overflow: 'hidden' }}>
      <MotionTag {...motionProps}>{children}</MotionTag>
    </div>
  );
}
