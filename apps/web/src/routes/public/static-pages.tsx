import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { brand } from '@devlance/shared';
import { FAQ_ITEMS } from '../../content/faq';
import { ApiError, post } from '../../lib/api';
import { EditorialPage } from '../../components/layout/page';
import { Button, ButtonLink } from '../../components/ui/button';
import { Alert } from '../../components/ui/feedback';
import { Field, Input, Select, Textarea } from '../../components/ui/field';
import { useCategories } from '../../features/marketplace';

export function HowItWorksPage() {
  return (
    <EditorialPage
      eyebrow="How it works"
      title="From brief to finished project"
      intro={`${brand.name} keeps the whole engagement in one place: the brief, the proposals, the contract, the conversation and the deliverables.`}
    >
      <div className="prose-ledger">
        <h2>1. The client writes a brief</h2>
        <p>
          Clients describe the outcome they need, the technologies involved, whether the work is
          fixed-price or hourly, and a budget range. A job can be public or invite-only, and stays a
          private draft until it is published.
        </p>
        <h2>2. Developers send proposals</h2>
        <p>
          Developers with a complete profile and a verified email can send a proposal with their
          price, delivery time, approach and relevant portfolio projects. Proposals are private
          between the developer and the client.
        </p>
        <h2>3. The client compares and shortlists</h2>
        <p>
          Clients compare proposals, read profiles and reviews, shortlist candidates and message
          them to clarify details.
        </p>
        <h2>4. A contract is offered and accepted</h2>
        <p>
          The client sends a contract offer with the scope, dates and, for fixed-price work,
          milestones. The agreed amount is taken from the proposal. The developer accepts or
          declines.
        </p>
        <h2>5. Work is delivered in milestones</h2>
        <p>
          The developer submits deliverables with files and notes. The client approves them or
          requests a revision. Every step appears on the contract timeline.
        </p>
        <h2>6. Completion and reviews</h2>
        <p>
          When the client confirms completion, both sides can leave a review. Reviews stay hidden
          until both are in, or for 30 days, so they are honest.
        </p>
        <h2>About payment</h2>
        <p>
          {brand.name} does not process payments in this release. Agree payment terms in writing
          before work starts.{' '}
          <Link to="/legal/payments-disclaimer">Read the payments disclaimer</Link>.
        </p>
      </div>
      <div className="mt-10 flex flex-wrap gap-3">
        <ButtonLink to="/sign-up?role=client">Post a job</ButtonLink>
        <ButtonLink to="/sign-up?role=freelancer" variant="secondary">
          Join as a developer
        </ButtonLink>
      </div>
    </EditorialPage>
  );
}

export function AboutPage() {
  return (
    <EditorialPage eyebrow="About" title={`Why ${brand.name} exists`}>
      <div className="prose-ledger">
        <p>
          Most freelance marketplaces cover every kind of work. {brand.name} focuses on one:
          building and maintaining software. That focus lets us design for how software projects
          actually run — scoped briefs, technical skills, milestones, deliverables and revisions.
        </p>
        <p>
          We are starting in India, with prices in rupees by default, and the platform is built to
          support clients and developers in other countries and currencies.
        </p>
        <h2>What we believe</h2>
        <ul>
          <li>Clear scope prevents most disputes.</li>
          <li>
            Private information should stay private: proposals, contracts and messages are visible
            only to the people involved.
          </li>
          <li>Reviews should be earned through completed work, never purchased or invented.</li>
        </ul>
        <h2>Company</h2>
        <p>
          {brand.company.legalName}. Contact: {brand.company.supportEmail}.
        </p>
      </div>
    </EditorialPage>
  );
}

export function TrustPage() {
  return (
    <EditorialPage
      eyebrow="Trust and safety"
      title="How we keep the marketplace safe"
      intro="An honest account of the protections we have, and their limits."
    >
      <div className="prose-ledger">
        <h2>Accounts</h2>
        <p>
          Every account must verify an email address before posting, bidding or messaging. We do not
          verify government identity. Optional GitHub, LinkedIn and website links are provided by
          users and are not verified by us.
        </p>
        <h2>Privacy</h2>
        <p>
          Proposals, contracts, messages and files are visible only to the people involved, enforced
          on our servers and in our database. Administrators cannot read private conversations;
          moderators only see content attached to a report.
        </p>
        <h2>Files</h2>
        <p>
          Uploads are checked for their real file type and scanned for known malware before anyone
          can download them. Scanning cannot detect every threat, so open files from people you do
          not know with care.
        </p>
        <h2>Payments</h2>
        <p>
          {brand.name} does not hold or protect payments. Never pay outside an agreed contract, and
          never share passwords or one-time codes.
        </p>
        <h2>Reporting</h2>
        <p>
          Use the report option on any job, profile, message or review. Our moderation team aims to
          respond within 24 to 48 hours.
        </p>
        <h2>Security issues</h2>
        <p>
          If you believe you have found a security vulnerability, email{' '}
          {brand.company.securityEmail}. Please do not test against other users’ data.
        </p>
      </div>
    </EditorialPage>
  );
}

export function HelpPage() {
  return (
    <EditorialPage
      eyebrow="Help centre"
      title="Help and frequently asked questions"
      aside={
        <p className="text-sm text-ink-3">
          Can’t find an answer?{' '}
          <Link to="/contact" className="text-pine underline">
            Contact us
          </Link>
          .
        </p>
      }
    >
      <div className="divide-y divide-line border-y border-line">
        {FAQ_ITEMS.map((item) => (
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
            <p className="mt-2 max-w-[var(--container-prose)] text-sm leading-relaxed text-ink-2">
              {item.a}
            </p>
          </details>
        ))}
      </div>
    </EditorialPage>
  );
}

export function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', topic: 'GENERAL', message: '' });
  const send = useMutation({ mutationFn: () => post('/contact', form) });
  return (
    <EditorialPage
      eyebrow="Contact"
      title="Get in touch"
      intro="We read every message. For problems with a specific job, message or profile, the report option on that page reaches moderators faster."
    >
      {send.isSuccess ? (
        <Alert tone="success" title="Message sent">
          We will reply to {form.email} as soon as we can.
        </Alert>
      ) : (
        <form
          className="max-w-xl space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          {send.error ? (
            <Alert tone="danger">
              {send.error instanceof ApiError
                ? send.error.message
                : 'The message could not be sent.'}
            </Alert>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name" required>
              {(p) => (
                <Input
                  {...p}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  maxLength={80}
                  autoComplete="name"
                />
              )}
            </Field>
            <Field label="Email" required>
              {(p) => (
                <Input
                  {...p}
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  autoComplete="email"
                />
              )}
            </Field>
          </div>
          <Field label="Topic">
            {(p) => (
              <Select
                {...p}
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
              >
                <option value="GENERAL">General question</option>
                <option value="SUPPORT">Account or technical support</option>
                <option value="SAFETY">Safety concern</option>
                <option value="PRIVACY">Privacy or data request</option>
                <option value="PARTNERSHIP">Partnerships</option>
              </Select>
            )}
          </Field>
          <Field label="Message" hint="At least 20 characters." required>
            {(p) => (
              <Textarea
                {...p}
                rows={6}
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                maxLength={3000}
              />
            )}
          </Field>
          <Button type="submit" loading={send.isPending}>
            Send message
          </Button>
        </form>
      )}
    </EditorialPage>
  );
}

export function CategoriesPage() {
  const { data } = useCategories();
  return (
    <EditorialPage
      eyebrow="Services"
      title="Service categories and skills"
      intro="Every job and profile on the platform belongs to one of these categories."
    >
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        {data?.map((c) => (
          <section
            key={c.id}
            aria-labelledby={`cat-${c.slug}`}
            className="border-t border-line pt-4"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={`cat-${c.slug}`} className="font-semibold text-ink">
                <Link to={`/jobs?category=${c.slug}`} className="hover:underline">
                  {c.name}
                </Link>
              </h2>
              <span className="tabular text-xs text-ink-3">
                {c.openJobs} open job{c.openJobs === 1 ? '' : 's'}
              </span>
            </div>
            <p className="mt-1 text-sm text-ink-2">{c.description}</p>
            <p className="mt-2 font-mono text-2xs leading-relaxed text-ink-3">
              {c.skills.map((s) => s.name).join(' · ')}
            </p>
          </section>
        ))}
      </div>
    </EditorialPage>
  );
}
