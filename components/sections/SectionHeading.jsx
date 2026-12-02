import Reveal from '@/components/animations/Reveal';
import { cn } from '@/lib/utils';

export default function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'left',
  theme = 'light',
  className = '',
  children,
}) {
  const dark = theme === 'dark';
  const centered = align === 'center';

  return (
    <div
      className={cn(
        'max-w-3xl',
        centered && 'mx-auto text-center',
        className
      )}
    >
      {eyebrow ? (
        <Reveal>
          <span className={cn('eyebrow', dark ? 'eyebrow-dark' : 'eyebrow-light')}>{eyebrow}</span>
        </Reveal>
      ) : null}
      <Reveal delay={0.06}>
        <h2 className={cn('h2 mt-5', dark ? 'text-white' : 'text-ink-900')}>{title}</h2>
      </Reveal>
      {description ? (
        <Reveal delay={0.12}>
          <p className={cn('mt-4 max-w-2xl', dark ? 'lead-dark' : 'lead', centered && 'mx-auto')}>
            {description}
          </p>
        </Reveal>
      ) : null}
      {children}
    </div>
  );
}
