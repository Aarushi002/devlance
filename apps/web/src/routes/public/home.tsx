import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Search } from 'lucide-react';
import { brand } from '@devlance/shared';
import { get } from '../../lib/api';
import { seo } from '../../lib/seo';
import { ButtonLink } from '../../components/ui/button';
import { SkeletonRows } from '../../components/ui/feedback';
import { JobRow, useCategories, type JobSummary, type Paginated } from '../../features/marketplace';
import { FAQ_ITEMS } from '../../content/faq';

export const meta = () =>
  seo({
    title: brand.name,
    path: '/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: brand.name,
      url: import.meta.env.VITE_PUBLIC_SITE_URL ?? undefined,
    },
  });

function HeroSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      className="mt-8 flex max-w-xl flex-col gap-2 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(`/jobs${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
      }}
    >
      <label htmlFor="hero-search" className="sr-only">
        Search jobs
      </label>
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3"
          aria-hidden="true"
        />
        <input
          id="hero-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="React dashboard, Flutter app, API integration…"
          className="h-12 w-full rounded-sm border border-line-strong bg-surface pl-10 pr-3 text-base placeholder:text-ink-3 focus:border-pine focus:outline-none"
        />
      </div>
      <button
        type="submit"
        className="h-12 rounded-sm bg-pine px-5 text-sm font-medium text-white hover:bg-pine-hover"
      >
        Search jobs
      </button>
    </form>
  );
}

function RecentJobs() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['jobs', 'home'],
    queryFn: () => get<Paginated<JobSummary>>('/jobs?pageSize=5&sort=newest'),
  });
  return (
    <section aria-labelledby="recent-jobs" className="rounded-md border border-line bg-surface">
      <div className="flex items-baseline justify-between border-b border-line px-5 py-3">
        <h2 id="recent-jobs" className="text-sm font-semibold">
          Recently posted
        </h2>
        <Link to="/jobs" className="text-xs font-medium text-pine hover:underline">
          All jobs
        </Link>
      </div>
      {isLoading ? <SkeletonRows rows={3} /> : null}
      {isError ? (
        <p className="px-5 py-6 text-sm text-ink-3">Jobs are temporarily unavailable.</p>
      ) : null}
      {data && data.items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-ink-3">
          No open jobs at the moment. Check back soon, or post the first one.
        </p>
      ) : null}
      {data ? (
        <div className="divide-y divide-line">
          {data.items.map((job) => (
            <JobRow key={job.id} job={job} compact />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function CategoryIndex() {
  const { data } = useCategories();
  if (!data) return null;
  return (
    <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
      {data.map((c) => (
        <li key={c.id} className="border-b border-line">
          <Link
            to={`/jobs?category=${c.slug}`}
            className="group flex items-baseline justify-between gap-4 py-3.5"
          >
            <span>
              <span className="block font-medium text-ink group-hover:underline">{c.name}</span>
              <span className="mt-0.5 block text-xs text-ink-3">
                {c.skills
                  .slice(0, 3)
                  .map((s) => s.name)
                  .join(' · ')}
              </span>
            </span>
            <span className="tabular shrink-0 text-xs text-ink-3">{c.openJobs} open</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const STEPS = {
  client: [
    [
      'Write a scoped brief',
      'Describe the outcome, the stack you use and a realistic budget in rupees. Drafts are private until you publish.',
    ],
    [
      'Compare proposals side by side',
      'See each developer’s price, timeline, approach and relevant portfolio work. Shortlist and message the ones you like.',
    ],
    [
      'Hire and run the project',
      'Send a contract with milestones. Review each delivery, ask for revisions, and close the contract when you are satisfied.',
    ],
  ],
  freelancer: [
    [
      'Build a profile that shows your work',
      'Skills, experience and portfolio projects with links to live sites and repositories.',
    ],
    [
      'Apply to work that fits',
      'Search by stack, budget and project type. Write a specific proposal with your price and plan.',
    ],
    [
      'Deliver in milestones',
      'Submit work against milestones, respond to revision requests and build a track record with verified reviews.',
    ],
  ],
};

export default function Home() {
  return (
    <>
      <section className="border-b border-line">
        <div className="mx-auto grid max-w-[var(--container-page)] gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-20">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-pine">
              Web · Mobile · Software
            </p>
            <h1 className="mt-4 max-w-xl font-serif text-3xl font-semibold leading-[1.12] sm:text-4xl">
              Hire developers for scoped software projects.
            </h1>
            <p className="mt-5 max-w-lg text-md leading-relaxed text-ink-2">
              {brand.name} connects businesses with independent developers and small studios. Post a
              brief, compare proposals on price and approach, and run the work through milestones.
            </p>
            <HeroSearch />
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              <ButtonLink to="/sign-up?role=client" variant="secondary">
                Post a job
              </ButtonLink>
              <Link
                to="/sign-up?role=freelancer"
                className="inline-flex items-center gap-1 font-medium text-pine hover:underline"
              >
                Find freelance work <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <RecentJobs />
        </div>
      </section>

      <section
        className="mx-auto max-w-[var(--container-page)] px-4 py-16 sm:px-6"
        aria-labelledby="services"
      >
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <h2 id="services" className="font-serif text-2xl font-semibold">
            Services
          </h2>
          <Link to="/categories" className="text-sm font-medium text-pine hover:underline">
            All categories and skills
          </Link>
        </div>
        <div className="mt-6">
          <CategoryIndex />
        </div>
      </section>

      <section className="border-y border-line bg-surface" aria-labelledby="how">
        <div className="mx-auto max-w-[var(--container-page)] px-4 py-16 sm:px-6">
          <h2 id="how" className="font-serif text-2xl font-semibold">
            How it works
          </h2>
          <div className="mt-8 grid gap-12 lg:grid-cols-2">
            {(['client', 'freelancer'] as const).map((side) => (
              <div key={side}>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-3">
                  {side === 'client' ? 'If you are hiring' : 'If you are a developer'}
                </h3>
                <ol className="mt-4 space-y-6">
                  {STEPS[side].map(([title, body], i) => (
                    <li key={title} className="grid grid-cols-[2rem_1fr] gap-3">
                      <span className="font-mono text-sm text-pine">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <p className="font-medium text-ink">{title}</p>
                        <p className="mt-1 text-sm text-ink-2">{body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        className="mx-auto grid max-w-[var(--container-page)] gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.4fr]"
        aria-labelledby="trust"
      >
        <div>
          <h2 id="trust" className="font-serif text-2xl font-semibold">
            Trust and safety
          </h2>
          <p className="mt-3 text-ink-2">
            What we do, and what we do not do, so you can decide how to work.
          </p>
          <Link
            to="/trust-and-safety"
            className="mt-4 inline-block text-sm font-medium text-pine hover:underline"
          >
            Read the full trust and safety page
          </Link>
        </div>
        <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {[
            [
              'Verified email for every account',
              'Everyone must confirm an email address before posting, bidding or messaging. We do not verify government identity, and we never display a badge that suggests we did.',
            ],
            [
              'Private by default',
              'Proposals, contracts, messages and files are visible only to the people involved. Administrators cannot read your messages.',
            ],
            [
              'Files are checked',
              'Uploads are type-checked and scanned for known malware before anyone can download them.',
            ],
            [
              'Payments are between you',
              `${brand.name} does not process, hold or protect payments in this release. Agree payment terms in your contract before work starts.`,
            ],
          ].map(([term, desc]) => (
            <div key={term} className="border-t border-line pt-4">
              <dt className="font-medium text-ink">{term}</dt>
              <dd className="mt-1 text-sm text-ink-2">{desc}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="border-t border-line" aria-labelledby="faq">
        <div className="mx-auto max-w-[var(--container-page)] px-4 py-16 sm:px-6">
          <h2 id="faq" className="font-serif text-2xl font-semibold">
            Questions people ask first
          </h2>
          <div className="mt-6 max-w-3xl divide-y divide-line border-y border-line">
            {FAQ_ITEMS.slice(0, 5).map((item) => (
              <details key={item.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink">
                  {item.q}
                  <span
                    className="text-ink-3 transition-transform group-open:rotate-45"
                    aria-hidden="true"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-2 text-sm text-ink-2">{item.a}</p>
              </details>
            ))}
          </div>
          <Link
            to="/help"
            className="mt-5 inline-block text-sm font-medium text-pine hover:underline"
          >
            More answers in the help centre
          </Link>
        </div>
      </section>
    </>
  );
}
