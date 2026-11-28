import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CurrencyCode } from '@devlance/shared';
import { del, get, post } from '../../lib/api';
import { formatDate, formatMoney, LABELS, timeAgo } from '../../lib/format';
import { Button, ButtonLink } from '../../components/ui/button';
import { PageHeader, Pagination, Status, Table, Tabs } from '../../components/ui/data';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/feedback';
import { toast } from '../../components/ui/toast';
import { JobRow, type JobSummary, type Paginated } from '../../features/marketplace';
import {
  contractTone,
  proposalTone,
  type ContractSummary,
  type Proposal,
} from '../../features/work-types';

export function ProposalsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'all';
  const page = Number(params.get('page') ?? '1');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['my-proposals', status, page],
    queryFn: () =>
      get<Paginated<Proposal>>(`/me/proposals?status=${status}&page=${page}&pageSize=20`),
  });
  return (
    <>
      <PageHeader
        title="Proposals"
        description="Every proposal you have sent and where it stands."
        actions={<ButtonLink to="/jobs">Find work</ButtonLink>}
      />
      <Tabs
        label="Filter"
        value={status}
        onValueChange={(v) => setParams({ status: v })}
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'active', label: 'Active' },
          { value: 'shortlisted', label: 'Shortlisted' },
          { value: 'rejected', label: 'Closed' },
        ]}
      />
      <div className="mt-4">
        {isLoading ? <SkeletonRows /> : null}
        {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data ? (
          <Table
            caption="Your proposals"
            rows={data.items}
            rowKey={(p) => p.id}
            empty={
              <EmptyState
                title="No proposals here"
                description="Proposals you send appear here."
                action={
                  <ButtonLink to="/jobs" variant="secondary">
                    Browse jobs
                  </ButtonLink>
                }
              />
            }
            columns={[
              {
                header: 'Job',
                cell: (p) => (
                  <Link
                    to={`/app/proposals/${p.id}`}
                    className="font-medium text-ink hover:underline"
                  >
                    {p.job.title}
                  </Link>
                ),
              },
              {
                header: 'Your price',
                className: 'md:text-right',
                cell: (p) => (
                  <span className="tabular">
                    {p.amountMinor
                      ? formatMoney(p.amountMinor, p.currency as CurrencyCode)
                      : p.hourlyRateMinor
                        ? `${formatMoney(p.hourlyRateMinor, p.currency as CurrencyCode)}/h`
                        : '—'}
                  </span>
                ),
              },
              {
                header: 'Sent',
                hideOnMobile: true,
                cell: (p) => <span className="text-ink-3">{timeAgo(p.createdAt)}</span>,
              },
              {
                header: 'Status',
                cell: (p) => (
                  <Status tone={proposalTone(p.status)}>{LABELS.proposalStatus[p.status]}</Status>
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
            onPage={(p) => setParams({ status, page: String(p) })}
          />
        ) : null}
      </div>
    </>
  );
}

export function SavedJobsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['saved-jobs', 'list'],
    queryFn: () => get<Paginated<JobSummary>>('/me/saved-jobs?pageSize=50'),
  });
  const unsave = useMutation({
    mutationFn: (id: string) => del(`/me/saved-jobs/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-jobs'] }),
  });
  return (
    <>
      <PageHeader
        title="Saved jobs"
        description="Jobs you bookmarked. Jobs that close or are removed disappear from this list."
      />
      {isLoading ? <SkeletonRows /> : null}
      {error ? <ErrorState error={error} /> : null}
      {data && data.items.length === 0 ? (
        <EmptyState
          title="No saved jobs"
          description="Use “Save job” on any job page to keep it here."
          action={
            <ButtonLink to="/jobs" variant="secondary">
              Browse jobs
            </ButtonLink>
          }
        />
      ) : null}
      {data && data.items.length ? (
        <div className="divide-y divide-line rounded-md border border-line bg-surface">
          {data.items.map((j) => (
            <JobRow
              key={j.id}
              job={j}
              showStatus
              trailing={
                <Button variant="link" size="sm" onClick={() => unsave.mutate(j.id)}>
                  Remove
                </Button>
              }
            />
          ))}
        </div>
      ) : null}
    </>
  );
}

interface Invitation {
  id: string;
  status: string;
  message: string;
  createdAt: string;
  job: JobSummary;
}

export function InvitationsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['invitations'],
    queryFn: () => get<Invitation[]>('/me/invitations'),
  });
  const respond = useMutation({
    mutationFn: ({ id, response }: { id: string; response: 'accept' | 'decline' }) =>
      post(`/invitations/${id}/${response}`),
    onSuccess: (_d, v) => {
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      toast.success(
        v.response === 'accept' ? 'Invitation accepted — you can now apply' : 'Invitation declined',
      );
    },
  });
  return (
    <>
      <PageHeader
        title="Invitations"
        description="Clients who invited you to apply to their jobs."
      />
      {isLoading ? <SkeletonRows /> : null}
      {error ? <ErrorState error={error} /> : null}
      {data && data.length === 0 ? (
        <EmptyState
          title="No invitations yet"
          description="A complete profile with portfolio work makes it easier for clients to find and invite you."
        />
      ) : null}
      <div className="divide-y divide-line rounded-md border border-line bg-surface empty:hidden">
        {data?.map((inv) => (
          <div key={inv.id}>
            <JobRow job={inv.job} />
            <div className="flex flex-col gap-3 px-5 pb-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="user-text text-sm text-ink-2">
                {inv.message ? `“${inv.message}”` : 'No message.'}{' '}
                <span className="text-xs text-ink-3">· {timeAgo(inv.createdAt)}</span>
              </p>
              {inv.status === 'PENDING' ? (
                <div className="flex gap-2">
                  <ButtonLink size="sm" to={`/app/jobs/${inv.job.id}/apply`}>
                    Apply
                  </ButtonLink>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => respond.mutate({ id: inv.id, response: 'decline' })}
                  >
                    Decline
                  </Button>
                </div>
              ) : (
                <Status>{inv.status.toLowerCase()}</Status>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function ContractsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'all';
  const { data, isLoading, error } = useQuery({
    queryKey: ['contracts', status],
    queryFn: () => get<Paginated<ContractSummary>>(`/contracts?status=${status}&pageSize=50`),
  });
  return (
    <>
      <PageHeader title="Contracts" description="Work you have hired for or been hired to do." />
      <Tabs
        label="Filter"
        value={status}
        onValueChange={(v) => setParams({ status: v })}
        tabs={[
          { value: 'all', label: 'All' },
          { value: 'pending', label: 'Offers' },
          { value: 'active', label: 'Active' },
          { value: 'completed', label: 'Completed' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
      />
      <div className="mt-4">
        {isLoading ? <SkeletonRows /> : null}
        {error ? <ErrorState error={error} /> : null}
        {data ? (
          <Table
            caption="Contracts"
            rows={data.items}
            rowKey={(c) => c.id}
            empty={
              <EmptyState
                title="No contracts here"
                description="Contracts are created when a client hires a developer from a proposal."
              />
            }
            columns={[
              {
                header: 'Project',
                cell: (c) => (
                  <Link
                    to={`/app/contracts/${c.id}`}
                    className="font-medium text-ink hover:underline"
                  >
                    {c.title}
                  </Link>
                ),
              },
              {
                header: 'With',
                cell: (c) => (
                  <span className="text-ink-2">
                    {c.viewerRole === 'client' ? c.freelancer.name : c.client.name}
                  </span>
                ),
              },
              {
                header: 'Amount',
                className: 'md:text-right',
                cell: (c) => (
                  <span className="tabular">
                    {c.amountMinor
                      ? formatMoney(c.amountMinor, c.currency as CurrencyCode)
                      : c.hourlyRateMinor
                        ? `${formatMoney(c.hourlyRateMinor, c.currency as CurrencyCode)}/h`
                        : '—'}
                  </span>
                ),
              },
              {
                header: 'Due',
                hideOnMobile: true,
                cell: (c) => (
                  <span className="tabular text-ink-3">{formatDate(c.expectedEndDate)}</span>
                ),
              },
              {
                header: 'Status',
                cell: (c) => (
                  <Status tone={contractTone(c.status)}>{LABELS.contractStatus[c.status]}</Status>
                ),
              },
            ]}
          />
        ) : null}
      </div>
    </>
  );
}
