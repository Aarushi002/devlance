import { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, FileText, Paperclip } from 'lucide-react';
import { ApiError, apiUrl, del, get, put } from '../../lib/api';
import { budgetLabel, countryName, formatDate, LABELS, timeAgo } from '../../lib/format';
import { seo, setDocumentTitle } from '../../lib/seo';
import { useAccount } from '../../lib/session';
import { Breadcrumbs, DefinitionList, SkillTag, Status } from '../../components/ui/data';
import { Alert, ErrorState, Loading } from '../../components/ui/feedback';
import { ButtonLink, Button } from '../../components/ui/button';
import { jobStatusTone, type JobSummary } from '../../features/marketplace';
import { ReportButton } from '../../features/report-button';

export const meta = () => seo({ title: 'Job details' });

interface JobDetail extends JobSummary {
  description: string;
  isOwner: boolean;
  client: JobSummary['client'] & {
    companySize: keyof typeof LABELS.companySize | null;
    memberSince: string;
  };
  attachments: { id: string; name: string; type: string | null; sizeBytes: string; url: string }[];
  attachmentCount: number;
  viewer: null | {
    proposal: { id: string; status: keyof typeof LABELS.proposalStatus } | null;
    saved: boolean;
    invitation: { id: string; status: string } | null;
    canApply: boolean;
    applyBlockedReason:
      'not-freelancer' | 'profile-incomplete' | 'already-applied' | 'not-accepting' | null;
  };
}

function ApplyPanel({ job }: { job: JobDetail }) {
  const { data: account } = useAccount();
  const location = useLocation();
  if (job.isOwner)
    return (
      <ButtonLink to={`/app/client/jobs/${job.id}`} className="w-full">
        Manage this job
      </ButtonLink>
    );
  if (!account) {
    return (
      <div className="space-y-2">
        <ButtonLink
          to={`/sign-in?redirect=${encodeURIComponent(location.pathname)}`}
          className="w-full"
        >
          Sign in to apply
        </ButtonLink>
        <p className="text-center text-xs text-ink-3">
          New here?{' '}
          <Link to="/sign-up?role=freelancer" className="text-pine underline underline-offset-2">
            Create a freelancer account
          </Link>
        </p>
      </div>
    );
  }
  const v = job.viewer;
  if (v?.proposal) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-ink-2">
          You applied. Status: <strong>{LABELS.proposalStatus[v.proposal.status]}</strong>
        </p>
        <ButtonLink to={`/app/proposals/${v.proposal.id}`} variant="secondary" className="w-full">
          View your proposal
        </ButtonLink>
      </div>
    );
  }
  if (v?.canApply)
    return (
      <ButtonLink to={`/app/jobs/${job.id}/apply`} className="w-full">
        Submit a proposal
      </ButtonLink>
    );
  const messages: Record<string, React.ReactNode> = {
    'not-freelancer': (
      <>
        Turn on the freelancer workspace to apply.{' '}
        <Link to="/app/onboarding" className="underline underline-offset-2">
          Set it up
        </Link>
      </>
    ),
    'profile-incomplete': (
      <>
        Complete your profile before applying.{' '}
        <Link to="/app/profile" className="underline underline-offset-2">
          Finish your profile
        </Link>
      </>
    ),
    'not-accepting': 'This job is not accepting proposals.',
  };
  return <Alert tone="info">{messages[v?.applyBlockedReason ?? 'not-accepting']}</Alert>;
}

function SaveButton({ job }: { job: JobDetail }) {
  const queryClient = useQueryClient();
  const saved = job.viewer?.saved ?? false;
  const toggle = useMutation({
    mutationFn: () => (saved ? del(`/me/saved-jobs/${job.id}`) : put(`/me/saved-jobs/${job.id}`)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['job', job.id] }),
  });
  if (!job.viewer || job.isOwner) return null;
  return (
    <Button
      variant="secondary"
      className="w-full"
      loading={toggle.isPending}
      onClick={() => toggle.mutate()}
      icon={
        saved ? <BookmarkCheck className="size-4 text-ochre" /> : <Bookmark className="size-4" />
      }
      aria-pressed={saved}
    >
      {saved ? 'Saved' : 'Save job'}
    </Button>
  );
}

export default function JobDetailPage() {
  const { id = '' } = useParams();
  const {
    data: job,
    isLoading,
    error,
    refetch,
  } = useQuery({ queryKey: ['job', id], queryFn: () => get<JobDetail>(`/jobs/${id}`) });
  useEffect(() => {
    if (job) setDocumentTitle(job.title);
  }, [job]);

  if (isLoading)
    return (
      <div className="mx-auto max-w-[var(--container-page)] px-4 sm:px-6">
        <Loading label="Loading job" />
      </div>
    );
  if (error || !job) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        {notFound ? (
          <>
            <h1 className="font-serif text-2xl font-semibold">This job is not available</h1>
            <p className="mt-2 text-ink-2">
              It may have been removed, made private, or the link may be wrong.
            </p>
            <ButtonLink to="/jobs" className="mt-6">
              Browse open jobs
            </ButtonLink>
          </>
        ) : (
          <ErrorState error={error} onRetry={() => void refetch()} />
        )}
      </div>
    );
  }
  const closed = job.status !== 'PUBLISHED';
  return (
    <div className="mx-auto max-w-[var(--container-page)] px-4 py-8 sm:px-6">
      <Breadcrumbs
        items={[
          { label: 'Jobs', to: '/jobs' },
          { label: job.category.name, to: `/jobs?category=${job.category.slug}` },
          { label: job.title },
        ]}
      />
      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <article>
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-3">
            <Status tone={jobStatusTone(job.status)}>{LABELS.jobStatus[job.status]}</Status>
            {job.publishedAt ? <span>Posted {timeAgo(job.publishedAt)}</span> : null}
            {job.visibility === 'INVITE_ONLY' ? <span>Invite only</span> : null}
          </div>
          <h1 className="mt-3 font-serif text-2xl font-semibold leading-tight sm:text-3xl">
            {job.title}
          </h1>
          {closed ? (
            <Alert tone="info" className="mt-5">
              This job is no longer accepting proposals.
            </Alert>
          ) : null}
          <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
            {[
              ['Budget', budgetLabel(job)],
              ['Type', LABELS.projectType[job.projectType]],
              ['Experience', LABELS.experienceLevel[job.experienceLevel]],
              ['Duration', LABELS.duration[job.estimatedDuration]],
            ].map(([label, value]) => (
              <div key={label} className="bg-surface px-4 py-3">
                <p className="text-2xs uppercase tracking-wide text-ink-3">{label}</p>
                <p className="tabular mt-0.5 text-sm font-semibold text-ink">{value}</p>
              </div>
            ))}
          </div>
          <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-ink-3">
            Project description
          </h2>
          <div className="user-text mt-3 max-w-[var(--container-prose)] leading-relaxed text-ink-2">
            {job.description}
          </div>
          <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-ink-3">Skills</h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {job.skills.map((s) => (
              <SkillTag key={s.id} to={`/jobs?skills=${s.slug}`}>
                {s.name}
              </SkillTag>
            ))}
          </div>
          {job.attachmentCount > 0 ? (
            <>
              <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-ink-3">
                Attachments
              </h2>
              {job.attachments.length ? (
                <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-surface">
                  {job.attachments.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <FileText className="size-4 text-ink-3" aria-hidden="true" />
                      <a href={apiUrl(a.url)} className="text-pine hover:underline" rel="noopener">
                        {a.name}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 inline-flex items-center gap-2 text-sm text-ink-3">
                  <Paperclip className="size-4" aria-hidden="true" /> {job.attachmentCount} file
                  {job.attachmentCount === 1 ? '' : 's'} — sign in to view
                </p>
              )}
            </>
          ) : null}
          <div className="mt-10 border-t border-line pt-4">
            {job.viewer ? (
              <ReportButton targetType="JOB" targetId={job.id} label="Report this job" />
            ) : null}
          </div>
        </article>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="space-y-3 rounded-md border border-line bg-surface p-5">
            <ApplyPanel job={job} />
            <SaveButton job={job} />
            <p className="text-center text-xs text-ink-3">
              {job.proposalCount} proposal{job.proposalCount === 1 ? '' : 's'}
              {job.proposalDeadline ? ` · closes ${formatDate(job.proposalDeadline)}` : ''}
            </p>
          </div>
          <div className="rounded-md border border-line bg-surface">
            <h2 className="border-b border-line px-5 py-3 text-sm font-semibold">
              About the client
            </h2>
            <DefinitionList
              items={[
                {
                  term: 'Client',
                  value: job.client.companyName
                    ? `${job.client.displayName}, ${job.client.companyName}`
                    : job.client.displayName,
                },
                { term: 'Location', value: countryName(job.client.country) || '—' },
                {
                  term: 'Team size',
                  value: job.client.companySize ? LABELS.companySize[job.client.companySize] : '—',
                },
                { term: 'Member since', value: formatDate(job.client.memberSince) },
              ]}
            />
          </div>
          <p className="text-xs leading-relaxed text-ink-3">
            Payment is agreed directly between client and freelancer. Never share passwords or pay
            outside a written agreement.{' '}
            <Link to="/legal/payments-disclaimer" className="underline">
              Payments disclaimer
            </Link>
          </p>
        </aside>
      </div>
    </div>
  );
}
