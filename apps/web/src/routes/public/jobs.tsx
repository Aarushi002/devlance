import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search, SlidersHorizontal } from 'lucide-react';
import { get, qs } from '../../lib/api';
import { seo } from '../../lib/seo';
import { useDebounced } from '../../hooks/use-debounced';
import { Pagination } from '../../components/ui/data';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/feedback';
import { Select } from '../../components/ui/field';
import { JobRow, useCategories, type JobSummary, type Paginated } from '../../features/marketplace';
import { cn } from '../../lib/cn';

export const meta = () =>
  seo({
    title: 'Browse software development jobs',
    description:
      'Open web, mobile and software development jobs. Filter by stack, budget, project type and experience level.',
    path: '/jobs',
  });

const FILTER_KEYS = [
  'q',
  'category',
  'skills',
  'type',
  'experience',
  'budgetMin',
  'budgetMax',
  'posted',
  'sort',
  'page',
] as const;

export default function Jobs() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const debounced = useDebounced(text, 350);
  const categories = useCategories();

  // Keep the URL in sync with the debounced search text (shareable, back-button friendly).
  useEffect(() => {
    if ((params.get('q') ?? '') === debounced) return;
    const next = new URLSearchParams(params);
    if (debounced) next.set('q', debounced);
    else next.delete('q');
    next.delete('page');
    setParams(next, { replace: true });
  }, [debounced, params, setParams]);

  const query = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? undefined]));
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['jobs', 'search', query],
    queryFn: ({ signal }) =>
      get<Paginated<JobSummary>>(
        `/jobs${qs({ ...query, sort: query['sort'] ?? (query['q'] ? 'relevance' : 'newest'), pageSize: 20 })}`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };
  const activeFilters = FILTER_KEYS.filter(
    (k) => !['q', 'sort', 'page'].includes(k) && params.get(k),
  ).length;

  return (
    <div className="mx-auto max-w-[var(--container-page)] px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-1 border-b border-line pb-6">
        <h1 className="font-serif text-2xl font-semibold">Jobs</h1>
        <p className="text-sm text-ink-3">
          Open web, mobile and software development work. Budgets shown in the client’s currency.
        </p>
      </header>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <label htmlFor="job-search" className="sr-only">
            Search jobs
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden="true"
          />
          <input
            id="job-search"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={200}
            placeholder="Search by title, description or technology"
            className="h-10 w-full rounded-sm border border-line-strong bg-surface pl-9 pr-3 text-sm focus:border-pine focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <label htmlFor="job-sort" className="sr-only">
            Sort
          </label>
          <Select
            id="job-sort"
            value={params.get('sort') ?? (params.get('q') ? 'relevance' : 'newest')}
            onChange={(e) => set('sort', e.target.value)}
            className="w-44"
          >
            {params.get('q') ? <option value="relevance">Best match</option> : null}
            <option value="newest">Newest</option>
            <option value="budget_high">Highest budget</option>
            <option value="budget_low">Lowest budget</option>
          </Select>
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            aria-controls="job-filters"
            className="inline-flex h-10 items-center gap-2 rounded-sm border border-line-strong bg-surface px-3 text-sm lg:hidden"
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" /> Filters
            {activeFilters ? ` (${activeFilters})` : ''}
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[15rem_1fr]">
        <aside
          id="job-filters"
          aria-label="Filters"
          className={cn('space-y-6', !filtersOpen && 'hidden lg:block')}
        >
          <fieldset>
            <legend className="mb-2 text-2xs font-semibold uppercase tracking-wide text-ink-3">
              Category
            </legend>
            <Select
              aria-label="Category"
              value={params.get('category') ?? ''}
              onChange={(e) => set('category', e.target.value || null)}
            >
              <option value="">All categories</option>
              {categories.data?.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-2xs font-semibold uppercase tracking-wide text-ink-3">
              Project type
            </legend>
            {[
              ['', 'Any'],
              ['FIXED', 'Fixed price'],
              ['HOURLY', 'Hourly'],
            ].map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 py-1 text-sm">
                <input
                  type="radio"
                  name="type"
                  className="accent-pine"
                  checked={(params.get('type') ?? '') === value}
                  onChange={() => set('type', value || null)}
                />{' '}
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-2xs font-semibold uppercase tracking-wide text-ink-3">
              Experience level
            </legend>
            {[
              ['', 'Any'],
              ['ENTRY', 'Entry'],
              ['INTERMEDIATE', 'Intermediate'],
              ['EXPERT', 'Expert'],
            ].map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 py-1 text-sm">
                <input
                  type="radio"
                  name="experience"
                  className="accent-pine"
                  checked={(params.get('experience') ?? '') === value}
                  onChange={() => set('experience', value || null)}
                />{' '}
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-2xs font-semibold uppercase tracking-wide text-ink-3">
              Budget (₹)
            </legend>
            <div className="flex items-center gap-2">
              <input
                aria-label="Minimum budget"
                inputMode="numeric"
                placeholder="Min"
                defaultValue={params.get('budgetMin') ?? ''}
                onBlur={(e) => set('budgetMin', e.target.value.replace(/\D/g, '') || null)}
                className="h-9 w-full rounded-sm border border-line-strong bg-surface px-2 text-sm"
              />
              <span className="text-ink-3" aria-hidden="true">
                –
              </span>
              <input
                aria-label="Maximum budget"
                inputMode="numeric"
                placeholder="Max"
                defaultValue={params.get('budgetMax') ?? ''}
                onBlur={(e) => set('budgetMax', e.target.value.replace(/\D/g, '') || null)}
                className="h-9 w-full rounded-sm border border-line-strong bg-surface px-2 text-sm"
              />
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-2xs font-semibold uppercase tracking-wide text-ink-3">
              Posted
            </legend>
            <Select
              aria-label="Posted within"
              value={params.get('posted') ?? ''}
              onChange={(e) => set('posted', e.target.value || null)}
            >
              <option value="">Any time</option>
              <option value="24h">Last 24 hours</option>
              <option value="3d">Last 3 days</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </Select>
          </fieldset>
          {activeFilters || params.get('q') ? (
            <button
              type="button"
              className="text-sm font-medium text-pine hover:underline"
              onClick={() => {
                setText('');
                setParams(new URLSearchParams());
              }}
            >
              Clear all filters
            </button>
          ) : null}
        </aside>

        <section aria-labelledby="results-heading" aria-busy={isFetching}>
          <h2 id="results-heading" className="sr-only">
            Results
          </h2>
          <p className="mb-3 text-sm text-ink-3" aria-live="polite">
            {data ? `${data.total.toLocaleString()} open job${data.total === 1 ? '' : 's'}` : ' '}
          </p>
          {isLoading ? <SkeletonRows rows={5} /> : null}
          {isError ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
          {data && data.items.length === 0 ? (
            <EmptyState
              title="No jobs match these filters"
              description="Try fewer filters or a broader search term."
              icon={<Search className="size-6" />}
            />
          ) : null}
          {data && data.items.length > 0 ? (
            <div
              className={cn(
                'divide-y divide-line rounded-md border border-line bg-surface transition-opacity',
                isFetching && 'opacity-70',
              )}
            >
              {data.items.map((job) => (
                <JobRow key={job.id} job={job} />
              ))}
            </div>
          ) : null}
          {data ? (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPage={(p) => set('page', String(p))}
            />
          ) : null}
        </section>
      </div>
    </div>
  );
}
