import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Code2, ExternalLink, Globe, Link2, MapPin } from 'lucide-react';
import type { CurrencyCode } from '@devlance/shared';
import { ApiError, apiUrl, get } from '../../lib/api';
import { countryName, formatDate, formatMoney, LABELS } from '../../lib/format';
import { seo, setDocumentTitle } from '../../lib/seo';
import { useAccount } from '../../lib/session';
import { Avatar, Breadcrumbs, SkillTag } from '../../components/ui/data';
import { ErrorState, Loading } from '../../components/ui/feedback';
import { ButtonLink } from '../../components/ui/button';
import { Rating } from '../../features/marketplace';
import { ReportButton } from '../../features/report-button';
import { InviteDialog } from '../../features/invite-dialog';

export const meta = () => seo({ title: 'Developer profile' });

interface Profile {
  id: string;
  name: string;
  memberSince: string;
  headline: string;
  bio: string;
  primaryCategory: { name: string; slug: string } | null;
  hourlyRateMinor: string | null;
  currency: string;
  country: string | null;
  city: string | null;
  availability: keyof typeof LABELS.availability | null;
  languages: { name: string; level: string }[];
  githubUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
  avatarUrl: string | null;
  skills: { id: string; name: string; slug: string; yearsExperience: number }[];
  experiences: {
    id: string;
    title: string;
    company: string;
    location: string | null;
    startMonth: string;
    endMonth: string | null;
    description: string | null;
  }[];
  educations: {
    id: string;
    institution: string;
    degree: string | null;
    fieldOfStudy: string | null;
    startYear: number | null;
    endYear: number | null;
  }[];
  certifications: {
    id: string;
    name: string;
    issuer: string;
    issuedMonth: string | null;
    credentialUrl: string | null;
  }[];
  portfolio: {
    id: string;
    title: string;
    description: string;
    techStack: string[];
    liveUrl: string | null;
    repoUrl: string | null;
    files: { id: string; name: string; type: string | null; url: string }[];
  }[];
  stats: {
    completedAsFreelancer: number;
    activeContracts: number;
    rating: number | null;
    reviewCount: number;
  };
  reviews: {
    id: string;
    rating: number;
    body: string;
    publishedAt: string;
    projectTitle: string;
    reviewerName: string;
  }[];
}

/** External links are rendered with rel="nofollow ugc noopener noreferrer"; never fetched by the server. */
function ExtLink({
  href,
  icon,
  children,
}: {
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="nofollow ugc noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink hover:underline"
    >
      {icon}
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

const monthLabel = (m: string | null) =>
  m
    ? new Date(`${m}-01`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
    : 'Present';

export default function FreelancerProfilePage() {
  const { id = '' } = useParams();
  const { data: account } = useAccount();
  const {
    data: p,
    isLoading,
    error,
    refetch,
  } = useQuery({ queryKey: ['freelancer', id], queryFn: () => get<Profile>(`/freelancers/${id}`) });
  useEffect(() => {
    if (p) setDocumentTitle(`${p.name} — ${p.headline}`);
  }, [p]);

  if (isLoading)
    return (
      <div className="mx-auto max-w-[var(--container-page)] px-4 sm:px-6">
        <Loading label="Loading profile" />
      </div>
    );
  if (error || !p) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        {error instanceof ApiError && error.status === 404 ? (
          <>
            <h1 className="font-serif text-2xl font-semibold">This profile is not available</h1>
            <p className="mt-2 text-ink-2">
              The developer may have hidden their profile, or it may only be visible to signed-in
              users.
            </p>
            <ButtonLink to="/freelancers" className="mt-6">
              Browse developers
            </ButtonLink>
          </>
        ) : (
          <ErrorState error={error} onRetry={() => void refetch()} />
        )}
      </div>
    );
  }
  const isSelf = account?.id === p.id;
  return (
    <div className="mx-auto max-w-[var(--container-page)] px-4 py-8 sm:px-6">
      <Breadcrumbs items={[{ label: 'Developers', to: '/freelancers' }, { label: p.name }]} />
      <header className="mt-6 flex flex-col gap-6 border-b border-line pb-8 md:flex-row md:items-start md:justify-between">
        <div className="flex gap-5">
          <Avatar name={p.name} src={p.avatarUrl} size={88} />
          <div>
            <h1 className="font-serif text-2xl font-semibold">{p.name}</h1>
            <p className="mt-1 text-md text-ink-2">{p.headline}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-3">
              {p.country ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  {[p.city, countryName(p.country)].filter(Boolean).join(', ')}
                </span>
              ) : null}
              {p.availability ? <span>{LABELS.availability[p.availability]}</span> : null}
              <span>Member since {formatDate(p.memberSince)}</span>
            </div>
            <div className="mt-3">
              <Rating value={p.stats.rating} count={p.stats.reviewCount} />
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-3 md:w-64">
          {p.hourlyRateMinor ? (
            <p className="tabular text-xl font-semibold">
              {formatMoney(p.hourlyRateMinor, p.currency as CurrencyCode)}{' '}
              <span className="text-sm font-normal text-ink-3">/ hour</span>
            </p>
          ) : null}
          {isSelf ? (
            <ButtonLink to="/app/profile" variant="secondary">
              Edit your profile
            </ButtonLink>
          ) : account?.capabilities.client ? (
            <InviteDialog freelancerId={p.id} freelancerName={p.name} />
          ) : !account ? (
            <ButtonLink to={`/sign-in?redirect=/freelancers/${p.id}`}>Sign in to invite</ButtonLink>
          ) : null}
          <p className="tabular text-xs text-ink-3">
            {p.stats.completedAsFreelancer} completed contract
            {p.stats.completedAsFreelancer === 1 ? '' : 's'} on this platform
          </p>
        </div>
      </header>

      <div className="mt-8 grid gap-12 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-10">
          <section aria-labelledby="about">
            <h2 id="about" className="text-sm font-semibold uppercase tracking-wide text-ink-3">
              About
            </h2>
            <p className="user-text mt-3 max-w-[var(--container-prose)] leading-relaxed text-ink-2">
              {p.bio || 'No biography yet.'}
            </p>
          </section>

          <section aria-labelledby="portfolio">
            <h2 id="portfolio" className="text-sm font-semibold uppercase tracking-wide text-ink-3">
              Portfolio
            </h2>
            {p.portfolio.length === 0 ? (
              <p className="mt-3 text-sm text-ink-3">No portfolio projects yet.</p>
            ) : null}
            <div className="mt-4 divide-y divide-line border-y border-line">
              {p.portfolio.map((project) => (
                <article key={project.id} className="py-5">
                  <h3 className="font-semibold text-ink">{project.title}</h3>
                  <p className="user-text mt-1.5 text-sm text-ink-2">{project.description}</p>
                  {project.files.some((f) => f.type?.startsWith('image/')) ? (
                    <div className="mt-3 flex gap-2 overflow-x-auto">
                      {project.files
                        .filter((f) => f.type?.startsWith('image/'))
                        .map((f) => (
                          <img
                            key={f.id}
                            src={apiUrl(f.url)}
                            alt={`${project.title}: ${f.name}`}
                            className="h-32 w-auto rounded-sm border border-line object-cover"
                            loading="lazy"
                          />
                        ))}
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    {project.techStack.map((t) => (
                      <SkillTag key={t}>{t}</SkillTag>
                    ))}
                    {project.liveUrl ? (
                      <ExtLink href={project.liveUrl} icon={<ExternalLink className="size-3.5" />}>
                        Live site
                      </ExtLink>
                    ) : null}
                    {project.repoUrl ? (
                      <ExtLink href={project.repoUrl} icon={<Code2 className="size-3.5" />}>
                        Repository
                      </ExtLink>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section aria-labelledby="experience">
            <h2
              id="experience"
              className="text-sm font-semibold uppercase tracking-wide text-ink-3"
            >
              Experience
            </h2>
            <ol className="mt-4 space-y-5">
              {p.experiences.map((e) => (
                <li key={e.id} className="grid gap-1 sm:grid-cols-[9rem_1fr]">
                  <p className="tabular text-xs text-ink-3">
                    {monthLabel(e.startMonth)} – {monthLabel(e.endMonth)}
                  </p>
                  <div>
                    <p className="font-medium text-ink">
                      {e.title}, {e.company}
                    </p>
                    {e.description ? (
                      <p className="user-text mt-1 text-sm text-ink-2">{e.description}</p>
                    ) : null}
                  </div>
                </li>
              ))}
              {p.experiences.length === 0 ? (
                <li className="text-sm text-ink-3">No experience listed.</li>
              ) : null}
            </ol>
          </section>

          <section aria-labelledby="reviews">
            <h2 id="reviews" className="text-sm font-semibold uppercase tracking-wide text-ink-3">
              Reviews from completed contracts
            </h2>
            {p.reviews.length === 0 ? (
              <p className="mt-3 text-sm text-ink-3">No reviews yet.</p>
            ) : null}
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {p.reviews.map((r) => (
                <li key={r.id} className="py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium text-ink">{r.projectTitle}</p>
                    <p className="text-xs text-ink-3">{formatDate(r.publishedAt)}</p>
                  </div>
                  <p className="mt-1 text-sm" aria-label={`Rated ${r.rating} out of 5`}>
                    <span className="text-ochre" aria-hidden="true">
                      {'★'.repeat(r.rating)}
                    </span>
                    <span className="text-line-strong" aria-hidden="true">
                      {'★'.repeat(5 - r.rating)}
                    </span>
                  </p>
                  <p className="user-text mt-1 text-sm text-ink-2">{r.body}</p>
                  <p className="mt-1 text-xs text-ink-3">— {r.reviewerName}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-8">
          <section aria-labelledby="skills">
            <h2 id="skills" className="text-sm font-semibold uppercase tracking-wide text-ink-3">
              Skills
            </h2>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {p.skills.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-mono text-xs text-ink">{s.name}</span>
                  <span className="tabular text-xs text-ink-3">{s.yearsExperience} yr</span>
                </li>
              ))}
            </ul>
          </section>
          {p.languages.length ? (
            <section aria-labelledby="languages">
              <h2
                id="languages"
                className="text-sm font-semibold uppercase tracking-wide text-ink-3"
              >
                Languages
              </h2>
              <ul className="mt-3 space-y-1 text-sm text-ink-2">
                {p.languages.map((l) => (
                  <li key={l.name}>
                    {l.name} <span className="text-ink-3">· {l.level.toLowerCase()}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {p.certifications.length ? (
            <section aria-labelledby="certs">
              <h2 id="certs" className="text-sm font-semibold uppercase tracking-wide text-ink-3">
                Certifications
              </h2>
              <ul className="mt-3 space-y-2 text-sm">
                {p.certifications.map((c) => (
                  <li key={c.id}>
                    <p className="text-ink">{c.name}</p>
                    <p className="text-xs text-ink-3">{c.issuer}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="links" className="space-y-2">
            <h2 id="links" className="text-sm font-semibold uppercase tracking-wide text-ink-3">
              Links
            </h2>
            <div className="flex flex-col gap-2">
              {p.githubUrl ? (
                <ExtLink href={p.githubUrl} icon={<Code2 className="size-4" />}>
                  GitHub
                </ExtLink>
              ) : null}
              {p.linkedinUrl ? (
                <ExtLink href={p.linkedinUrl} icon={<Link2 className="size-4" />}>
                  LinkedIn
                </ExtLink>
              ) : null}
              {p.websiteUrl ? (
                <ExtLink href={p.websiteUrl} icon={<Globe className="size-4" />}>
                  Website
                </ExtLink>
              ) : null}
            </div>
            <p className="pt-2 text-xs text-ink-3">
              Links are provided by the developer and are not verified by us.
            </p>
          </section>
          {account && !isSelf ? (
            <ReportButton targetType="USER" targetId={p.id} label="Report this profile" />
          ) : null}
          {!account ? (
            <p className="text-xs text-ink-3">
              <Link to="/sign-up" className="underline">
                Create an account
              </Link>{' '}
              to contact developers.
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
