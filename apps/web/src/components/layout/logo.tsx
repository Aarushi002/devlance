import { brand } from '@devlance/shared';
import { Link } from 'react-router';
import { cn } from '../../lib/cn';

/**
 * Original mark: a ledger page (two ruled lines) cut by a code bracket. Drawn in SVG so it scales
 * and inherits the brand colour from tokens. The name comes from central brand configuration.
 */
export function LogoMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <rect x="1" y="1" width="22" height="22" rx="4" fill="var(--color-pine)" />
      <path
        d="M6 8.5h7M6 12h5M6 15.5h7"
        stroke="#f7f5f0"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M15.5 7.5 18.5 12l-3 4.5"
        stroke="#f7f5f0"
        strokeWidth="1.9"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({
  to = '/',
  className,
  inverted,
}: {
  to?: string;
  className?: string;
  inverted?: boolean;
}) {
  return (
    <Link
      to={to}
      className={cn('inline-flex items-center gap-2 rounded-sm', className)}
      aria-label={`${brand.name} home`}
    >
      <LogoMark />
      <span
        className={cn(
          'font-serif text-[1.2rem] font-semibold tracking-tight',
          inverted ? 'text-white' : 'text-ink',
        )}
      >
        {brand.name}
      </span>
    </Link>
  );
}
