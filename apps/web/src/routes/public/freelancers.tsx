import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { get, qs } from '../../lib/api';
import { seo } from '../../lib/seo';
import { useDebounced } from '../../hooks/use-debounced';
import { Pagination } from '../../components/ui/data';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/feedback';
import { Select } from '../../components/ui/field';
import {
  FreelancerRow,
  useCategories,
  type FreelancerSummary,
  type Paginated,
} from '../../features/marketplace';

export const meta = () =>
  seo({
    title: 'Hire web, mobile and software developers',
    description: 'Browse independent developers by skill, category, availability and country.',
    path: '/freelancers',
  });

export default function Freelancers() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const debounced = useDebounced(text, 350);
  const categories = useCategories();

  useEffect(() => {
    if ((params.get('q') ?? '') === debounced) return;
    const next = new URLSearchParams(params);
    if (debounced) next.set('q', debounced);
    else next.delete('q');
    next.delete('page');
    setParams(next, { replace: true });
  }, [debounced, params, setParams]);

  const query = {
    q: params.get('q') ?? undefined,
    category: params.get('category') ?? undefined,
    availability: params.get('availability') ?? undefined,
    page: params.get('page') ?? undefined,
  };
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['freelancers', query],
    queryFn: ({ signal }) =>
      get<Paginated<FreelancerSummary>>(`/freelancers${qs({ ...query, pageSize: 20 })}`, signal),
    placeholderData: keepPreviousData,
  });
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };

  return (
    <div className="mx-auto max-w-[var(--container-page)] px-4 py-10 sm:px-6">
      <header className="border-b border-line pb-6">
        <h1 className="font-serif text-2xl font-semibold">Developers</h1>
        <p className="mt-1 text-sm text-ink-3">
          Independent developers and studios. Profiles show skills, experience, portfolio work and
          verified reviews from completed contracts.
        </p>
      </header>
      <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_14rem_12rem]">
        <div className="relative">
          <label htmlFor="freelancer-search" className="sr-only">
            Search developers
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden="true"
          />
          <input
            id="freelancer-search"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={200}
            placeholder="Search by skill, technology or experience"
            className="h-10 w-full rounded-sm border border-line-strong bg-surface pl-9 pr-3 text-sm focus:border-pine focus:outline-none"
          />
        </div>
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
        <Select
          aria-label="Availability"
          value={params.get('availability') ?? ''}
          onChange={(e) => set('availability', e.target.value || null)}
        >
          <option value="">Any availability</option>
          <option value="FULL_TIME">Full time</option>
          <option value="PART_TIME">Part time</option>
          <option value="LIMITED">Limited</option>
        </Select>
      </div>
      <p className="mb-3 mt-6 text-sm text-ink-3" aria-live="polite">
        {data ? `${data.total.toLocaleString()} developer${data.total === 1 ? '' : 's'}` : ' '}
      </p>
      {isLoading ? <SkeletonRows rows={5} /> : null}
      {isError ? <ErrorState error={error} onRetry={() => void refetch()} /> : null}
      {data && data.items.length === 0 ? (
        <EmptyState
          title="No developers match"
          description="Try a different skill or remove a filter."
        />
      ) : null}
      {data && data.items.length > 0 ? (
        <div className="divide-y divide-line rounded-md border border-line bg-surface">
          {data.items.map((f) => (
            <FreelancerRow key={f.id} freelancer={f} />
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
    </div>
  );
}
