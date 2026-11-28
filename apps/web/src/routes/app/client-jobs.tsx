import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { get } from '../../lib/api';
import { privateMeta } from '../../lib/seo';
import { ButtonLink } from '../../components/ui/button';
import { PageHeader, Pagination, Tabs } from '../../components/ui/data';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/feedback';
import { JobRow, type JobSummary, type Paginated } from '../../features/marketplace';

export const meta = () => privateMeta('My jobs');

const TABS = [
  { value: 'all', label: 'All', statuses: [] as string[] },
  { value: 'draft', label: 'Drafts', statuses: ['DRAFT'] },
  { value: 'open', label: 'Open', statuses: ['PUBLISHED', 'PAUSED'] },
  { value: 'active', label: 'Active', statuses: ['AWARDED', 'IN_PROGRESS'] },
  { value: 'closed', label: 'Closed', statuses: ['COMPLETED', 'CANCELLED', 'CLOSED'] },
];

export default function ClientJobs() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'all';
  const page = Number(params.get('page') ?? '1');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['my-jobs', status, page],
    queryFn: () =>
      get<
        Paginated<JobSummary & { shortlistedCount: number; moderationState: string }> & {
          statusCounts: Record<string, number>;
        }
      >(`/me/jobs?status=${status}&page=${page}&pageSize=20`),
  });
  const counts = data?.statusCounts ?? {};
  return (
    <>
      <PageHeader
        title="My jobs"
        actions={<ButtonLink to="/app/client/jobs/new">Post a job</ButtonLink>}
      />
      <Tabs
        label="Job status"
        value={status}
        onValueChange={(v) => setParams({ status: v })}
        tabs={TABS.map((t) => ({
          value: t.value,
          label: t.label,
          count: t.statuses.length
            ? t.statuses.reduce((a, s) => a + (counts[s] ?? 0), 0)
            : Object.values(counts).reduce((a, b) => a + b, 0),
        }))}
      />
      <div className="mt-4">
        {isLoading ? <SkeletonRows /> : null}
        {error ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
        {data && data.items.length === 0 ? (
          <EmptyState
            title="No jobs here"
            description="Jobs you post appear here, grouped by status."
            action={<ButtonLink to="/app/client/jobs/new">Post a job</ButtonLink>}
          />
        ) : null}
        {data && data.items.length ? (
          <div className="divide-y divide-line rounded-md border border-line bg-surface">
            {data.items.map((j) => (
              <JobRow
                key={j.id}
                job={j}
                to={`/app/client/jobs/${j.id}`}
                showStatus
                trailing={
                  <span className="text-xs text-ink-3">
                    {j.shortlistedCount ? (
                      <span className="text-ochre-ink">{j.shortlistedCount} shortlisted · </span>
                    ) : null}
                    {j.moderationState === 'REMOVED' ? (
                      <span className="text-danger">Removed by moderators</span>
                    ) : null}
                  </span>
                }
              />
            ))}
          </div>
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
