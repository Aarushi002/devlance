import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  staffPermissionLabels,
  staffPermissionValues,
  type StaffPermission,
} from '@devlance/shared';
import { ApiError, del, get, patch, post, put, qs } from '../../lib/api';
import { formatDate, formatDateTime, timeAgo } from '../../lib/format';
import { hasPermission, useAccount } from '../../lib/session';
import { Button } from '../../components/ui/button';
import {
  DefinitionList,
  Metric,
  MetricStrip,
  PageHeader,
  Pagination,
  Section,
  Status,
  Table,
} from '../../components/ui/data';
import { Alert, EmptyState, ErrorState, Loading, SkeletonRows } from '../../components/ui/feedback';
import { Checkbox, Field, Input, Select, Textarea } from '../../components/ui/field';
import { ConfirmDialog, Dialog } from '../../components/ui/overlay';
import { toast } from '../../components/ui/toast';

interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

const onError = (e: unknown) =>
  toast.error(
    'Action failed',
    e instanceof ApiError
      ? e.code === 'REAUTH_REQUIRED'
        ? 'Sign in again (within 10 minutes) to perform this action.'
        : e.message
      : undefined,
  );

// ------------------------------------------------------------------ overview

interface Overview {
  users: {
    total: number;
    activeLast30Days: number;
    clients: number;
    freelancers: number;
    suspended: number;
  };
  jobs: { published: number };
  contracts: { active: number; pending: number; completed: number };
  activity: { proposalsLast30Days: number; messagesLast30Days: number };
  moderation: { openReports: number; overdueReports: number };
  signupsLast30Days: { day: string; count: number }[];
  recentAdminActivity:
    | {
        id: string;
        actorLabel: string;
        action: string;
        targetType: string | null;
        createdAt: string;
      }[]
    | null;
  health: { database: boolean; malwareScanner: boolean };
}

export function OverviewPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => get<Overview>('/admin/overview'),
    refetchInterval: 60_000,
  });
  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorState error={error} />;
  return (
    <>
      <PageHeader
        title="Overview"
        description="Live figures from the production database. Nothing here is estimated."
      />
      <MetricStrip>
        <Metric
          label="Registered users"
          value={data.users.total.toLocaleString()}
          hint={`${data.users.activeLast30Days} signed in, last 30 days`}
          to="/admin/users"
        />
        <Metric label="Published jobs" value={data.jobs.published} to="/admin/jobs" />
        <Metric
          label="Active contracts"
          value={data.contracts.active}
          hint={`${data.contracts.pending} awaiting acceptance`}
        />
        <Metric
          label="Open reports"
          value={data.moderation.openReports}
          hint={
            data.moderation.overdueReports
              ? `${data.moderation.overdueReports} past 48 h target`
              : 'All within target'
          }
          to="/admin/reports"
        />
      </MetricStrip>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <Section title="Sign-ups, last 30 days">
          <div className="h-64 px-2 py-4">
            {data.signupsLast30Days.length === 0 ? (
              <p className="px-3 text-sm text-ink-3">No sign-ups in this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.signupsLast30Days} margin={{ left: 0, right: 8 }}>
                  <CartesianGrid stroke="var(--color-line)" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tickFormatter={(d: string) => d.slice(5)}
                    tick={{ fontSize: 11, fill: 'var(--color-ink-3)' }}
                    stroke="var(--color-line)"
                  />
                  <YAxis
                    allowDecimals={false}
                    width={28}
                    tick={{ fontSize: 11, fill: 'var(--color-ink-3)' }}
                    stroke="var(--color-line)"
                  />
                  <ChartTooltip cursor={{ fill: 'var(--color-sunken)' }} />
                  <Bar
                    dataKey="count"
                    name="Sign-ups"
                    fill="var(--color-pine)"
                    radius={[2, 2, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          <table className="sr-only">
            <caption>Sign-ups per day</caption>
            <tbody>
              {data.signupsLast30Days.map((d) => (
                <tr key={d.day}>
                  <td>{d.day}</td>
                  <td>{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        <div className="space-y-6">
          <Section title="Accounts">
            <DefinitionList
              items={[
                { term: 'Clients', value: data.users.clients },
                { term: 'Freelancers', value: data.users.freelancers },
                { term: 'Suspended', value: data.users.suspended },
                { term: 'Completed contracts', value: data.contracts.completed },
                { term: 'Proposals (30 d)', value: data.activity.proposalsLast30Days },
                { term: 'Messages (30 d)', value: data.activity.messagesLast30Days },
              ]}
            />
          </Section>
          <Section title="System health">
            <DefinitionList
              items={[
                {
                  term: 'Database',
                  value: (
                    <Status tone={data.health.database ? 'success' : 'danger'}>
                      {data.health.database ? 'Reachable' : 'Unreachable'}
                    </Status>
                  ),
                },
                {
                  term: 'Malware scanner',
                  value: (
                    <Status tone={data.health.malwareScanner ? 'success' : 'danger'}>
                      {data.health.malwareScanner ? 'Responding' : 'Not responding'}
                    </Status>
                  ),
                },
              ]}
            />
          </Section>
          {data.recentAdminActivity ? (
            <Section
              title="Recent administrative activity"
              action={
                <Link to="/admin/audit" className="text-xs text-pine hover:underline">
                  Audit log
                </Link>
              }
            >
              <ul className="divide-y divide-line">
                {data.recentAdminActivity.map((a) => (
                  <li key={a.id} className="px-5 py-2.5 text-sm">
                    <span className="font-mono text-xs">{a.action}</span>
                    <p className="text-2xs text-ink-3">
                      {a.actorLabel} · {timeAgo(a.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ users

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  status: string;
  twoFactorEnabled: boolean;
  createdAt: string;
  isClient: boolean;
  isFreelancer: boolean;
  staffRoles: string[];
}

const statusTone = (s: string) =>
  s === 'ACTIVE' ? 'success' : s === 'SUSPENDED' ? 'danger' : 'warning';

export function UsersPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const query = {
    q: params.get('q') ?? undefined,
    status: params.get('status') ?? undefined,
    capability: params.get('capability') ?? undefined,
    page: params.get('page') ?? '1',
  };
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'users', query],
    queryFn: () => get<Page<AdminUserRow>>(`/admin/users${qs(query)}`),
    placeholderData: keepPreviousData,
  });
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v);
    else n.delete(k);
    if (k !== 'page') n.delete('page');
    setParams(n);
  };
  return (
    <>
      <PageHeader title="Users" />
      <form
        className="mb-4 grid gap-2 sm:grid-cols-[1fr_10rem_10rem_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          set('q', q);
        }}
      >
        <Input
          aria-label="Search by name or email"
          placeholder="Name or email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          aria-label="Status"
          value={params.get('status') ?? ''}
          onChange={(e) => set('status', e.target.value)}
        >
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="PENDING_DELETION">Pending deletion</option>
          <option value="DELETED">Deleted</option>
        </Select>
        <Select
          aria-label="Type"
          value={params.get('capability') ?? ''}
          onChange={(e) => set('capability', e.target.value)}
        >
          <option value="">Any type</option>
          <option value="client">Clients</option>
          <option value="freelancer">Freelancers</option>
          <option value="staff">Staff</option>
        </Select>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {isLoading ? <SkeletonRows /> : null}
      {error ? <ErrorState error={error} /> : null}
      {data ? (
        <Table
          caption="Users"
          rows={data.items}
          rowKey={(u) => u.id}
          empty={<EmptyState title="No users match" />}
          columns={[
            {
              header: 'User',
              cell: (u) => (
                <Link to={`/admin/users/${u.id}`} className="hover:underline">
                  <span className="block font-medium">{u.name}</span>
                  <span className="block text-xs text-ink-3">{u.email}</span>
                </Link>
              ),
            },
            {
              header: 'Type',
              cell: (u) => (
                <span className="text-xs text-ink-2">
                  {[u.isClient && 'Client', u.isFreelancer && 'Freelancer', ...u.staffRoles]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </span>
              ),
            },
            {
              header: 'Joined',
              hideOnMobile: true,
              cell: (u) => <span className="text-ink-3">{formatDate(u.createdAt)}</span>,
            },
            {
              header: 'Status',
              cell: (u) => (
                <Status tone={statusTone(u.status)}>
                  {u.status.replace('_', ' ').toLowerCase()}
                </Status>
              ),
            },
          ]}
        />
      ) : null}
      {data ? (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onPage={(p) => set('page', String(p))}
        />
      ) : null}
    </>
  );
}

export function UserPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const { data: account } = useAccount();
  const {
    data: u,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: () =>
      get<
        Omit<AdminUserRow, 'staffRoles'> & {
          suspendedAt: string | null;
          deletionRequestedAt: string | null;
          clientProfile: { displayName: string; companyName: string | null } | null;
          freelancerProfile: { headline: string; visibility: string } | null;
          staffRoles: { role: { id: string; name: string } }[];
          activeSessions: number;
          jobsPosted: number;
          reportsAgainst: number;
          securityEvents:
            { id: string; type: string; ip: string | null; createdAt: string }[] | null;
          auditHistory:
            | {
                id: string;
                actorLabel: string;
                action: string;
                reason: string | null;
                createdAt: string;
              }[]
            | null;
        }
      >(`/admin/users/${id}`),
  });
  const act = useMutation({
    mutationFn: ({ action, reason }: { action: 'suspend' | 'reactivate'; reason: string }) =>
      post(`/admin/users/${id}/${action}`, { reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast.success('Account updated');
    },
    onError,
  });
  if (isLoading) return <Loading />;
  if (error || !u) return <ErrorState error={error} />;
  const canSuspend = hasPermission(account, 'users.suspend') && account?.id !== u.id;
  return (
    <>
      <PageHeader
        title={u.name}
        description={u.email}
        breadcrumbs={[{ label: 'Users', to: '/admin/users' }, { label: u.name }]}
        actions={
          canSuspend ? (
            u.status === 'ACTIVE' ? (
              <ConfirmDialog
                trigger={<Button variant="danger">Suspend account</Button>}
                title={`Suspend ${u.name}?`}
                description="They are signed out everywhere immediately and cannot sign in. They are emailed the reason."
                confirmLabel="Suspend"
                tone="danger"
                requireReason
                pending={act.isPending}
                onConfirm={(reason) => act.mutateAsync({ action: 'suspend', reason })}
              />
            ) : u.status !== 'DELETED' ? (
              <ConfirmDialog
                trigger={<Button>Reactivate account</Button>}
                title={`Reactivate ${u.name}?`}
                description="They will be able to sign in again."
                confirmLabel="Reactivate"
                requireReason
                pending={act.isPending}
                onConfirm={(reason) => act.mutateAsync({ action: 'reactivate', reason })}
              />
            ) : null
          ) : null
        }
      />
      <Alert tone="info" className="mb-6">
        Administrators can see account information, not private messages, proposals or files. Use
        the evidence attached to reports for moderation decisions.
      </Alert>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Account">
          <DefinitionList
            items={[
              {
                term: 'Status',
                value: <Status tone={statusTone(u.status)}>{u.status.toLowerCase()}</Status>,
              },
              { term: 'Email verified', value: u.emailVerified ? 'Yes' : 'No' },
              { term: 'Two-factor', value: u.twoFactorEnabled ? 'On' : 'Off' },
              { term: 'Joined', value: formatDateTime(u.createdAt) },
              { term: 'Active sessions', value: u.activeSessions },
              { term: 'Jobs posted', value: u.jobsPosted },
              { term: 'Reports against', value: u.reportsAgainst },
              {
                term: 'Staff roles',
                value: u.staffRoles.map((r) => r.role.name).join(', ') || '—',
              },
              ...(u.suspendedAt
                ? [{ term: 'Suspended', value: formatDateTime(u.suspendedAt) }]
                : []),
              ...(u.deletionRequestedAt
                ? [{ term: 'Deletion requested', value: formatDateTime(u.deletionRequestedAt) }]
                : []),
            ]}
          />
        </Section>
        <Section title="Profiles">
          <DefinitionList
            items={[
              {
                term: 'Client',
                value: u.clientProfile
                  ? `${u.clientProfile.displayName}${u.clientProfile.companyName ? `, ${u.clientProfile.companyName}` : ''}`
                  : '—',
              },
              {
                term: 'Freelancer',
                value: u.freelancerProfile ? (
                  <Link to={`/freelancers/${u.id}`} className="hover:underline">
                    {u.freelancerProfile.headline || 'Profile'} (
                    {u.freelancerProfile.visibility.toLowerCase()})
                  </Link>
                ) : (
                  '—'
                ),
              },
            ]}
          />
        </Section>
        {u.securityEvents ? (
          <Section title="Security events">
            <ul className="divide-y divide-line">
              {u.securityEvents.map((e) => (
                <li key={e.id} className="flex justify-between gap-3 px-5 py-2 text-xs">
                  <span className="font-mono">{e.type}</span>
                  <span className="text-ink-3">
                    {e.ip ?? ''} · {formatDateTime(e.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {u.auditHistory ? (
          <Section title="Administrative history">
            <ul className="divide-y divide-line">
              {u.auditHistory.length === 0 ? (
                <li className="px-5 py-3 text-sm text-ink-3">None.</li>
              ) : null}
              {u.auditHistory.map((a) => (
                <li key={a.id} className="px-5 py-2 text-xs">
                  <span className="font-mono">{a.action}</span> by {a.actorLabel} ·{' '}
                  {formatDateTime(a.createdAt)}
                  {a.reason ? <p className="text-ink-3">“{a.reason}”</p> : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ jobs / reviews moderation

export function JobsModerationPage() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const query = {
    moderation: params.get('moderation') ?? undefined,
    reported: params.get('reported') ?? undefined,
    page: params.get('page') ?? '1',
  };
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'jobs', query],
    queryFn: () =>
      get<
        Page<{
          id: string;
          title: string;
          status: string;
          moderationState: string;
          moderationNote: string | null;
          publishedAt: string | null;
          proposalCount: number;
          client: { id: string; name: string };
        }>
      >(`/admin/jobs${qs(query)}`),
  });
  const act = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: string; reason: string }) =>
      post(`/admin/jobs/${id}/${action}`, { reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'jobs'] });
      toast.success('Job updated');
    },
    onError,
  });
  return (
    <>
      <PageHeader
        title="Jobs"
        description="Remove listings that break the policies. Removed jobs disappear from public pages."
      />
      <div className="mb-4 flex gap-2">
        <Select
          aria-label="Moderation state"
          className="w-48"
          value={params.get('moderation') ?? ''}
          onChange={(e) => setParams(e.target.value ? { moderation: e.target.value } : {})}
        >
          <option value="">All listings</option>
          <option value="ACTIVE">Visible</option>
          <option value="REMOVED">Removed</option>
        </Select>
        <Checkbox
          label="Only reported"
          checked={params.get('reported') === 'true'}
          onChange={(e) => setParams(e.target.checked ? { reported: 'true' } : {})}
        />
      </div>
      {isLoading ? <SkeletonRows /> : null}
      {data ? (
        <Table
          caption="Jobs"
          rows={data.items}
          rowKey={(j) => j.id}
          empty={<EmptyState title="No jobs" />}
          columns={[
            {
              header: 'Job',
              cell: (j) => (
                <Link to={`/jobs/${j.id}`} className="font-medium hover:underline">
                  {j.title}
                </Link>
              ),
            },
            {
              header: 'Client',
              cell: (j) => (
                <Link to={`/admin/users/${j.client.id}`} className="text-ink-2 hover:underline">
                  {j.client.name}
                </Link>
              ),
            },
            {
              header: 'Status',
              cell: (j) => (
                <span className="text-xs">
                  {j.status.toLowerCase()} · {j.proposalCount} proposals
                </span>
              ),
            },
            {
              header: 'Listing',
              cell: (j) =>
                j.moderationState === 'REMOVED' ? (
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="secondary">
                        Restore
                      </Button>
                    }
                    title="Restore this listing?"
                    description="It becomes visible again."
                    confirmLabel="Restore"
                    requireReason
                    onConfirm={(reason) => act.mutateAsync({ id: j.id, action: 'restore', reason })}
                  />
                ) : (
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="ghost">
                        Remove
                      </Button>
                    }
                    title="Remove this listing?"
                    description="It is hidden from all public pages."
                    confirmLabel="Remove"
                    tone="danger"
                    requireReason
                    onConfirm={(reason) => act.mutateAsync({ id: j.id, action: 'remove', reason })}
                  />
                ),
            },
          ]}
        />
      ) : null}
      {data ? (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onPage={(p) => setParams({ ...Object.fromEntries(params), page: String(p) })}
        />
      ) : null}
    </>
  );
}

export function ReviewsModerationPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'reviews', page],
    queryFn: () =>
      get<
        Page<{
          id: string;
          rating: number;
          body: string;
          publishedAt: string;
          moderationState: string;
          reviewer: { name: string };
          reviewee: { name: string };
        }>
      >(`/admin/reviews?page=${page}`),
  });
  const act = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: string; reason: string }) =>
      post(`/admin/reviews/${id}/${action}`, { reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] });
      toast.success('Review updated');
    },
    onError,
  });
  return (
    <>
      <PageHeader
        title="Reviews"
        description="Hide reviews that contain abuse, personal data or fraud. Ratings are recalculated automatically."
      />
      {isLoading ? <SkeletonRows /> : null}
      <ul className="divide-y divide-line rounded-md border border-line bg-surface empty:hidden">
        {data?.items.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm">
                <strong>{r.reviewer.name}</strong> → {r.reviewee.name} · {r.rating}/5 ·{' '}
                {formatDate(r.publishedAt)}
              </p>
              <p className="user-text mt-1 text-sm text-ink-2">{r.body}</p>
            </div>
            {r.moderationState === 'ACTIVE' ? (
              <ConfirmDialog
                trigger={
                  <Button size="sm" variant="ghost">
                    Hide
                  </Button>
                }
                title="Hide this review?"
                description="It no longer appears on profiles or in ratings."
                confirmLabel="Hide"
                tone="danger"
                requireReason
                onConfirm={(reason) => act.mutateAsync({ id: r.id, action: 'hide', reason })}
              />
            ) : (
              <ConfirmDialog
                trigger={
                  <Button size="sm" variant="secondary">
                    Restore
                  </Button>
                }
                title="Restore this review?"
                description="It appears on the profile again."
                confirmLabel="Restore"
                requireReason
                onConfirm={(reason) => act.mutateAsync({ id: r.id, action: 'restore', reason })}
              />
            )}
          </li>
        ))}
      </ul>
      {data && data.items.length === 0 ? <EmptyState title="No published reviews" /> : null}
      {data ? (
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ reports

interface ReportRow {
  id: string;
  targetType: string;
  targetId: string;
  targetUserId: string | null;
  category: string;
  status: string;
  dueAt: string;
  createdAt: string;
}

function ReportDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: account } = useAccount();
  const [note, setNote] = useState('');
  const { data: r } = useQuery({
    queryKey: ['admin', 'report', id],
    queryFn: () =>
      get<
        ReportRow & {
          details: string;
          evidenceSnapshot: Record<string, string | null>;
          resolutionNote: string | null;
          reporter: { name: string } | null;
          targetUser: { id: string; name: string; status: string } | null;
        }
      >(`/admin/reports/${id}`),
  });
  const resolve = useMutation({
    mutationFn: (status: string) => patch(`/admin/reports/${id}`, { status, resolutionNote: note }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast.success('Report updated');
      onClose();
    },
    onError,
  });
  const manage = hasPermission(account, 'reports.manage');
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title="Report"
      footer={
        manage && r && !['ACTIONED', 'DISMISSED'].includes(r.status) ? (
          <>
            <Button variant="secondary" onClick={() => resolve.mutate('IN_REVIEW')}>
              Mark in review
            </Button>
            <Button variant="secondary" onClick={() => resolve.mutate('DISMISSED')}>
              Dismiss
            </Button>
            <Button onClick={() => resolve.mutate('ACTIONED')}>Mark actioned</Button>
          </>
        ) : undefined
      }
    >
      {!r ? (
        <Loading />
      ) : (
        <div className="space-y-4 text-sm">
          <DefinitionList
            items={[
              { term: 'Category', value: r.category.replace(/_/g, ' ').toLowerCase() },
              { term: 'Target', value: `${r.targetType.toLowerCase()} ${r.targetId.slice(0, 8)}…` },
              {
                term: 'Reported user',
                value: r.targetUser ? (
                  <Link to={`/admin/users/${r.targetUser.id}`} className="hover:underline">
                    {r.targetUser.name} ({r.targetUser.status.toLowerCase()})
                  </Link>
                ) : (
                  '—'
                ),
              },
              { term: 'Reporter', value: r.reporter?.name ?? 'Deleted user' },
              { term: 'Due', value: formatDateTime(r.dueAt) },
            ]}
          />
          <div>
            <p className="font-medium">Reporter’s description</p>
            <p className="user-text mt-1 text-ink-2">{r.details}</p>
          </div>
          <div>
            <p className="font-medium">Evidence captured at report time</p>
            <dl className="mt-1 space-y-2 rounded-sm border border-line bg-paper p-3">
              {Object.entries(r.evidenceSnapshot).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-2xs uppercase text-ink-3">{k}</dt>
                  <dd className="user-text text-ink-2">{v ?? '—'}</dd>
                </div>
              ))}
            </dl>
          </div>
          {manage ? (
            <Field label="Resolution note" optional>
              {(p) => (
                <Textarea
                  {...p}
                  rows={3}
                  maxLength={2000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              )}
            </Field>
          ) : null}
          {r.resolutionNote ? <p className="text-ink-3">Resolution: {r.resolutionNote}</p> : null}
        </div>
      )}
    </Dialog>
  );
}

export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<string | null>(null);
  const status = params.get('status') ?? 'OPEN';
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'reports', status],
    queryFn: () => get<Page<ReportRow>>(`/admin/reports?status=${status}&pageSize=50`),
  });
  return (
    <>
      <PageHeader
        title="Reports"
        description="Target response time: 24–48 hours. Oldest due first."
      />
      <Select
        aria-label="Status"
        className="mb-4 w-48"
        value={status}
        onChange={(e) => setParams({ status: e.target.value })}
      >
        <option value="OPEN">Open</option>
        <option value="IN_REVIEW">In review</option>
        <option value="ACTIONED">Actioned</option>
        <option value="DISMISSED">Dismissed</option>
      </Select>
      {isLoading ? <SkeletonRows /> : null}
      {data ? (
        <Table
          caption="Reports"
          rows={data.items}
          rowKey={(r) => r.id}
          empty={<EmptyState title="No reports in this state" />}
          columns={[
            {
              header: 'Category',
              cell: (r) => (
                <button
                  type="button"
                  className="text-left font-medium hover:underline"
                  onClick={() => setOpen(r.id)}
                >
                  {r.category.replace(/_/g, ' ').toLowerCase()}
                </button>
              ),
            },
            {
              header: 'Target',
              cell: (r) => <span className="text-xs">{r.targetType.toLowerCase()}</span>,
            },
            {
              header: 'Received',
              hideOnMobile: true,
              cell: (r) => <span className="text-ink-3">{timeAgo(r.createdAt)}</span>,
            },
            {
              header: 'Due',
              cell: (r) => (
                <Status
                  tone={
                    new Date(r.dueAt) < new Date() && ['OPEN', 'IN_REVIEW'].includes(r.status)
                      ? 'danger'
                      : 'neutral'
                  }
                >
                  {formatDateTime(r.dueAt)}
                </Status>
              ),
            },
          ]}
        />
      ) : null}
      {open ? <ReportDetail id={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

// ------------------------------------------------------------------ taxonomy

export function TaxonomyPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'taxonomy'],
    queryFn: () =>
      get<
        {
          id: string;
          name: string;
          description: string;
          active: boolean;
          skills: { id: string; name: string; active: boolean }[];
          _count: { jobs: number };
        }[]
      >('/admin/taxonomy'),
  });
  const [skill, setSkill] = useState({ name: '', categoryId: '' });
  const [cat, setCat] = useState('');
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'taxonomy'] });
    void queryClient.invalidateQueries({ queryKey: ['categories'] });
  };
  const addSkill = useMutation({
    mutationFn: () =>
      post('/admin/skills', { name: skill.name, categoryId: skill.categoryId, active: true }),
    onSuccess: () => {
      setSkill({ ...skill, name: '' });
      refresh();
      toast.success('Skill added');
    },
    onError,
  });
  const addCat = useMutation({
    mutationFn: () => post('/admin/categories', { name: cat, description: '', active: true }),
    onSuccess: () => {
      setCat('');
      refresh();
      toast.success('Category added');
    },
    onError,
  });
  const toggleSkill = useMutation({
    mutationFn: (s: { id: string; name: string; active: boolean; categoryId: string }) =>
      put(`/admin/skills/${s.id}`, { name: s.name, categoryId: s.categoryId, active: !s.active }),
    onSuccess: refresh,
    onError,
  });
  const toggleCat = useMutation({
    mutationFn: (c: { id: string; name: string; description: string; active: boolean }) =>
      put(`/admin/categories/${c.id}`, {
        name: c.name,
        description: c.description,
        active: !c.active,
      }),
    onSuccess: refresh,
    onError,
  });
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <PageHeader
        title="Categories and skills"
        description="Deactivate instead of deleting: existing jobs and profiles keep their references."
      />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Add a skill">
          <form
            className="flex flex-col gap-2 px-5 py-4 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              addSkill.mutate();
            }}
          >
            <Input
              aria-label="Skill name"
              placeholder="Skill name"
              value={skill.name}
              maxLength={60}
              onChange={(e) => setSkill({ ...skill, name: e.target.value })}
            />
            <Select
              aria-label="Category"
              value={skill.categoryId}
              onChange={(e) => setSkill({ ...skill, categoryId: e.target.value })}
            >
              <option value="">Category</option>
              {data.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Button type="submit" disabled={!skill.name || !skill.categoryId}>
              Add
            </Button>
          </form>
        </Section>
        <Section title="Add a category">
          <form
            className="flex gap-2 px-5 py-4"
            onSubmit={(e) => {
              e.preventDefault();
              addCat.mutate();
            }}
          >
            <Input
              aria-label="Category name"
              placeholder="Category name"
              value={cat}
              maxLength={80}
              onChange={(e) => setCat(e.target.value)}
            />
            <Button type="submit" disabled={cat.length < 2}>
              Add
            </Button>
          </form>
        </Section>
      </div>
      <div className="space-y-4">
        {data.map((c) => (
          <Section
            key={c.id}
            title={`${c.name} · ${c._count.jobs} jobs`}
            action={
              <Button size="sm" variant="ghost" onClick={() => toggleCat.mutate(c)}>
                {c.active ? 'Deactivate' : 'Activate'}
              </Button>
            }
          >
            <ul className="flex flex-wrap gap-2 px-5 py-4">
              {c.skills.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    title={s.active ? 'Click to deactivate' : 'Click to activate'}
                    onClick={() => toggleSkill.mutate({ ...s, categoryId: c.id })}
                    className={`rounded-xs border px-2 py-1 font-mono text-2xs ${s.active ? 'border-line bg-paper text-ink' : 'border-dashed border-line-strong text-ink-3 line-through'}`}
                  >
                    {s.name}
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ audit & security

export function AuditPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'audit', page, action],
    queryFn: () =>
      get<
        Page<{
          id: string;
          seq: string;
          actorLabel: string;
          action: string;
          targetType: string | null;
          targetId: string | null;
          reason: string | null;
          ip: string | null;
          createdAt: string;
        }>
      >(`/admin/audit-logs${qs({ page, action: action || undefined })}`),
  });
  const verify = useMutation({
    mutationFn: () => get<{ checked: number; brokenAt: string | null }>('/admin/audit-logs/verify'),
    onSuccess: (r) =>
      r.brokenAt
        ? toast.error('Audit chain broken', `First inconsistent entry: ${r.brokenAt}`)
        : toast.success('Audit chain intact', `${r.checked} entries verified`),
  });
  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every administrative change, hash-chained so tampering is detectable. Read-only."
        actions={
          <Button variant="secondary" loading={verify.isPending} onClick={() => verify.mutate()}>
            Verify integrity
          </Button>
        }
      />
      <Input
        aria-label="Filter by action prefix"
        placeholder="Filter by action, e.g. user."
        className="mb-4 max-w-xs"
        value={action}
        onChange={(e) => {
          setAction(e.target.value);
          setPage(1);
        }}
      />
      {isLoading ? <SkeletonRows /> : null}
      {data ? (
        <Table
          caption="Audit log"
          rows={data.items}
          rowKey={(a) => a.id}
          empty={<EmptyState title="No entries" />}
          columns={[
            {
              header: '#',
              hideOnMobile: true,
              cell: (a) => <span className="tabular text-ink-3">{a.seq}</span>,
            },
            {
              header: 'When',
              cell: (a) => <span className="tabular text-xs">{formatDateTime(a.createdAt)}</span>,
            },
            { header: 'Actor', cell: (a) => <span className="text-xs">{a.actorLabel}</span> },
            {
              header: 'Action',
              cell: (a) => <span className="font-mono text-xs">{a.action}</span>,
            },
            {
              header: 'Target / reason',
              cell: (a) => (
                <span className="text-xs text-ink-2">
                  {a.targetType ? `${a.targetType} ${a.targetId?.slice(0, 8) ?? ''}` : ''}
                  {a.reason ? ` — “${a.reason}”` : ''}
                </span>
              ),
            },
          ]}
        />
      ) : null}
      {data ? (
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
      ) : null}
    </>
  );
}

export function SecurityPage() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'security', page, type],
    queryFn: () =>
      get<
        Page<{
          id: string;
          type: string;
          userId: string | null;
          ip: string | null;
          createdAt: string;
          metadata: Record<string, unknown>;
        }> & { last24h: Record<string, number> }
      >(`/admin/security-events${qs({ page, type: type || undefined })}`),
    refetchInterval: 30_000,
  });
  return (
    <>
      <PageHeader
        title="Security events"
        description="Sign-ins, failures, permission denials, rate limiting, upload rejections and role changes. Alerts fire automatically on unusual spikes."
      />
      {data ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {Object.entries(data.last24h)
            .sort((a, b) => b[1] - a[1])
            .map(([t, n]) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setType(t === type ? '' : t);
                  setPage(1);
                }}
                className={`rounded-sm border px-2.5 py-1.5 text-left text-xs ${t === type ? 'border-pine bg-pine-soft' : 'border-line bg-surface'}`}
              >
                <span className="block font-mono">{t}</span>
                <span className="tabular text-ink-3">{n} in 24 h</span>
              </button>
            ))}
        </div>
      ) : null}
      {isLoading ? <SkeletonRows /> : null}
      {data ? (
        <Table
          caption="Security events"
          rows={data.items}
          rowKey={(e) => e.id}
          empty={<EmptyState title="No events" />}
          columns={[
            {
              header: 'When',
              cell: (e) => <span className="tabular text-xs">{formatDateTime(e.createdAt)}</span>,
            },
            { header: 'Event', cell: (e) => <span className="font-mono text-xs">{e.type}</span> },
            {
              header: 'User',
              cell: (e) =>
                e.userId ? (
                  <Link
                    to={`/admin/users/${e.userId}`}
                    className="font-mono text-xs hover:underline"
                  >
                    {e.userId.slice(0, 8)}…
                  </Link>
                ) : (
                  <span className="text-ink-3">—</span>
                ),
            },
            {
              header: 'IP',
              hideOnMobile: true,
              cell: (e) => <span className="font-mono text-xs text-ink-3">{e.ip ?? '—'}</span>,
            },
            {
              header: 'Details',
              hideOnMobile: true,
              cell: (e) => (
                <span className="font-mono text-2xs text-ink-3">
                  {Object.entries(e.metadata)
                    .map(([k, v]) => `${k}=${String(v)}`)
                    .join(' ')}
                </span>
              ),
            },
          ]}
        />
      ) : null}
      {data ? (
        <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ settings & staff

const SETTING_LABELS: Record<string, string> = {
  'proposals.dailyLimit': 'Proposals per freelancer per 24 hours',
  'uploads.userQuotaBytes': 'Storage quota per user (bytes)',
  'retention.securityEventsDays': 'Keep security events (days)',
  'retention.auditLogsDays': 'Keep audit log (days)',
  'retention.accountDeletionGraceDays': 'Account deletion grace period (days)',
  'retention.notificationsDays': 'Keep notifications (days)',
  'alerts.authFailuresPer5m': 'Alert: failed sign-ins per 5 minutes',
  'alerts.permissionDenialsPer5m': 'Alert: permission denials per 5 minutes',
  'alerts.serverErrorsPer5m': 'Alert: server errors per 5 minutes',
};

function SettingRow({ s }: { s: { key: string; value: number } }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(String(s.value));
  const save = useMutation({
    mutationFn: (reason: string) =>
      put(`/admin/settings/${s.key}`, { value: Number(value), reason }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
      toast.success('Setting saved');
    },
    onError,
  });
  return (
    <li className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
      <label htmlFor={`setting-${s.key}`} className="text-sm">
        {SETTING_LABELS[s.key] ?? s.key}
        <span className="block font-mono text-2xs text-ink-3">{s.key}</span>
      </label>
      <div className="flex gap-2">
        <Input
          id={`setting-${s.key}`}
          className="tabular w-40"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
        />
        <ConfirmDialog
          trigger={
            <Button variant="secondary" disabled={value === String(s.value) || !value}>
              Save
            </Button>
          }
          title="Change this setting?"
          description={`${SETTING_LABELS[s.key] ?? s.key}: ${s.value} → ${value}`}
          confirmLabel="Save setting"
          requireReason
          pending={save.isPending}
          onConfirm={(reason) => save.mutateAsync(reason)}
        />
      </div>
    </li>
  );
}

export function SettingsPage() {
  const { data } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => get<{ key: string; value: number }[]>('/admin/settings'),
  });
  return (
    <>
      <PageHeader
        title="Platform settings"
        description="Every change requires a reason and is recorded in the audit log. Values are validated against safe ranges."
      />
      {!data ? (
        <Loading />
      ) : (
        <Section title="Settings">
          <ul className="divide-y divide-line">
            {data.map((s) => (
              <SettingRow key={`${s.key}-${s.value}`} s={s} />
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

interface StaffRole {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: { permission: StaffPermission }[];
  holders: {
    grantedAt: string;
    user: { id: string; name: string; email: string; twoFactorEnabled: boolean };
  }[];
}

export function StaffPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'staff'],
    queryFn: () => get<StaffRole[]>('/admin/staff-roles'),
  });
  const [roleOpen, setRoleOpen] = useState(false);
  const [role, setRole] = useState<{
    name: string;
    description: string;
    permissions: StaffPermission[];
  }>({ name: '', description: '', permissions: [] });
  const [assign, setAssign] = useState({ email: '', roleId: '' });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['admin', 'staff'] });
  const createRole = useMutation({
    mutationFn: () => post('/admin/staff-roles', role),
    onSuccess: () => {
      setRoleOpen(false);
      setRole({ name: '', description: '', permissions: [] });
      refresh();
      toast.success('Role created');
    },
    onError,
  });
  const grant = useMutation({
    mutationFn: async (reason: string) => {
      const users = await get<Page<{ id: string; email: string }>>(
        `/admin/users?q=${encodeURIComponent(assign.email)}`,
      );
      const user = users.items.find((u) => u.email === assign.email.trim().toLowerCase());
      if (!user)
        throw new ApiError(
          404,
          'NOT_FOUND',
          'No active, verified user has that exact email address.',
        );
      return post('/admin/staff-assignments', { userId: user.id, roleId: assign.roleId, reason });
    },
    onSuccess: () => {
      setAssign({ email: '', roleId: '' });
      refresh();
      toast.success('Role granted');
    },
    onError,
  });
  const revoke = useMutation({
    mutationFn: ({ userId, roleId, reason }: { userId: string; roleId: string; reason: string }) =>
      del(`/admin/staff-assignments/${userId}/${roleId}`, { reason }),
    onSuccess: () => {
      refresh();
      toast.success('Role revoked');
    },
    onError,
  });
  const assignable = staffPermissionValues.filter((p) => p !== 'admins.manage');
  if (isLoading || !data) return <Loading />;
  return (
    <>
      <PageHeader
        title="Staff and roles"
        description="Grant only the permissions each person needs. Staff management itself is reserved for super administrators, who are provisioned from the command line."
        actions={
          <Dialog
            open={roleOpen}
            onOpenChange={setRoleOpen}
            title="New staff role"
            trigger={<Button variant="secondary">New role</Button>}
            footer={
              <>
                <Button variant="secondary" onClick={() => setRoleOpen(false)}>
                  Cancel
                </Button>
                <Button
                  loading={createRole.isPending}
                  disabled={role.name.length < 3 || role.permissions.length === 0}
                  onClick={() => createRole.mutate()}
                >
                  Create role
                </Button>
              </>
            }
          >
            <div className="space-y-4">
              <Field label="Role name" required>
                {(p) => (
                  <Input
                    {...p}
                    maxLength={60}
                    value={role.name}
                    onChange={(e) => setRole({ ...role, name: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Description" optional>
                {(p) => (
                  <Input
                    {...p}
                    maxLength={300}
                    value={role.description}
                    onChange={(e) => setRole({ ...role, description: e.target.value })}
                  />
                )}
              </Field>
              <fieldset>
                <legend className="text-sm font-medium">Permissions</legend>
                <div className="mt-2 space-y-2">
                  {assignable.map((p) => (
                    <Checkbox
                      key={p}
                      label={staffPermissionLabels[p]}
                      description={p}
                      checked={role.permissions.includes(p)}
                      onChange={(e) =>
                        setRole({
                          ...role,
                          permissions: e.target.checked
                            ? [...role.permissions, p]
                            : role.permissions.filter((x) => x !== p),
                        })
                      }
                    />
                  ))}
                </div>
              </fieldset>
            </div>
          </Dialog>
        }
      />
      <Section title="Grant a role" className="mb-6">
        <div className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-end">
          <Field label="User email" className="flex-1">
            {(p) => (
              <Input
                {...p}
                type="email"
                value={assign.email}
                onChange={(e) => setAssign({ ...assign, email: e.target.value })}
              />
            )}
          </Field>
          <Field label="Role">
            {(p) => (
              <Select
                {...p}
                value={assign.roleId}
                onChange={(e) => setAssign({ ...assign, roleId: e.target.value })}
              >
                <option value="">Choose</option>
                {data.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <ConfirmDialog
            trigger={<Button disabled={!assign.email || !assign.roleId}>Grant</Button>}
            title="Grant this role?"
            description="The user will need two-factor authentication before they can use administrator tools."
            confirmLabel="Grant role"
            requireReason
            pending={grant.isPending}
            onConfirm={(reason) => grant.mutateAsync(reason)}
          />
        </div>
      </Section>
      <div className="space-y-4">
        {data.map((r) => (
          <Section key={r.id} title={`${r.name}${r.isSystem ? ' (built-in)' : ''}`}>
            <p className="px-5 pt-3 text-xs text-ink-3">
              {r.permissions.map((p) => staffPermissionLabels[p.permission]).join(' · ')}
            </p>
            <ul className="divide-y divide-line">
              {r.holders.length === 0 ? (
                <li className="px-5 py-3 text-sm text-ink-3">No one holds this role.</li>
              ) : null}
              {r.holders.map((h) => (
                <li
                  key={h.user.id}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
                >
                  <span>
                    {h.user.name}{' '}
                    <span className="text-xs text-ink-3">
                      {h.user.email} · 2FA {h.user.twoFactorEnabled ? 'on' : 'off'} · since{' '}
                      {formatDate(h.grantedAt)}
                    </span>
                  </span>
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="ghost">
                        Revoke
                      </Button>
                    }
                    title={`Revoke ${r.name} from ${h.user.name}?`}
                    description="They lose these permissions immediately."
                    confirmLabel="Revoke"
                    tone="danger"
                    requireReason
                    onConfirm={(reason) =>
                      revoke.mutateAsync({ userId: h.user.id, roleId: r.id, reason })
                    }
                  />
                </li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    </>
  );
}
