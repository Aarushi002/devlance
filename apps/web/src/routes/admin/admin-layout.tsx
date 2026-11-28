import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { privateMeta } from '../../lib/seo';
import { cn } from '../../lib/cn';
import { hasPermission, useAccount } from '../../lib/session';
import { Alert, Loading } from '../../components/ui/feedback';
import { ButtonLink } from '../../components/ui/button';
import { LogoMark } from '../../components/layout/logo';
import { SkipLink } from '../../components/layout/public-layout';

export const meta = () => privateMeta('Administration');

const NAV = [
  { to: '/admin', label: 'Overview', permission: 'metrics.read', end: true },
  { to: '/admin/reports', label: 'Reports', permission: 'reports.read' },
  { to: '/admin/users', label: 'Users', permission: 'users.read' },
  { to: '/admin/jobs', label: 'Jobs', permission: 'jobs.moderate' },
  { to: '/admin/reviews', label: 'Reviews', permission: 'reviews.moderate' },
  { to: '/admin/taxonomy', label: 'Categories & skills', permission: 'taxonomy.manage' },
  { to: '/admin/security', label: 'Security events', permission: 'security.read' },
  { to: '/admin/audit', label: 'Audit log', permission: 'audit.read' },
  { to: '/admin/settings', label: 'Platform settings', permission: 'settings.manage' },
  { to: '/admin/staff', label: 'Staff & roles', permission: 'admins.manage' },
];

/**
 * Admin shell. Hiding navigation is a convenience only: every admin API route independently
 * checks the permission, TOTP and session age, and answers 404 to non-staff.
 */
export default function AdminLayout() {
  const { data: account, isLoading } = useAccount();
  const location = useLocation();
  if (isLoading)
    return (
      <div className="p-8">
        <Loading />
      </div>
    );
  if (!account)
    return <Navigate to={`/sign-in?redirect=${encodeURIComponent(location.pathname)}`} replace />;
  if (!account.staff) return <Navigate to="/app" replace />;
  const items = NAV.filter((n) => hasPermission(account, n.permission));
  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <header className="border-b border-ink/10 bg-ink text-white">
        <div className="flex h-12 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <LogoMark size={20} />
            <span className="text-sm font-semibold">Administration</span>
            <span className="hidden text-2xs text-white/60 sm:inline">
              {account.staff.roles.join(', ')}
            </span>
          </div>
          <Link
            to="/app"
            className="inline-flex items-center gap-1 text-xs text-white/80 hover:text-white"
          >
            <ArrowLeft className="size-3.5" /> Back to app
          </Link>
        </div>
      </header>
      <div className="flex flex-col lg:flex-row">
        <nav
          aria-label="Administration"
          className="border-b border-line bg-sunken/60 lg:min-h-[calc(100dvh-3rem)] lg:w-56 lg:border-b-0 lg:border-r"
        >
          <ul className="flex gap-1 overflow-x-auto p-2 lg:flex-col">
            {items.map((n) => (
              <li key={n.to} className="shrink-0">
                <NavLink
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    cn(
                      'block rounded-sm px-3 py-2 text-sm',
                      isActive
                        ? 'bg-surface font-medium text-ink shadow-raised'
                        : 'text-ink-2 hover:bg-surface/70',
                    )
                  }
                >
                  {n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-8">
          {!account.twoFactorEnabled ? (
            <Alert
              tone="warning"
              title="Two-factor authentication required"
              action={
                <ButtonLink to="/app/settings" size="sm">
                  Set it up
                </ButtonLink>
              }
            >
              Administrator tools are locked until you turn on two-factor authentication in Settings
              → Security.
            </Alert>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
