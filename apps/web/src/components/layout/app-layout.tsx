import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Dialog as RDialog } from 'radix-ui';
import {
  Bell,
  BriefcaseBusiness,
  Bookmark,
  FileText,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu as MenuIcon,
  PlusCircle,
  Search,
  Settings,
  Shield,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { Workspace } from '@devlance/shared';
import { get, put } from '../../lib/api';
import { authClient } from '../../lib/auth-client';
import { cn } from '../../lib/cn';
import { useRealtime, useRealtimeConnection } from '../../lib/realtime';
import { useAccount, useRefreshAccount, type Account } from '../../lib/session';
import { Avatar } from '../ui/data';
import { Loading } from '../ui/feedback';
import { DevBanner, SkipLink } from './public-layout';
import { Logo } from './logo';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  badge?: number;
}

function navFor(
  workspace: Workspace,
  unreadMessages: number,
  unreadNotifications: number,
): NavItem[] {
  const common: NavItem[] = [
    { to: '/app/contracts', label: 'Contracts', icon: <FolderKanban className="size-4" /> },
    {
      to: '/app/messages',
      label: 'Messages',
      icon: <Mail className="size-4" />,
      badge: unreadMessages,
    },
    {
      to: '/app/notifications',
      label: 'Notifications',
      icon: <Bell className="size-4" />,
      badge: unreadNotifications,
    },
  ];
  if (workspace === 'CLIENT') {
    return [
      { to: '/app', label: 'Overview', icon: <LayoutDashboard className="size-4" />, end: true },
      { to: '/app/client/jobs', label: 'My jobs', icon: <BriefcaseBusiness className="size-4" /> },
      { to: '/app/client/jobs/new', label: 'Post a job', icon: <PlusCircle className="size-4" /> },
      { to: '/freelancers', label: 'Find developers', icon: <Users className="size-4" /> },
      ...common,
    ];
  }
  return [
    { to: '/app', label: 'Overview', icon: <LayoutDashboard className="size-4" />, end: true },
    { to: '/jobs', label: 'Find work', icon: <Search className="size-4" /> },
    { to: '/app/proposals', label: 'Proposals', icon: <FileText className="size-4" /> },
    { to: '/app/invitations', label: 'Invitations', icon: <Inbox className="size-4" /> },
    { to: '/app/saved-jobs', label: 'Saved jobs', icon: <Bookmark className="size-4" /> },
    ...common,
    { to: '/app/profile', label: 'Profile & portfolio', icon: <UserRound className="size-4" /> },
  ];
}

function WorkspaceSwitcher({ account }: { account: Account }) {
  const refresh = useRefreshAccount();
  const navigate = useNavigate();
  const switchTo = useMutation({
    mutationFn: (workspace: Workspace) => put('/me/workspace', { workspace }),
    onSuccess: async () => {
      await refresh();
      navigate('/app');
    },
  });
  const current =
    account.activeWorkspace ?? (account.capabilities.client ? 'CLIENT' : 'FREELANCER');
  const options: { value: Workspace; label: string; enabled: boolean }[] = [
    { value: 'CLIENT', label: 'Hiring', enabled: account.capabilities.client },
    { value: 'FREELANCER', label: 'Freelancing', enabled: account.capabilities.freelancer },
  ];
  return (
    <div
      role="group"
      aria-label="Workspace"
      className="grid grid-cols-2 rounded-sm border border-line bg-paper p-0.5 text-xs"
    >
      {options.map((o) =>
        o.enabled ? (
          <button
            key={o.value}
            type="button"
            aria-pressed={current === o.value}
            onClick={() => current !== o.value && switchTo.mutate(o.value)}
            className={cn(
              'rounded-xs px-2 py-1.5 font-medium',
              current === o.value
                ? 'bg-surface text-ink shadow-raised'
                : 'text-ink-3 hover:text-ink',
            )}
          >
            {o.label}
          </button>
        ) : (
          <Link
            key={o.value}
            to="/app/onboarding"
            className="rounded-xs px-2 py-1.5 text-center text-ink-3 hover:text-ink"
          >
            + {o.label}
          </Link>
        ),
      )}
    </div>
  );
}

function ConnectionDot() {
  const status = useRealtime((s) => s.status);
  if (status === 'connected' || status === 'idle') return null;
  return (
    <p role="status" className="px-3 text-2xs text-warning">
      {status === 'offline' ? 'Offline — live updates paused' : 'Reconnecting…'}
    </p>
  );
}

function Sidebar({ account, onNavigate }: { account: Account; onNavigate?: () => void }) {
  const workspace =
    account.activeWorkspace ?? (account.capabilities.client ? 'CLIENT' : 'FREELANCER');
  const unread = useQuery({
    queryKey: ['unread-messages'],
    queryFn: () => get<{ unread: number }>('/conversations/unread-count'),
    refetchInterval: 60_000,
  });
  const items = navFor(workspace, unread.data?.unread ?? 0, account.unreadNotifications);
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="px-3 pt-4">
        <Logo to="/app" />
      </div>
      {account.capabilities.client || account.capabilities.freelancer ? (
        <div className="px-3">
          <WorkspaceSwitcher account={account} />
        </div>
      ) : null}
      <nav aria-label="Workspace" className="flex-1 overflow-y-auto px-2">
        <ul className="space-y-0.5">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm',
                    isActive
                      ? 'bg-surface font-medium text-ink shadow-raised'
                      : 'text-ink-2 hover:bg-surface/70 hover:text-ink',
                  )
                }
              >
                <span className="text-ink-3" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="flex-1">{item.label}</span>
                {item.badge ? (
                  <span
                    className="tabular rounded-xs bg-ochre-soft px-1.5 text-2xs font-semibold text-ochre-ink"
                    aria-label={`${item.badge} unread`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <ConnectionDot />
      <div className="space-y-0.5 border-t border-line px-2 py-3">
        {account.staff ? (
          <NavLink
            to="/admin"
            onClick={onNavigate}
            className="flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm text-ink-2 hover:bg-surface/70 hover:text-ink"
          >
            <Shield className="size-4 text-ink-3" aria-hidden="true" /> Administration
          </NavLink>
        ) : null}
        <NavLink
          to="/app/settings"
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm',
              isActive
                ? 'bg-surface font-medium text-ink'
                : 'text-ink-2 hover:bg-surface/70 hover:text-ink',
            )
          }
        >
          <Settings className="size-4 text-ink-3" aria-hidden="true" /> Settings
        </NavLink>
        <button
          type="button"
          onClick={async () => {
            await authClient.signOut();
            window.location.assign('/');
          }}
          className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm text-ink-2 hover:bg-surface/70 hover:text-ink"
        >
          <LogOut className="size-4 text-ink-3" aria-hidden="true" /> Sign out
        </button>
        <div className="flex items-center gap-2.5 px-2.5 pt-2">
          <Avatar name={account.name} size={28} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{account.name}</p>
            <p className="truncate text-2xs text-ink-3">{account.email}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function VerifyEmailNotice({ account }: { account: Account }) {
  const [sent, setSent] = useState(false);
  return (
    <div className="border-b border-warning/25 bg-warning-soft px-4 py-2.5 text-sm text-warning sm:px-8">
      Verify <strong>{account.email}</strong> to post jobs, send proposals and message other users.{' '}
      <button
        type="button"
        className="font-medium underline underline-offset-2"
        onClick={async () => {
          await authClient.sendVerificationEmail({ email: account.email, callbackURL: '/app' });
          setSent(true);
        }}
      >
        {sent ? 'Email sent' : 'Resend verification email'}
      </button>
    </div>
  );
}

/** Authenticated workspace shell. Route protection here is UX only; the API enforces access. */
export default function AppLayout() {
  const { data: account, isLoading } = useAccount();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  useRealtimeConnection(!!account?.emailVerified);
  useEffect(() => setMobileOpen(false), [location.pathname]);

  if (isLoading)
    return (
      <div className="p-8">
        <Loading label="Loading your workspace" />
      </div>
    );
  if (!account)
    return (
      <Navigate
        to={`/sign-in?redirect=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  const needsOnboarding = !account.capabilities.client && !account.capabilities.freelancer;
  if (
    needsOnboarding &&
    location.pathname !== '/app/onboarding' &&
    !location.pathname.startsWith('/app/settings')
  ) {
    return <Navigate to="/app/onboarding" replace />;
  }

  return (
    <div className="min-h-dvh bg-paper">
      <SkipLink />
      <DevBanner />
      <div className="flex">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-line bg-sunken/60 lg:block">
          <Sidebar account={account} />
        </aside>
        <div className="min-w-0 flex-1">
          <div className="sticky top-0 z-[var(--z-header)] flex h-14 items-center justify-between border-b border-line bg-paper/95 px-4 lg:hidden">
            <Logo to="/app" />
            <RDialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
              <RDialog.Trigger className="rounded-sm p-2" aria-label="Open navigation">
                <MenuIcon className="size-5" />
              </RDialog.Trigger>
              <RDialog.Portal>
                <RDialog.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-ink/40" />
                <RDialog.Content className="fixed inset-y-0 left-0 z-[var(--z-dialog)] w-72 max-w-[85vw] border-r border-line bg-paper shadow-overlay">
                  <RDialog.Title className="sr-only">Navigation</RDialog.Title>
                  <RDialog.Close
                    className="absolute right-3 top-4 rounded-sm p-1"
                    aria-label="Close navigation"
                  >
                    <X className="size-5" />
                  </RDialog.Close>
                  <Sidebar account={account} onNavigate={() => setMobileOpen(false)} />
                </RDialog.Content>
              </RDialog.Portal>
            </RDialog.Root>
          </div>
          {!account.emailVerified ? <VerifyEmailNotice account={account} /> : null}
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-[72rem] px-4 py-6 outline-none sm:px-8 sm:py-8"
          >
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
