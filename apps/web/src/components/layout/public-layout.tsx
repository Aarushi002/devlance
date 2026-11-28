import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { Menu as MenuIcon, X } from 'lucide-react';
import { brand } from '@devlance/shared';
import { authClient } from '../../lib/auth-client';
import { cn } from '../../lib/cn';
import { useAccount } from '../../lib/session';
import { ButtonLink } from '../ui/button';
import { Menu } from '../ui/overlay';
import { Avatar } from '../ui/data';
import { Logo } from './logo';

const NAV = [
  { to: '/jobs', label: 'Find work' },
  { to: '/freelancers', label: 'Hire developers' },
  { to: '/categories', label: 'Services' },
  { to: '/how-it-works', label: 'How it works' },
];

export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only z-[var(--z-toast)] rounded-sm bg-pine px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
    >
      Skip to main content
    </a>
  );
}

export function DevBanner() {
  if (import.meta.env.VITE_PUBLIC_ENV !== 'development' && import.meta.env.MODE !== 'development')
    return null;
  return (
    <div className="bg-ochre-soft px-4 py-1 text-center text-2xs font-medium text-ochre-ink">
      Local development environment · all people, companies and activity shown are sample data
    </div>
  );
}

function AccountArea() {
  const { data: account, isLoading } = useAccount();
  const navigate = useNavigate();
  if (isLoading) return <div className="h-9 w-40" aria-hidden="true" />;
  if (!account) {
    return (
      <div className="flex items-center gap-2">
        <ButtonLink to="/sign-in" variant="ghost" size="sm">
          Sign in
        </ButtonLink>
        <ButtonLink to="/sign-up" size="sm">
          Join {brand.name}
        </ButtonLink>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <ButtonLink to="/app" size="sm" variant="secondary">
        Dashboard
      </ButtonLink>
      <Menu
        trigger={
          <button type="button" className="rounded-sm" aria-label="Account menu">
            <Avatar name={account.name} size={32} />
          </button>
        }
        items={[
          { label: 'Settings', onSelect: () => navigate('/app/settings') },
          {
            label: 'Sign out',
            onSelect: async () => {
              await authClient.signOut();
              window.location.assign('/');
            },
          },
        ]}
      />
    </div>
  );
}

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-[var(--z-header)] border-b border-line bg-paper/95 backdrop-blur-[2px]">
      <div className="mx-auto flex h-16 max-w-[var(--container-page)] items-center justify-between gap-6 px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Logo />
          <nav aria-label="Primary" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        'rounded-sm px-3 py-2 text-sm hover:text-ink',
                        isActive ? 'font-medium text-ink' : 'text-ink-2',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="hidden lg:block">
          <AccountArea />
        </div>
        <button
          type="button"
          className="rounded-sm p-2 text-ink lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" /> : <MenuIcon className="size-5" />}
        </button>
      </div>
      <div
        id="mobile-nav"
        hidden={!open}
        className="border-t border-line bg-paper px-4 pb-5 pt-3 lg:hidden"
      >
        <nav aria-label="Mobile">
          <ul className="flex flex-col">
            {NAV.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  onClick={() => setOpen(false)}
                  className="block border-b border-line py-3 text-base text-ink"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-4">
          <AccountArea />
        </div>
      </div>
    </header>
  );
}

const FOOTER = [
  {
    heading: 'Marketplace',
    links: [
      ['Browse jobs', '/jobs'],
      ['Find developers', '/freelancers'],
      ['Service categories', '/categories'],
      ['How it works', '/how-it-works'],
    ],
  },
  {
    heading: 'Company',
    links: [
      ['About', '/about'],
      ['Contact', '/contact'],
      ['Help centre', '/help'],
      ['Trust and safety', '/trust-and-safety'],
    ],
  },
  {
    heading: 'Policies',
    links: [
      ['Terms of service', '/legal/terms'],
      ['Privacy policy', '/legal/privacy'],
      ['Cookie policy', '/legal/cookies'],
      ['Community guidelines', '/legal/community-guidelines'],
      ['Payments disclaimer', '/legal/payments-disclaimer'],
    ],
  },
] as const;

export function PublicFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[var(--container-page)] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-3 text-sm text-ink-3">{brand.description}</p>
          <p className="mt-4 text-xs text-ink-3">
            {brand.name} does not process or hold payments. Clients and freelancers agree payment
            terms directly.{' '}
            <Link to="/legal/payments-disclaimer" className="underline underline-offset-2">
              Read the disclaimer
            </Link>
            .
          </p>
        </div>
        {FOOTER.map((col) => (
          <nav key={col.heading} aria-label={col.heading}>
            <h2 className="text-2xs font-semibold uppercase tracking-wide text-ink-3">
              {col.heading}
            </h2>
            <ul className="mt-3 space-y-2">
              {col.links.map(([label, to]) => (
                <li key={to}>
                  <Link to={to} className="text-sm text-ink-2 hover:text-ink hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-[var(--container-page)] px-4 py-5 text-xs text-ink-3 sm:px-6">
          © {new Date().getFullYear()} {brand.company.legalName}. Policies shown are drafts pending
          legal review.
        </p>
      </div>
    </footer>
  );
}

export default function PublicLayout() {
  return (
    <>
      <SkipLink />
      <DevBanner />
      <PublicHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
      <PublicFooter />
    </>
  );
}
