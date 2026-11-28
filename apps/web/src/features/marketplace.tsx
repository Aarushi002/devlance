import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Clock, MapPin, Star } from 'lucide-react';
import { get } from '../lib/api';
import { budgetLabel, countryName, formatMoney, LABELS, timeAgo } from '../lib/format';
import { Avatar, SkillTag, Status } from '../components/ui/data';
import type { CurrencyCode } from '@devlance/shared';

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  skills: { id: string; slug: string; name: string }[];
  openJobs: number;
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => get<Category[]>('/taxonomy/categories'),
    staleTime: 5 * 60_000,
  });
}

export interface JobSummary {
  id: string;
  title: string;
  excerpt: string;
  experienceLevel: keyof typeof LABELS.experienceLevel;
  projectType: 'FIXED' | 'HOURLY';
  currency: string;
  budgetMinMinor: string | null;
  budgetMaxMinor: string | null;
  hourlyRateMinMinor: string | null;
  hourlyRateMaxMinor: string | null;
  estimatedHours: number | null;
  estimatedDuration: keyof typeof LABELS.duration;
  deadline: string | null;
  proposalDeadline: string | null;
  visibility: 'PUBLIC' | 'INVITE_ONLY';
  status: keyof typeof LABELS.jobStatus;
  publishedAt: string | null;
  proposalCount: number;
  category: { id: string; name: string; slug: string };
  skills: { id: string; name: string; slug: string }[];
  client: { id: string; displayName: string; companyName: string | null; country: string | null };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export function jobStatusTone(status: JobSummary['status']) {
  return status === 'PUBLISHED'
    ? 'pine'
    : status === 'IN_PROGRESS' || status === 'AWARDED'
      ? 'info'
      : status === 'DRAFT' || status === 'PAUSED'
        ? 'warning'
        : status === 'COMPLETED'
          ? 'success'
          : 'neutral';
}

/** A job listing row: dense, scannable, budget-first. */
export function JobRow({
  job,
  to,
  showStatus,
  trailing,
  compact,
}: {
  job: JobSummary;
  to?: string;
  showStatus?: boolean;
  trailing?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <article className="group relative px-5 py-5 hover:bg-paper/70">
      <div
        className={
          compact
            ? 'flex flex-col gap-3'
            : 'flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'
        }
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
            <span>{job.category.name}</span>
            {job.publishedAt ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3" aria-hidden="true" /> Posted {timeAgo(job.publishedAt)}
              </span>
            ) : null}
            {showStatus ? (
              <Status tone={jobStatusTone(job.status)}>{LABELS.jobStatus[job.status]}</Status>
            ) : null}
          </div>
          <h3 className="mt-1.5 text-md font-semibold leading-snug text-ink">
            <Link
              to={to ?? `/jobs/${job.id}`}
              className="after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus"
            >
              {job.title}
            </Link>
          </h3>
          {compact ? null : <p className="mt-1.5 line-clamp-2 text-sm text-ink-2">{job.excerpt}</p>}
          <div className="relative mt-3 flex flex-wrap gap-1.5">
            {job.skills.slice(0, 6).map((s) => (
              <SkillTag key={s.id}>{s.name}</SkillTag>
            ))}
          </div>
        </div>
        <dl
          className={
            compact
              ? 'flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm'
              : 'flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm sm:grid sm:w-56 sm:shrink-0 sm:grid-cols-1 sm:text-right'
          }
        >
          <div>
            <dt className="sr-only">Budget</dt>
            <dd className="tabular font-semibold text-ink">{budgetLabel(job)}</dd>
          </div>
          <div>
            <dt className="sr-only">Type and level</dt>
            <dd className="text-xs text-ink-3">
              {LABELS.projectType[job.projectType]} · {LABELS.experienceLevel[job.experienceLevel]}
            </dd>
          </div>
          <div>
            <dt className="sr-only">Proposals</dt>
            <dd className="tabular text-xs text-ink-3">
              {job.proposalCount === 0
                ? 'No proposals yet'
                : `${job.proposalCount} proposal${job.proposalCount === 1 ? '' : 's'}`}
            </dd>
          </div>
          {trailing ? <div className="relative">{trailing}</div> : null}
        </dl>
      </div>
    </article>
  );
}

export interface FreelancerSummary {
  id: string;
  name: string;
  headline: string;
  hourlyRateMinor: string | null;
  currency: string;
  country: string | null;
  availability: keyof typeof LABELS.availability | null;
  avatarUrl: string | null;
  category: { name: string; slug: string } | null;
  skills: { name: string; slug: string }[];
  rating: number | null;
  reviewCount: number;
}

export function FreelancerRow({ freelancer }: { freelancer: FreelancerSummary }) {
  return (
    <article className="relative flex gap-4 px-5 py-5 hover:bg-paper/70">
      <Avatar name={freelancer.name} src={freelancer.avatarUrl} size={48} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h3 className="font-semibold text-ink">
            <Link
              to={`/freelancers/${freelancer.id}`}
              className="after:absolute after:inset-0 hover:underline"
            >
              {freelancer.name}
            </Link>
          </h3>
          {freelancer.hourlyRateMinor ? (
            <p className="tabular text-sm font-semibold text-ink">
              {formatMoney(freelancer.hourlyRateMinor, freelancer.currency as CurrencyCode)} / hr
            </p>
          ) : null}
        </div>
        <p className="mt-0.5 text-sm text-ink-2">{freelancer.headline}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
          {freelancer.country ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" aria-hidden="true" /> {countryName(freelancer.country)}
            </span>
          ) : null}
          {freelancer.availability ? (
            <span>{LABELS.availability[freelancer.availability]}</span>
          ) : null}
          {freelancer.rating !== null ? (
            <span className="inline-flex items-center gap-1">
              <Star className="size-3 fill-ochre text-ochre" aria-hidden="true" />
              <span className="tabular">{freelancer.rating.toFixed(1)}</span> (
              {freelancer.reviewCount} review{freelancer.reviewCount === 1 ? '' : 's'})
            </span>
          ) : (
            <span>No reviews yet</span>
          )}
        </div>
        <div className="relative mt-3 flex flex-wrap gap-1.5">
          {freelancer.skills.map((s) => (
            <SkillTag key={s.slug}>{s.name}</SkillTag>
          ))}
        </div>
      </div>
    </article>
  );
}

export function Rating({ value, count }: { value: number | null; count: number }) {
  if (value === null) return <span className="text-sm text-ink-3">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span className="flex" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            className={
              i <= Math.round(value)
                ? 'size-3.5 fill-ochre text-ochre'
                : 'size-3.5 text-line-strong'
            }
          />
        ))}
      </span>
      <span className="tabular font-medium text-ink">{value.toFixed(1)}</span>
      <span className="text-ink-3">
        ({count} review{count === 1 ? '' : 's'})
      </span>
    </span>
  );
}
