'use client';

import { useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Subtle 3D tilt on pointer move. Disabled for touch devices and reduced motion.
 */
export default function TiltCard({ children, className = '', intensity = 6, glare = true }) {
  const ref = useRef(null);
  const frame = useRef(0);

  const onMove = (event) => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(hover: none)').matches) return;

    const rect = el.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;

    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.transform = `perspective(900px) rotateX(${(-y * intensity).toFixed(
        2
      )}deg) rotateY(${(x * intensity).toFixed(2)}deg) translateY(-4px)`;
      if (glare) {
        el.style.setProperty('--glare-x', `${(x + 0.5) * 100}%`);
        el.style.setProperty('--glare-y', `${(y + 0.5) * 100}%`);
      }
    });
  };

  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(frame.current);
    el.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg) translateY(0)';
  };

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      className={cn('preserve-3d transition-transform duration-300 ease-premium', className)}
    >
      {children}
    </div>
  );
}
