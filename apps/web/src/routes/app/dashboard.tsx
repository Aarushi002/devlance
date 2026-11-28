import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle } from 'lucide-react';
import { get } from '../../lib/api';
import { formatDate, LABELS, timeAgo } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { useAccount, type Account } from '../../lib/session';
import { ButtonLink } from '../../components/ui/button';
import { Metric, MetricStrip, PageHeader, Section, Status } from '../../components/ui/data';
import { EmptyState, Loading } from '../../components/ui/feedback';
import { JobRow, type JobSummary, type Paginated } from '../../features/marketplace';
import {
  contractTone,
  proposalTone,
  type ContractSummary,
  type Proposal,
} from '../../features/work-types';

export const meta = () => privateMeta('Overview');

interface Notification {
  id: string;
  title: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

function useCommon() {
  const contracts = useQuery({
    queryKey: ['contracts', 'all'],
    queryFn: () => get<Paginated<ContractSummary>>('/contracts?pageSize=50'),
  });
  const unread = useQuery({
    queryKey: ['unread-messages'],
    queryFn: () => get<{ unread: number }>('/conversations/unread-count'),
  });
  const activity = useQuery({
    queryKey: ['notifications', 'recent'],
    queryFn: () => get<{ items: Notification[] }>('/notifications?limit=6'),
  });
  return { contracts, unread, activity };
}

function RecentActivity({ items }: { items: Notification[] | undefined }) {
  return (
    <Section
      title="Recent activity"
      action={
        <Link to="/app/notifications" className="text-xs font-medium text-pine hover:underline">
          All
        </Link>
      }
    >
      {items && items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-3">Nothing yet.</p>
      ) : null}
      <ul className="divide-y divide-line">
        {items?.map((n) => (
          <li key={n.id} className="px-5 py-3 text-sm">
            {n.link ? (
              <Link
                to={n.link}
                className={
                  n.readAt ? 'text-ink-2 hover:underline' : 'font-medium text-ink hover:underline'
                }
              >
                {n.title}
              </Link>
            ) : (
              <span>{n.title}</span>
            )}
            <p className="text-2xs text-ink-3">{timeAgo(n.createdAt)}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Deadlines({ contracts }: { contracts: ContractSummary[] }) {
  const upcoming = contracts
    .filter(
      (c) =>
        ['ACTIVE', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED'].includes(c.status) &&
        c.expectedEndDate,
    )
    .sort((a, b) => (a.expectedEndDate ?? '').localeCompare(b.expectedEndDate ?? ''))
    .slice(0, 5);
  return (
    <Section title="Upcoming deadlines">
      {upcoming.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-3">No upcoming deadlines.</p>
      ) : null}
      <ul className="divide-y divide-line">
        {upcoming.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
            <Link to={`/app/contracts/${c.id}`} className="min-w-0 truncate hover:underline">
              {c.title}
            </Link>
            <span className="tabular shrink-0 text-xs text-ink-3">
              {formatDate(c.expectedEndDate)}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ClientDashboard() {
  const jobs = useQuery({
    queryKey: ['my-jobs', 'all'],
    queryFn: () =>
      get<
        Paginated<JobSummary & { shortlistedCount: number }> & {
          statusCounts: Record<string, number>;
        }
      >('/me/jobs?pageSize=5'),
  });
  const { contracts, unread, activity } = useCommon();
  if (jobs.isLoading) return <Loading />;
  const counts = jobs.data?.statusCounts ?? {};
  const c = contracts.data?.items ?? [];
  return (
    <>
      <PageHeader
        title="Hiring overview"
        actions={<ButtonLink to="/app/client/jobs/new">Post a job</ButtonLink>}
      />
      <MetricStrip>
        <Metric
          label="Open jobs"
          value={(counts['PUBLISHED'] ?? 0) + (counts['PAUSED'] ?? 0)}
          to="/app/client/jobs"
        />
        <Metric label="Drafts" value={counts['DRAFT'] ?? 0} to="/app/client/jobs?status=draft" />
        <Metric
          label="Active contracts"
          value={
            c.filter((x) =>
              ['ACTIVE', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED'].includes(x.status),
            ).length
          }
          to="/app/contracts"
        />
        <Metric label="Unread messages" value={unread.data?.unread ?? 0} to="/app/messages" />
      </MetricStrip>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Section
          title="Your jobs"
          action={
            <Link to="/app/client/jobs" className="text-xs font-medium text-pine hover:underline">
              Manage
            </Link>
          }
        >
          {jobs.data?.items.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="You have not posted a job yet"
                description="Start with a draft; it stays private until you publish it."
                action={<ButtonLink to="/app/client/jobs/new">Write a job post</ButtonLink>}
              />
            </div>
          ) : (
            <div className="divide-y divide-line">
              {jobs.data?.items.map((j) => (
                <JobRow
                  key={j.id}
                  job={j}
                  compact
                  to={`/app/client/jobs/${j.id}`}
                  showStatus
                  trailing={
                    j.shortlistedCount ? (
                      <span className="text-xs text-ochre-ink">
                        {j.shortlistedCount} shortlisted
                      </span>
                    ) : null
                  }
                />
              ))}
            </div>
          )}
        </Section>
        <div className="space-y-6">
          <Section title="Contracts needing attention">
            <ul className="divide-y divide-line">
              {c
                .filter((x) => ['SUBMITTED_FOR_REVIEW', 'PENDING_ACCEPTANCE'].includes(x.status))
                .map((x) => (
                  <li key={x.id} className="px-5 py-3 text-sm">
                    <Link to={`/app/contracts/${x.id}`} className="hover:underline">
                      {x.title}
                    </Link>
                    <div className="mt-1">
                      <Status tone={contractTone(x.status)}>
                        {LABELS.contractStatus[x.status]}
                      </Status>
                    </div>
                  </li>
                ))}
              {c.filter((x) => ['SUBMITTED_FOR_REVIEW', 'PENDING_ACCEPTANCE'].includes(x.status))
                .length === 0 ? (
                <li className="px-5 py-6 text-sm text-ink-3">Nothing waiting on you.</li>
              ) : null}
            </ul>
          </Section>
          <Deadlines contracts={c} />
          <RecentActivity items={activity.data?.items} />
        </div>
      </div>
    </>
  );
}

function Checklist({ account }: { account: Account }) {
  const items = account.freelancerChecklist ?? [];
  const done = items.filter((i) => i.met).length;
  if (items.length && done === items.length) return null;
  return (
    <Section
      title={`Profile completion · ${Math.round((done / Math.max(1, items.length)) * 100)}%`}
      action={
        <Link to="/app/profile" className="text-xs font-medium text-pine hover:underline">
          Edit profile
        </Link>
      }
    >
      <p className="px-5 pt-3 text-sm text-ink-2">Complete these to start sending proposals.</p>
      <ul className="space-y-2 px-5 py-3">
        {items.map((i) => (
          <li key={i.key} className="flex items-center gap-2 text-sm">
            {i.met ? (
              <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
            ) : (
              <Circle className="size-4 text-ink-3" aria-hidden="true" />
            )}
            <span className={i.met ? 'text-ink-3 line-through' : 'text-ink'}>{i.label}</span>
            <span className="sr-only">{i.met ? '(done)' : '(to do)'}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function FreelancerDashboard({ account }: { account: Account }) {
  const proposals = useQuery({
    queryKey: ['my-proposals', 'all'],
    queryFn: () => get<Paginated<Proposal>>('/me/proposals?pageSize=50'),
  });
  const saved = useQuery({
    queryKey: ['saved-jobs'],
    queryFn: () => get<Paginated<JobSummary>>('/me/saved-jobs?pageSize=1'),
  });
  const { contracts, unread, activity } = useCommon();
  const p = proposals.data?.items ?? [];
  const c = contracts.data?.items ?? [];
  return (
    <>
      <PageHeader
        title="Freelance overview"
        actions={<ButtonLink to="/jobs">Find work</ButtonLink>}
      />
      <MetricStrip>
        <Metric
          label="Active projects"
          value={
            c.filter((x) =>
              ['ACTIVE', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED'].includes(x.status),
            ).length
          }
          to="/app/contracts"
        />
        <Metric
          label="Pending proposals"
          value={
            p.filter((x) => ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'].includes(x.status)).length
          }
          to="/app/proposals"
        />
        <Metric
          label="Hired"
          value={p.filter((x) => x.status === 'ACCEPTED').length}
          hint={`of ${proposals.data?.total ?? 0} submitted`}
        />
        <Metric label="Unread messages" value={unread.data?.unread ?? 0} to="/app/messages" />
      </MetricStrip>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Checklist account={account} />
          <Section
            title="Recent proposals"
            action={
              <Link to="/app/proposals" className="text-xs font-medium text-pine hover:underline">
                All
              </Link>
            }
          >
            {p.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No proposals yet"
                  description="Find a job that matches your skills and send your first proposal."
                  action={<ButtonLink to="/jobs">Browse jobs</ButtonLink>}
                />
              </div>
            ) : null}
            <ul className="divide-y divide-line">
              {p.slice(0, 6).map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-4 px-5 py-3">
                  <div className="min-w-0">
                    <Link
                      to={`/app/proposals/${x.id}`}
                      className="block truncate text-sm font-medium hover:underline"
                    >
                      {x.job.title}
                    </Link>
                    <p className="text-2xs text-ink-3">Sent {timeAgo(x.createdAt)}</p>
                  </div>
                  <Status tone={proposalTone(x.status)}>{LABELS.proposalStatus[x.status]}</Status>
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <div className="space-y-6">
          <Section
            title="Saved jobs"
            action={
              <Link to="/app/saved-jobs" className="text-xs font-medium text-pine hover:underline">
                View
              </Link>
            }
          >
            <p className="px-5 py-4 text-sm text-ink-2">
              <span className="tabular font-semibold text-ink">{saved.data?.total ?? 0}</span> saved
            </p>
          </Section>
          <Deadlines contracts={c} />
          <RecentActivity items={activity.data?.items} />
        </div>
      </div>
    </>
  );
}

export default function Dashboard() {
  const { data: account } = useAccount();
  if (!account) return null;
  const workspace =
    account.activeWorkspace ?? (account.capabilities.client ? 'CLIENT' : 'FREELANCER');
  return workspace === 'CLIENT' ? <ClientDashboard /> : <FreelancerDashboard account={account} />;
}
