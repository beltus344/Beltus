'use client';

import Link from 'next/link';
import Image from 'next/image';
import { cn } from '@/lib/utils';

/** Beltus wordmark paired with the orange and white brand mark. */
export default function Logo({ variant = 'dark', href = '/', className = '', showText = true, size = 34, tagline = 'Innovative Today, Transform Tomorrow.' }) {
  const light = variant === 'light';

  return (
    <Link
      href={href}
      aria-label="Beltus — home"
      className={cn('group inline-flex items-center gap-2.5', className)}
    >
      <span
        className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full transition-transform duration-500 ease-premium group-hover:scale-105"
        style={{ width: size, height: size, backgroundColor: '#FF3D0A' }}
      >
        <Image src="/logo.png" width={size} height={size} alt="" aria-hidden="true" />
      </span>
      {showText ? (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'font-brand text-[21px] font-bold tracking-[-0.035em]',
              light ? 'text-white' : 'text-ink-900'
            )}
          >
            Beltus
          </span>
          <span
            className={cn(
              'mt-1 whitespace-nowrap text-[8px] font-semibold uppercase tracking-[0.08em]',
              light ? 'text-mist-400' : 'text-mist-400'
            )}
          >
            {tagline}
          </span>
        </span>
      ) : null}
    </Link>
  );
}
