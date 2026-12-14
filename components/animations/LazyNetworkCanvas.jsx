'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const NetworkCanvas = dynamic(() => import('./NetworkCanvas'), { ssr: false });

export default function LazyNetworkCanvas({ className, ...props }) {
  const anchor = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setVisible(true);
    }, { rootMargin: '160px' });
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={anchor} className={className} aria-hidden="true">
      {visible && <NetworkCanvas className="h-full w-full" {...props} />}
    </div>
  );
}
