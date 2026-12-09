'use client';

import Link from 'next/link';
import Image from 'next/image';
import { cn } from '@/lib/utils';

const wordmark = 'Beltus Software';

/** Beltus Software wordmark paired with the orange and white brand mark. */
export default function Logo({ variant = 'dark', href = '/', className = '', showText = true, size = 34, tagline = 'Innovative Today, Transform Tomorrow.' }) {
  const light = variant === 'light';

  return (
    <Link
      href={href}
      aria-label={`${wordmark} — home`}
      className={cn('group inline-flex min-w-0 items-center gap-2.5', className)}
    >
      <span
        className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full transition-transform duration-500 ease-premium group-hover:scale-105"
        style={{ width: size, height: size, backgroundColor: '#FF3D0A' }}
      >
        <Image src="/logo.png" width={size} height={size} alt="" aria-hidden="true" />
      </span>
      {showText ? (
        <span className="flex min-w-0 flex-col leading-none">
          <span
            className={cn(
              'font-brand text-[21px] font-bold tracking-[-0.035em]',
              light ? 'text-white' : 'text-ink-900'
            )}
          >
            {wordmark}
          </span>
          <span className="mt-1 break-words text-[8px] font-semibold uppercase leading-snug tracking-[0.08em] text-mist-400">
            {tagline}
          </span>
        </span>
      ) : null}
    </Link>
  );
}
