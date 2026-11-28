import { Link, Outlet } from 'react-router';
import { brand } from '@devlance/shared';
import { Logo } from '../../components/layout/logo';
import { DevBanner, SkipLink } from '../../components/layout/public-layout';

/** Focused frame for authentication screens: no marketing navigation, one task per page. */
export default function AuthLayout() {
  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <DevBanner />
      <div className="mx-auto grid min-h-[calc(100dvh-1.5rem)] max-w-5xl lg:grid-cols-[1fr_24rem]">
        <div className="flex flex-col px-5 py-8 sm:px-10">
          <Logo />
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10 outline-none"
          >
            <Outlet />
          </main>
          <p className="text-xs text-ink-3">
            By continuing you agree to the{' '}
            <Link to="/legal/terms" className="underline">
              terms
            </Link>{' '}
            and{' '}
            <Link to="/legal/privacy" className="underline">
              privacy policy
            </Link>{' '}
            (drafts).
          </p>
        </div>
        <aside className="hidden border-l border-line bg-surface px-10 py-16 lg:block">
          <p className="font-mono text-xs uppercase tracking-wider text-pine">{brand.name}</p>
          <p className="mt-4 font-serif text-xl font-semibold leading-snug">
            Software work, scoped properly and delivered in milestones.
          </p>
          <ul className="mt-8 space-y-4 text-sm text-ink-2">
            <li className="border-t border-line pt-4">
              Proposals, contracts and messages are private to the people involved.
            </li>
            <li className="border-t border-line pt-4">
              Every account verifies its email address before taking part.
            </li>
            <li className="border-t border-line pt-4">
              Payments are agreed directly between client and developer.
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}

export function AuthHeading({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-8">
      <h1 className="font-serif text-2xl font-semibold">{title}</h1>
      {description ? <p className="mt-2 text-sm text-ink-2">{description}</p> : null}
    </div>
  );
}

/** Only in-app relative paths are accepted as post-login destinations (no open redirects). */
export function safeRedirect(value: string | null, fallback = '/app'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
    return fallback;
  return value;
}
