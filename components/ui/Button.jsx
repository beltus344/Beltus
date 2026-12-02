'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

const variants = {
  primary: 'btn-primary',
  ghostLight: 'btn-ghost-light',
  ghostDark: 'btn-ghost-dark',
};

const sizes = {
  md: 'text-sm',
  lg: 'text-[15px] px-7 py-4',
  sm: 'text-[13px] px-4 py-2.5',
};

export default function Button({
  as = 'link',
  href,
  variant = 'primary',
  size = 'md',
  children,
  className = '',
  arrow = false,
  icon: IconCmp,
  ...rest
}) {
  const classes = cn(variants[variant] || variants.primary, sizes[size], 'group', className);

  const content = (
    <>
      <span className="relative z-10 inline-flex items-center gap-2">
        {IconCmp ? <IconCmp size={16} strokeWidth={2} /> : null}
        {children}
        {arrow ? (
          <ArrowRight
            size={16}
            strokeWidth={2.2}
            className="transition-transform duration-300 ease-premium group-hover:translate-x-1"
          />
        ) : null}
      </span>
    </>
  );

  if (as === 'a') {
    return (
      <a href={href} className={classes} {...rest}>
        {content}
      </a>
    );
  }

  if (as === 'button') {
    return (
      <button className={classes} {...rest}>
        {content}
      </button>
    );
  }

  return (
    <Link href={href || '/'} className={classes} {...rest}>
      {content}
    </Link>
  );
}
