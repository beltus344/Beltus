'use client';

import { useEffect, useRef } from 'react';

/**
 * Lightweight animated node-network rendered on canvas.
 * Connections are drawn between nearby nodes; nodes drift slowly.
 * Pauses when off-screen, respects prefers-reduced-motion, and scales
 * node count with viewport size to stay smooth on mobile.
 */
export default function NetworkCanvas({
  className = '',
  density = 0.00009,
  maxNodes = 70,
  linkDistance = 150,
  color = '232, 131, 78',
  accent = '242, 167, 121',
}) {
  const canvasRef = useRef(null);
  const rafRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let nodes = [];
    let visible = true;
    const pointer = { x: -9999, y: -9999 };

    const buildNodes = () => {
      const area = width * height;
      const count = Math.max(16, Math.min(maxNodes, Math.round(area * density)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: Math.random() * 1.6 + 0.7,
        accentNode: Math.random() > 0.78,
        phase: Math.random() * Math.PI * 2,
      }));
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildNodes();
    };

    const draw = (time) => {
      ctx.clearRect(0, 0, width, height);
      if (!reduce) {
        for (const n of nodes) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < -20) n.x = width + 20;
          if (n.x > width + 20) n.x = -20;
          if (n.y < -20) n.y = height + 20;
          if (n.y > height + 20) n.y = -20;
        }
      }

      // links
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < linkDistance) {
            const alpha = (1 - dist / linkDistance) * 0.34;
            ctx.strokeStyle = `rgba(${color}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        // pointer links
        const pdx = a.x - pointer.x;
        const pdy = a.y - pointer.y;
        const pdist = Math.hypot(pdx, pdy);
        if (pdist < 190) {
          const alpha = (1 - pdist / 190) * 0.5;
          ctx.strokeStyle = `rgba(${accent}, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }

      // nodes
      for (const n of nodes) {
        const pulse = reduce ? 1 : 0.72 + Math.sin(time / 900 + n.phase) * 0.28;
        const rgb = n.accentNode ? accent : color;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${(0.55 * pulse).toFixed(3)})`;
        ctx.fill();

        if (n.accentNode) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * 4.6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rgb}, ${(0.05 * pulse).toFixed(3)})`;
          ctx.fill();
        }
      }

      if (!reduce && visible) rafRef.current = requestAnimationFrame(draw);
    };

    const onPointer = (event) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
    };
    const onLeave = () => {
      pointer.x = -9999;
      pointer.y = -9999;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          visible = entry.isIntersecting;
          if (visible && !reduce) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = requestAnimationFrame(draw);
          } else {
            cancelAnimationFrame(rafRef.current);
          }
        });
      },
      { threshold: 0.02 }
    );

    resize();
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerleave', onLeave);
    rafRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafRef.current);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, [density, maxNodes, linkDistance, color, accent]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
