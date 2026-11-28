import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { availableActions, jobMachine, type CurrencyCode, type JobStatus } from '@devlance/shared';
import { ApiError, del, get, post } from '../../lib/api';
import { budgetLabel, formatMoney, LABELS, timeAgo } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { Button, ButtonLink } from '../../components/ui/button';
import { Avatar, PageHeader, Status, Table, Tabs } from '../../components/ui/data';
import { Alert, EmptyState, ErrorState, Loading } from '../../components/ui/feedback';
import { ConfirmDialog } from '../../components/ui/overlay';
import { toast } from '../../components/ui/toast';
import { jobStatusTone, type JobSummary, type Paginated } from '../../features/marketplace';
import { proposalTone, type Proposal } from '../../features/work-types';

export const meta = () => privateMeta('Manage job');

const ACTION_LABELS: Record<string, string> = {
  publish: 'Publish',
  pause: 'Pause',
  resume: 'Resume',
  close: 'Close to new proposals',
  cancel: 'Cancel job',
};

export default function ClientJob() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('all');
  const job = useQuery({
    queryKey: ['job', id],
    queryFn: () => get<JobSummary & { description: string; isOwner: boolean }>(`/jobs/${id}`),
  });
  const proposals = useQuery({
    queryKey: ['job-proposals', id, filter],
    queryFn: () =>
      get<Paginated<Proposal> & { statusCounts: Record<string, number> }>(
        `/jobs/${id}/proposals?status=${filter}&pageSize=50`,
      ),
    enabled: !!job.data?.isOwner,
  });
  const invitations = useQuery({
    queryKey: ['job-invitations', id],
    queryFn: () =>
      get<
        {
          id: string;
          status: string;
          createdAt: string;
          freelancer: { id: string; name: string };
        }[]
      >(`/jobs/${id}/invitations`),
    enabled: !!job.data?.isOwner,
  });
  const transition = useMutation({
    mutationFn: (action: string) => post(`/jobs/${id}/status/${action}`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['job', id] });
      await queryClient.invalidateQueries({ queryKey: ['job-proposals', id] });
      toast.success('Job updated');
    },
    onError: (e) =>
      toast.error('Could not update the job', e instanceof ApiError ? e.message : undefined),
  });
  const remove = useMutation({
    mutationFn: () => del(`/jobs/${id}`),
    onSuccess: () => navigate('/app/client/jobs'),
  });

  if (job.isLoading) return <Loading />;
  if (job.error || !job.data) return <ErrorState error={job.error} />;
  const j = job.data;
  if (!j.isOwner) return <Alert tone="danger">You can only manage your own jobs.</Alert>;
  const actions = availableActions(jobMachine, j.status as JobStatus, 'owner');
  const counts = proposals.data?.statusCounts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageHeader
        title={j.title}
        breadcrumbs={[{ label: 'My jobs', to: '/app/client/jobs' }, { label: j.title }]}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <Status tone={jobStatusTone(j.status)}>{LABELS.jobStatus[j.status]}</Status>
            <span className="tabular">{budgetLabel(j)}</span>
            {j.publishedAt ? <span>Published {timeAgo(j.publishedAt)}</span> : null}
          </span>
        }
        actions={
          <>
            {['DRAFT', 'PUBLISHED', 'PAUSED'].includes(j.status) ? (
              <ButtonLink to={`/app/client/jobs/${id}/edit`} variant="secondary">
                Edit
              </ButtonLink>
            ) : null}
            <ButtonLink to={`/jobs/${id}`} variant="ghost">
              View public page
            </ButtonLink>
          </>
        }
      />
      {actions.length || j.status === 'DRAFT' ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {actions.map((a) =>
            a === 'cancel' || a === 'close' ? (
              <ConfirmDialog
                key={a}
                trigger={
                  <Button variant="secondary" size="sm">
                    {ACTION_LABELS[a]}
                  </Button>
                }
                title={`${ACTION_LABELS[a]}?`}
                description="Open proposals will be marked as not selected and their authors notified. This cannot be undone."
                confirmLabel={ACTION_LABELS[a] ?? a}
                tone="danger"
                pending={transition.isPending}
                onConfirm={() => transition.mutateAsync(a)}
              />
            ) : (
              <Button
                key={a}
                size="sm"
                variant={a === 'publish' ? 'primary' : 'secondary'}
                loading={transition.isPending && transition.variables === a}
                onClick={() => transition.mutate(a)}
              >
                {ACTION_LABELS[a]}
              </Button>
            ),
          )}
          {j.status === 'DRAFT' ? (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm">
                  Delete draft
                </Button>
              }
              title="Delete this draft?"
              description="The draft will be permanently deleted."
              confirmLabel="Delete draft"
              tone="danger"
              pending={remove.isPending}
              onConfirm={() => remove.mutateAsync()}
            />
          ) : null}
        </div>
      ) : null}

      <h2 className="text-sm font-semibold">Proposals</h2>
      <div className="mt-2">
        <Tabs
          label="Proposal filter"
          value={filter}
          onValueChange={setFilter}
          tabs={[
            { value: 'all', label: 'All', count: total },
            {
              value: 'active',
              label: 'Active',
              count:
                (counts['SUBMITTED'] ?? 0) +
                (counts['UNDER_REVIEW'] ?? 0) +
                (counts['SHORTLISTED'] ?? 0),
            },
            { value: 'shortlisted', label: 'Shortlisted', count: counts['SHORTLISTED'] ?? 0 },
            {
              value: 'rejected',
              label: 'Declined',
              count: (counts['REJECTED'] ?? 0) + (counts['WITHDRAWN'] ?? 0),
            },
          ]}
        />
      </div>
      <div className="mt-4">
        {proposals.isLoading ? <Loading /> : null}
        {proposals.data ? (
          <Table
            caption="Proposals for this job"
            rows={proposals.data.items}
            rowKey={(p) => p.id}
            empty={
              <EmptyState
                title={
                  j.status === 'DRAFT' ? 'Publish the job to receive proposals' : 'No proposals yet'
                }
                description="Proposals appear here as developers apply. You can also invite developers from their profiles."
                action={
                  <ButtonLink to="/freelancers" variant="secondary">
                    Find developers
                  </ButtonLink>
                }
              />
            }
            columns={[
              {
                header: 'Developer',
                cell: (p) => (
                  <Link
                    to={`/app/client/jobs/${id}/proposals/${p.id}`}
                    className="flex items-center gap-3 hover:underline"
                  >
                    <Avatar name={p.freelancer.name} src={p.freelancer.avatarUrl} size={32} />
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">{p.freelancer.name}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {p.freelancer.headline}
                      </span>
                    </span>
                  </Link>
                ),
              },
              {
                header: 'Price',
                className: 'md:text-right',
                cell: (p) => (
                  <span className="tabular font-medium">
                    {p.amountMinor
                      ? formatMoney(p.amountMinor, p.currency as CurrencyCode)
                      : p.hourlyRateMinor
                        ? `${formatMoney(p.hourlyRateMinor, p.currency as CurrencyCode)}/h`
                        : '—'}
                  </span>
                ),
              },
              {
                header: 'Delivery',
                className: 'md:text-right',
                cell: (p) => <span className="tabular">{p.deliveryDays} days</span>,
              },
              {
                header: 'Received',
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
      </div>

      {invitations.data && invitations.data.length ? (
        <div className="mt-10">
          <h2 className="text-sm font-semibold">Invitations sent</h2>
          <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-surface">
            {invitations.data.map((i) => (
              <li key={i.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <Link to={`/freelancers/${i.freelancer.id}`} className="hover:underline">
                  {i.freelancer.name}
                </Link>
                <span className="text-xs text-ink-3">
                  {i.status.toLowerCase()} · {timeAgo(i.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
