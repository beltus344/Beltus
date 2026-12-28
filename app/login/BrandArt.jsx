'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import styles from './login.module.css';

// Each band is a fan of Bézier curves. The two halves meet behind the logo.
function drawRibbons(ctx, width, height, time) {
  ctx.clearRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'lighter';
  const sway = Math.sin(time * .64);
  const lift = Math.sin(time * .83 + 1);
  const mobile = height < 200;
  const lines = mobile ? 22 : 42;

  for (const direction of [-1, 1]) {
    ctx.save();
    if (direction === -1) {
      ctx.translate(0, height);
      ctx.scale(1, -1);
    }

    for (let i = 0; i <= lines; i++) {
      const u = i / lines - .5;
      const bend = Math.sin(time * .76 + u * 3 + direction);
      const middle = .5 + u * .17;
      const slope = .31 + u * .42 + sway * .08;
      ctx.beginPath();
      ctx.moveTo(0, height * (.47 + u * .4 + .1 * lift));
      ctx.bezierCurveTo(
        width * .17, height * (.96 - .73 * u + .12 * bend),
        width * .32, height * (middle + slope),
        width * .5, height * middle,
      );
      ctx.bezierCurveTo(
        width * .68, height * (middle - slope),
        width * .83, height * (.12 + .85 * u - .12 * bend),
        width, height * (.55 - u * .41 + .13 * sway),
      );

      ctx.lineWidth = mobile ? .55 : .85;
      ctx.strokeStyle = i % 8 === 0 ? '#ffc58c' : '#ff6328';
      ctx.globalAlpha = (direction === 1 ? .42 : .13) * (.7 + .3 * bend);
      ctx.stroke();

      // A few brighter strands travel along the same paths as the fabric.
      if (i % 6 === 0) {
        ctx.setLineDash([1.6, 8, 1, 4, 2, 12, 1, 24]);
        ctx.lineDashOffset = i * 16 - time * (14 + i / 2);
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = direction === 1 ? .94 : .45;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  ctx.fillStyle = '#ffbd89';
  for (let i = 1; i <= (mobile ? 22 : 96); i++) {
    const x = (i * .61803 % 1) * width + Math.cos(time * .18 + i) * 9;
    const y = (i * i * .367 + 1 - time * (.01 + i % 5 * .002) % 1) % 1 * height;
    ctx.globalAlpha = (.5 + .43 * Math.sin(time + i)) * Math.sin(Math.PI * y / height);
    ctx.beginPath();
    ctx.arc(x, y, .4 + i % 7 * .15, 0, Math.PI * 2);
    ctx.fill();
  }
}

export default function BrandArt({ children }) {
  const canvas = useRef(null);
  const elapsed = useRef(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let frame;
    let lastTime = 0;
    let width = 0;
    let height = 0;

    function paint() {
      drawRibbons(ctx, width, height, elapsed.current);
    }

    function animate(now) {
      if (now - lastTime >= 1000 / 30) {
        elapsed.current += Math.min(now - lastTime, 60) / 1000;
        lastTime = now;
        paint();
      }
      frame = requestAnimationFrame(animate);
    }

    function updateMotion() {
      cancelAnimationFrame(frame);
      if (visible && !document.hidden && !reduced.matches && !paused) {
        frame = requestAnimationFrame(animate);
      }
    }

    const size = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      const ratio = Math.min(window.devicePixelRatio, 2);
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      ctx.scale(ratio, ratio);
      paint();
    });
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateMotion();
    });
    size.observe(element);
    visibility.observe(element);
    reduced.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateMotion);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      visibility.disconnect();
      reduced.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateMotion);
    };
  }, [paused]);

  const Icon = paused ? Play : Pause;
  return (
    <div className={styles.brand} data-paused={paused || undefined}>
      <canvas className={styles.ribbons} ref={canvas} aria-hidden="true" />
      {children}
      <button
        type="button"
        aria-label={paused ? 'Play animation' : 'Pause animation'}
        className={styles.motionButton}
        onClick={() => setPaused(!paused)}
      >
        <Icon size={14} fill="currentColor" aria-hidden="true" />
      </button>
    </div>
  );
}
