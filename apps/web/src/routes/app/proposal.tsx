import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileText, MessageSquare } from 'lucide-react';
import { parseMajorToMinor, minorToMajorString, type CurrencyCode } from '@devlance/shared';
import { ApiError, apiUrl, get, post } from '../../lib/api';
import { budgetLabel, countryName, formatDateTime, formatMoney, LABELS } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { Button, ButtonLink } from '../../components/ui/button';
import {
  Avatar,
  DefinitionList,
  PageHeader,
  Section,
  SkillTag,
  Status,
} from '../../components/ui/data';
import { Alert, ErrorState, Loading } from '../../components/ui/feedback';
import { Field, Input, Textarea } from '../../components/ui/field';
import { ConfirmDialog, Dialog } from '../../components/ui/overlay';
import { toast } from '../../components/ui/toast';
import { ReportButton } from '../../features/report-button';
import { proposalTone, type Proposal } from '../../features/work-types';

export const meta = () => privateMeta('Proposal');

function AwardDialog({ proposal }: { proposal: Proposal }) {
  const navigate = useNavigate();
  const fixed = proposal.job.projectType === 'FIXED';
  const total = proposal.amountMinor ? minorToMajorString(BigInt(proposal.amountMinor), 'INR') : '';
  const today = new Date().toISOString().slice(0, 10);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [milestones, setMilestones] = useState(
    proposal.milestones.length
      ? proposal.milestones.map((m) => ({
          title: m.title,
          amount: minorToMajorString(BigInt(m.amountMinor), 'INR'),
        }))
      : [],
  );
  const award = useMutation({
    mutationFn: () =>
      post<{ id: string }>(`/proposals/${proposal.id}/award`, {
        scope,
        startDate,
        expectedEndDate: endDate || null,
        milestones: fixed
          ? milestones.map((m) => ({
              title: m.title,
              description: '',
              amountMinor: String(parseMajorToMinor(m.amount, 'INR') ?? 0n),
              dueDate: null,
            }))
          : [],
      }),
    onSuccess: (c) => {
      toast.success('Contract offer sent', `${proposal.freelancer.name} has been notified.`);
      navigate(`/app/contracts/${c.id}`);
    },
  });
  const milestoneSum = milestones.reduce(
    (a, m) => a + (parseMajorToMinor(m.amount, 'INR') ?? 0n),
    0n,
  );
  const mismatch =
    fixed &&
    milestones.length > 0 &&
    proposal.amountMinor !== null &&
    milestoneSum !== BigInt(proposal.amountMinor);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      size="lg"
      title={`Hire ${proposal.freelancer.name}`}
      description="This sends a contract offer. The agreed amount is taken from the proposal and cannot be changed here."
      trigger={<Button>Hire · send contract offer</Button>}
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            loading={award.isPending}
            disabled={scope.trim().length < 20 || mismatch}
            onClick={() => award.mutate()}
          >
            Send offer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {award.error ? (
          <Alert tone="danger">
            {award.error instanceof ApiError ? award.error.message : 'The offer could not be sent.'}
          </Alert>
        ) : null}
        <p className="tabular text-sm">
          Agreed {fixed ? 'price' : 'rate'}:{' '}
          <strong>
            {proposal.amountMinor
              ? formatMoney(proposal.amountMinor, proposal.currency as CurrencyCode)
              : proposal.hourlyRateMinor
                ? `${formatMoney(proposal.hourlyRateMinor, proposal.currency as CurrencyCode)} / hour`
                : '—'}
          </strong>
        </p>
        <Field
          label="Scope of work"
          hint="What will be delivered. At least 20 characters."
          required
        >
          {(p) => (
            <Textarea
              {...p}
              rows={5}
              maxLength={10000}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" required>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={startDate}
                min={today}
                onChange={(e) => setStartDate(e.target.value)}
              />
            )}
          </Field>
          <Field label="Expected completion" optional>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            )}
          </Field>
        </div>
        {fixed ? (
          <fieldset>
            <legend className="text-sm font-medium">Milestones</legend>
            <p className="text-xs text-ink-3">
              Optional. If you add milestones they must add up to ₹{total}.
            </p>
            <div className="mt-2 space-y-2">
              {milestones.map((m, i) => (
                <div key={i} className="grid grid-cols-[1fr_8rem_auto] gap-2">
                  <Input
                    aria-label={`Milestone ${i + 1} title`}
                    value={m.title}
                    maxLength={120}
                    onChange={(e) =>
                      setMilestones(
                        milestones.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)),
                      )
                    }
                  />
                  <Input
                    aria-label={`Milestone ${i + 1} amount`}
                    className="tabular"
                    inputMode="decimal"
                    value={m.amount}
                    onChange={(e) =>
                      setMilestones(
                        milestones.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)),
                      )
                    }
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setMilestones(milestones.filter((_, j) => j !== i))}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
            <Button
              variant="link"
              size="sm"
              className="mt-2"
              onClick={() => setMilestones([...milestones, { title: '', amount: '' }])}
            >
              Add milestone
            </Button>
            {mismatch ? (
              <p className="mt-1 text-xs text-danger">
                Milestones add up to ₹{minorToMajorString(milestoneSum, 'INR')}, not ₹{total}.
              </p>
            ) : null}
          </fieldset>
        ) : null}
        <Alert tone="info">
          Payment is arranged directly between you and the developer. Agree the payment schedule in
          the scope above.
        </Alert>
      </div>
    </Dialog>
  );
}

export default function ProposalPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const {
    data: p,
    isLoading,
    error,
  } = useQuery({ queryKey: ['proposal', id], queryFn: () => get<Proposal>(`/proposals/${id}`) });
  const change = useMutation({
    mutationFn: (action: 'withdraw' | 'shortlist' | 'reject') =>
      post(`/proposals/${id}/status/${action}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['proposal', id] });
      void queryClient.invalidateQueries({ queryKey: ['job-proposals'] });
      toast.success('Proposal updated');
    },
    onError: (e) => toast.error('Could not update', e instanceof ApiError ? e.message : undefined),
  });
  const message = useMutation({
    mutationFn: () =>
      post<{ id: string }>('/conversations', {
        userId: p?.viewerRole === 'client' ? p.freelancer.id : '',
        jobId: p?.job.id ?? null,
      }),
    onSuccess: (c) => navigate(`/app/messages/${c.id}`),
    onError: (e) =>
      toast.error('Could not open the conversation', e instanceof ApiError ? e.message : undefined),
  });

  if (isLoading) return <Loading />;
  if (error || !p) return <ErrorState error={error} />;
  const isClient = p.viewerRole === 'client';
  const open = ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'].includes(p.status);
  const price = p.amountMinor
    ? formatMoney(p.amountMinor, p.currency as CurrencyCode)
    : p.hourlyRateMinor
      ? `${formatMoney(p.hourlyRateMinor, p.currency as CurrencyCode)} / hour`
      : '—';

  return (
    <>
      <PageHeader
        title={isClient ? `Proposal from ${p.freelancer.name}` : `Your proposal`}
        breadcrumbs={
          isClient
            ? [
                { label: 'My jobs', to: '/app/client/jobs' },
                { label: p.job.title, to: `/app/client/jobs/${p.job.id}` },
                { label: p.freelancer.name },
              ]
            : [{ label: 'Proposals', to: '/app/proposals' }, { label: p.job.title }]
        }
        description={
          <span className="flex items-center gap-3">
            <Status tone={proposalTone(p.status)}>{LABELS.proposalStatus[p.status]}</Status> Sent{' '}
            {formatDateTime(p.createdAt)}
          </span>
        }
        actions={
          isClient ? (
            <>
              {open && !p.contract ? <AwardDialog proposal={p} /> : null}
              {p.status !== 'SHORTLISTED' && open ? (
                <Button
                  variant="secondary"
                  loading={change.isPending && change.variables === 'shortlist'}
                  onClick={() => change.mutate('shortlist')}
                >
                  Shortlist
                </Button>
              ) : null}
              <Button
                variant="secondary"
                icon={<MessageSquare className="size-4" />}
                loading={message.isPending}
                onClick={() => message.mutate()}
              >
                Message
              </Button>
              {open && !p.contract ? (
                <ConfirmDialog
                  trigger={<Button variant="ghost">Decline</Button>}
                  title="Decline this proposal?"
                  description="The developer will be told you are not moving forward. This cannot be undone."
                  confirmLabel="Decline proposal"
                  tone="danger"
                  pending={change.isPending}
                  onConfirm={() => change.mutateAsync('reject')}
                />
              ) : null}
            </>
          ) : (
            <>
              {p.status === 'SUBMITTED' ? (
                <ButtonLink to={`/app/jobs/${p.job.id}/apply?edit=${p.id}`} variant="secondary">
                  Edit
                </ButtonLink>
              ) : null}
              {open && !p.contract ? (
                <ConfirmDialog
                  trigger={<Button variant="ghost">Withdraw</Button>}
                  title="Withdraw your proposal?"
                  description="You cannot submit another proposal to this job afterwards."
                  confirmLabel="Withdraw"
                  tone="danger"
                  pending={change.isPending}
                  onConfirm={() => change.mutateAsync('withdraw')}
                />
              ) : null}
            </>
          )
        }
      />
      {p.contract ? (
        <Alert
          tone="info"
          className="mb-6"
          action={
            <Link to={`/app/contracts/${p.contract.id}`} className="text-sm font-medium underline">
              Open contract
            </Link>
          }
        >
          A contract exists for this proposal (
          {LABELS.contractStatus[p.contract.status].toLowerCase()}).
        </Alert>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Section title="Cover letter">
            <p className="user-text px-5 py-4 text-sm leading-relaxed text-ink-2">
              {p.coverLetter}
            </p>
          </Section>
          {p.approach ? (
            <Section title="Approach">
              <p className="user-text px-5 py-4 text-sm leading-relaxed text-ink-2">{p.approach}</p>
            </Section>
          ) : null}
          {p.milestones.length ? (
            <Section title="Suggested milestones">
              <ol className="divide-y divide-line">
                {p.milestones.map((m, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-4 px-5 py-2.5 text-sm"
                  >
                    <span>
                      {i + 1}. {m.title} <span className="text-ink-3">· {m.dueInDays} days</span>
                    </span>
                    <span className="tabular font-medium">
                      {formatMoney(m.amountMinor, p.currency as CurrencyCode)}
                    </span>
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}
          {p.portfolio?.length ? (
            <Section title="Relevant portfolio work">
              <ul className="divide-y divide-line">
                {p.portfolio.map((w) => (
                  <li key={w.id} className="px-5 py-3 text-sm">
                    <p className="font-medium">{w.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {w.techStack.map((t) => (
                        <SkillTag key={t}>{t}</SkillTag>
                      ))}
                      {w.liveUrl ? (
                        <a
                          href={w.liveUrl}
                          target="_blank"
                          rel="nofollow ugc noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-pine hover:underline"
                        >
                          Live <ExternalLink className="size-3" />
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {p.attachments.length ? (
            <Section title="Attachments">
              <ul className="divide-y divide-line">
                {p.attachments.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 px-5 py-2.5 text-sm">
                    <FileText className="size-4 text-ink-3" aria-hidden="true" />
                    <a href={apiUrl(a.url)} className="text-pine hover:underline">
                      {a.name}
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
        <aside className="space-y-6">
          <Section title="Terms">
            <DefinitionList
              items={[
                {
                  term: p.job.projectType === 'FIXED' ? 'Price' : 'Rate',
                  value: <span className="tabular font-semibold">{price}</span>,
                },
                ...(p.estimatedHours
                  ? [{ term: 'Estimate', value: `${p.estimatedHours} hours` }]
                  : []),
                { term: 'Delivery', value: `${p.deliveryDays} days` },
                { term: 'Client budget', value: budgetLabel(p.job) },
              ]}
            />
          </Section>
          <Section title="Developer">
            <div className="flex items-center gap-3 px-5 py-4">
              <Avatar name={p.freelancer.name} src={p.freelancer.avatarUrl} size={40} />
              <div className="min-w-0">
                <Link
                  to={`/freelancers/${p.freelancer.id}`}
                  className="font-medium hover:underline"
                >
                  {p.freelancer.name}
                </Link>
                <p className="truncate text-xs text-ink-3">{p.freelancer.headline}</p>
                {p.freelancer.country ? (
                  <p className="text-xs text-ink-3">{countryName(p.freelancer.country)}</p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 px-5 pb-4">
              {p.freelancer.skills.map((s) => (
                <SkillTag key={s}>{s}</SkillTag>
              ))}
            </div>
          </Section>
          {isClient ? (
            <ReportButton targetType="PROPOSAL" targetId={p.id} label="Report this proposal" />
          ) : null}
        </aside>
      </div>
    </>
  );
}
