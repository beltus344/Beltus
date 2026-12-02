'use client';

import * as Lucide from 'lucide-react';

/**
 * Renders a lucide-react icon by name with a safe fallback.
 */
export default function Icon({ name, size = 20, strokeWidth = 1.75, className = '', ...rest }) {
  const Cmp = Lucide[name] || Lucide.Circle;
  return <Cmp size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" {...rest} />;
}
