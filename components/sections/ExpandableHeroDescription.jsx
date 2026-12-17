'use client';

import { useEffect, useId, useRef, useState } from 'react';

export default function ExpandableHeroDescription({ children }) {
  const id = useId();
  const paragraph = useRef(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const element = paragraph.current;
    function measure() {
      const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
      setOverflows(element.scrollHeight > 3 * lineHeight + 1);
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [children]);

  return (
    <div className="mt-5 max-w-2xl text-[15px] leading-relaxed text-mist-300 sm:text-[16.5px]">
      <p ref={paragraph} id={id} className={overflows && !expanded ? 'line-clamp-3' : undefined}>
        {children}
      </p>
      {overflows && (
        <button
          type="button"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-cyan-300 underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300"
        >
          {expanded ? 'See less' : 'See more'}
        </button>
      )}
    </div>
  );
}
