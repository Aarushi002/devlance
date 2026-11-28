import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, MessageSquare } from 'lucide-react';
import { availableActions, contractMachine, type CurrencyCode } from '@devlance/shared';
import { ApiError, apiUrl, get, post } from '../../lib/api';
import { formatDate, formatDateTime, formatMoney, LABELS } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { Button } from '../../components/ui/button';
import { DefinitionList, PageHeader, Section, Status } from '../../components/ui/data';
import { Alert, ErrorState, Loading } from '../../components/ui/feedback';
import { Field, Select, Textarea } from '../../components/ui/field';
import { ConfirmDialog, Dialog } from '../../components/ui/overlay';
import { toast } from '../../components/ui/toast';
import { cleanIds, Uploader, uploadsBusy, type UploadedFile } from '../../features/uploader';
import { contractTone, type ContractSummary } from '../../features/work-types';

export const meta = () => privateMeta('Contract');

interface ContractDetail extends ContractSummary {
  scope: string;
  cancelReason: string | null;
  milestones: {
    id: string;
    title: string;
    description: string;
    amountMinor: string;
    dueDate: string | null;
    status: keyof typeof LABELS.milestoneStatus;
    approvedAt: string | null;
  }[];
  deliverables: {
    id: string;
    milestoneId: string | null;
    note: string;
    status: string;
    reviewNote: string | null;
    createdAt: string;
    files: { id: string; name: string; url: string }[];
  }[];
  timeline: {
    id: string;
    type: string;
    createdAt: string;
    actorId: string | null;
    data: Record<string, string | null>;
  }[];
  review: {
    canReview: boolean;
    deadline: string | null;
    own: { rating: number; body: string; published: boolean } | null;
    counterparty: { rating: number; body: string } | null;
  };
}

const EVENT_LABELS: Record<string, string> = {
  'contract.offered': 'Contract offered',
  'contract.accepted': 'Offer accepted — work started',
  'contract.declined': 'Offer declined',
  'contract.offer_withdrawn': 'Offer withdrawn',
  'deliverable.submitted': 'Work submitted for review',
  'deliverable.approved': 'Work approved',
  'deliverable.revision_requested': 'Revision requested',
  'milestone.added': 'Milestone added',
  'contract.completed': 'Contract completed',
  'contract.cancelled': 'Contract cancelled',
  'review.submitted': 'Review submitted',
};

function SubmitWork({ contract, onDone }: { contract: ContractDetail; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [milestoneId, setMilestoneId] = useState(
    contract.milestones.find((m) => m.status === 'PENDING' || m.status === 'REVISION_REQUESTED')
      ?.id ?? '',
  );
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const submit = useMutation({
    mutationFn: () =>
      post(`/contracts/${contract.id}/deliverables`, {
        milestoneId: milestoneId || null,
        note,
        fileIds: cleanIds(files),
      }),
    onSuccess: () => {
      setOpen(false);
      setNote('');
      setFiles([]);
      onDone();
      toast.success('Work submitted for review');
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Submit work for review"
      size="lg"
      trigger={<Button>Submit work</Button>}
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            loading={submit.isPending}
            disabled={note.trim().length < 10 || uploadsBusy(files)}
            onClick={() => submit.mutate()}
          >
            Submit
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {submit.error ? (
          <Alert tone="danger">
            {submit.error instanceof ApiError ? submit.error.message : 'Could not submit.'}
          </Alert>
        ) : null}
        {contract.milestones.length ? (
          <Field label="Milestone">
            {(p) => (
              <Select {...p} value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
                <option value="">Not tied to a milestone</option>
                {contract.milestones
                  .filter((m) => m.status === 'PENDING' || m.status === 'REVISION_REQUESTED')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
        ) : null}
        <Field
          label="What are you delivering?"
          hint="Links to staging, instructions to review, anything the client should know."
          required
        >
          {(p) => (
            <Textarea
              {...p}
              rows={5}
              maxLength={5000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </Field>
        <Uploader
          purpose="DELIVERABLE"
          files={files}
          onChange={setFiles}
          max={10}
          label="Attach deliverables"
        />
      </div>
    </Dialog>
  );
}

function ReviewForm({ contractId, onDone }: { contractId: string; onDone: () => void }) {
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState('');
  const submit = useMutation({
    mutationFn: () => post(`/contracts/${contractId}/reviews`, { rating, body }),
    onSuccess: () => {
      onDone();
      toast.success('Review submitted');
    },
  });
  return (
    <div className="space-y-4 px-5 py-4">
      <p className="text-sm text-ink-2">
        Reviews are hidden until both of you have submitted, or until the review window closes. They
        cannot be edited afterwards.
      </p>
      {submit.error ? (
        <Alert tone="danger">
          {submit.error instanceof ApiError ? submit.error.message : 'Could not submit.'}
        </Alert>
      ) : null}
      <fieldset>
        <legend className="text-sm font-medium">Rating</legend>
        <div className="mt-2 flex gap-1" role="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} out of 5`}
              onClick={() => setRating(n)}
              className={`size-9 rounded-sm border text-lg ${n <= rating ? 'border-ochre/40 bg-ochre-soft text-ochre' : 'border-line text-line-strong'}`}
            >
              ★
            </button>
          ))}
        </div>
      </fieldset>
      <Field
        label="Your review"
        hint="At least 20 characters. Describe the work and the collaboration."
        required
      >
        {(p) => (
          <Textarea
            {...p}
            rows={4}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        )}
      </Field>
      <Button
        loading={submit.isPending}
        disabled={body.trim().length < 20}
        onClick={() => submit.mutate()}
      >
        Submit review
      </Button>
    </div>
  );
}

export default function ContractPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    data: c,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['contract', id],
    queryFn: () => get<ContractDetail>(`/contracts/${id}`),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['contract', id] });
    void queryClient.invalidateQueries({ queryKey: ['contracts'] });
  };
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      post(`/contracts/${id}/${path}`, body),
    onSuccess: () => {
      refresh();
      toast.success('Contract updated');
    },
    onError: (e) =>
      toast.error('Could not update the contract', e instanceof ApiError ? e.message : undefined),
  });
  const message = useMutation({
    mutationFn: () =>
      post<{ id: string }>('/conversations', {
        userId: c?.viewerRole === 'client' ? c.freelancer.id : c?.client.id,
        jobId: c?.jobId ?? null,
      }),
    onSuccess: (conv) => navigate(`/app/messages/${conv.id}`),
  });

  if (isLoading) return <Loading />;
  if (error || !c) return <ErrorState error={error} />;
  const role = c.viewerRole;
  const actions = availableActions(contractMachine, c.status, role).concat(
    availableActions(contractMachine, c.status, 'participant'),
  );
  const pending = c.deliverables.find((d) => d.status === 'SUBMITTED');
  const money = (v: string) => formatMoney(v, c.currency as CurrencyCode);
  const other = role === 'client' ? c.freelancer.name : c.client.name;

  return (
    <>
      <PageHeader
        title={c.title}
        breadcrumbs={[{ label: 'Contracts', to: '/app/contracts' }, { label: c.title }]}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <Status tone={contractTone(c.status)}>{LABELS.contractStatus[c.status]}</Status>
            <span>With {other}</span>
          </span>
        }
        actions={
          <>
            {actions.includes('accept') ? (
              <Button loading={act.isPending} onClick={() => act.mutate({ path: 'accept' })}>
                Accept contract
              </Button>
            ) : null}
            {actions.includes('decline') ? (
              <ConfirmDialog
                trigger={<Button variant="secondary">Decline</Button>}
                title="Decline this offer?"
                description="The client will be notified and the job reopens."
                confirmLabel="Decline offer"
                tone="danger"
                requireReason
                onConfirm={(reason) => act.mutateAsync({ path: 'decline', body: { reason } })}
              />
            ) : null}
            {actions.includes('withdrawOffer') ? (
              <ConfirmDialog
                trigger={<Button variant="secondary">Withdraw offer</Button>}
                title="Withdraw the offer?"
                description="The job reopens for other proposals."
                confirmLabel="Withdraw offer"
                tone="danger"
                requireReason
                onConfirm={(reason) =>
                  act.mutateAsync({ path: 'withdraw-offer', body: { reason } })
                }
              />
            ) : null}
            {actions.includes('submitWork') ? <SubmitWork contract={c} onDone={refresh} /> : null}
            {actions.includes('complete') ? (
              <ConfirmDialog
                trigger={<Button>Mark as complete</Button>}
                title="Complete this contract?"
                description="Any work under review will be approved. Both of you can then leave a review. This cannot be undone."
                confirmLabel="Complete contract"
                onConfirm={() => act.mutateAsync({ path: 'complete' })}
              />
            ) : null}
            <Button
              variant="secondary"
              icon={<MessageSquare className="size-4" />}
              loading={message.isPending}
              onClick={() => message.mutate()}
            >
              Message
            </Button>
            {actions.includes('cancel') ? (
              <ConfirmDialog
                trigger={<Button variant="ghost">Cancel contract</Button>}
                title="Cancel this contract?"
                description={`${other} will be notified. This cannot be undone.`}
                confirmLabel="Cancel contract"
                tone="danger"
                requireReason
                onConfirm={(reason) => act.mutateAsync({ path: 'cancel', body: { reason } })}
              />
            ) : null}
          </>
        }
      />
      {c.status === 'PENDING_ACCEPTANCE' && role === 'client' ? (
        <Alert tone="info" className="mb-6">
          Waiting for {other} to accept the offer.
        </Alert>
      ) : null}
      {c.status === 'CANCELLED' && c.cancelReason ? (
        <Alert tone="warning" className="mb-6" title="Cancelled">
          {c.cancelReason}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {pending && role === 'client' ? (
            <Section title="Work awaiting your review">
              <div className="space-y-3 px-5 py-4">
                <p className="user-text text-sm text-ink-2">{pending.note}</p>
                {pending.files.map((f) => (
                  <a
                    key={f.id}
                    href={apiUrl(f.url)}
                    className="flex items-center gap-2 text-sm text-pine hover:underline"
                  >
                    <FileText className="size-4" />
                    {f.name}
                  </a>
                ))}
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    loading={act.isPending}
                    onClick={() =>
                      act.mutate({ path: `deliverables/${pending.id}/approve`, body: { note: '' } })
                    }
                  >
                    Approve
                  </Button>
                  <ConfirmDialog
                    trigger={<Button variant="secondary">Request revision</Button>}
                    title="Request a revision"
                    description="Explain what needs to change."
                    confirmLabel="Send request"
                    requireReason
                    reasonLabel="What should change?"
                    onConfirm={(note) =>
                      act.mutateAsync({
                        path: `deliverables/${pending.id}/request-revision`,
                        body: { note },
                      })
                    }
                  />
                </div>
              </div>
            </Section>
          ) : null}
          <Section title="Scope of work">
            <p className="user-text px-5 py-4 text-sm leading-relaxed text-ink-2">{c.scope}</p>
          </Section>
          {c.milestones.length ? (
            <Section title="Milestones">
              <ol className="divide-y divide-line">
                {c.milestones.map((m, i) => (
                  <li
                    key={m.id}
                    className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {i + 1}. {m.title}
                      </p>
                      <p className="text-xs text-ink-3">
                        {m.dueDate ? `Due ${formatDate(m.dueDate)}` : 'No due date'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="tabular text-sm font-medium">{money(m.amountMinor)}</span>
                      <Status
                        tone={
                          m.status === 'APPROVED'
                            ? 'success'
                            : m.status === 'SUBMITTED'
                              ? 'info'
                              : m.status === 'REVISION_REQUESTED'
                                ? 'warning'
                                : 'neutral'
                        }
                      >
                        {LABELS.milestoneStatus[m.status]}
                      </Status>
                    </div>
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}
          <Section title="Deliveries">
            {c.deliverables.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-3">No work submitted yet.</p>
            ) : null}
            <ul className="divide-y divide-line">
              {c.deliverables.map((d) => (
                <li key={d.id} className="px-5 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs text-ink-3">{formatDateTime(d.createdAt)}</p>
                    <Status
                      tone={
                        d.status === 'APPROVED'
                          ? 'success'
                          : d.status === 'SUBMITTED'
                            ? 'info'
                            : 'warning'
                      }
                    >
                      {d.status === 'REVISION_REQUESTED'
                        ? 'Revision requested'
                        : d.status === 'APPROVED'
                          ? 'Approved'
                          : 'Awaiting review'}
                    </Status>
                  </div>
                  <p className="user-text mt-2 text-sm text-ink-2">{d.note}</p>
                  {d.files.map((f) => (
                    <a
                      key={f.id}
                      href={apiUrl(f.url)}
                      className="mt-1 flex items-center gap-2 text-sm text-pine hover:underline"
                    >
                      <FileText className="size-4" />
                      {f.name}
                    </a>
                  ))}
                  {d.reviewNote ? (
                    <p className="mt-2 border-l-2 border-line pl-3 text-sm text-ink-3">
                      Client: {d.reviewNote}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
          {c.status === 'COMPLETED' ? (
            <Section title="Reviews">
              {c.review.canReview ? <ReviewForm contractId={c.id} onDone={refresh} /> : null}
              {c.review.own ? (
                <p className="px-5 py-4 text-sm text-ink-2">
                  Your review ({c.review.own.rating}/5): {c.review.own.body}{' '}
                  {c.review.own.published ? (
                    ''
                  ) : (
                    <span className="text-ink-3">
                      — hidden until {other} reviews or the window closes.
                    </span>
                  )}
                </p>
              ) : null}
              {c.review.counterparty ? (
                <p className="border-t border-line px-5 py-4 text-sm text-ink-2">
                  {other}’s review ({c.review.counterparty.rating}/5): {c.review.counterparty.body}
                </p>
              ) : null}
              {!c.review.canReview && !c.review.own ? (
                <p className="px-5 py-4 text-sm text-ink-3">The review period has ended.</p>
              ) : null}
            </Section>
          ) : null}
        </div>
        <aside className="space-y-6">
          <Section title="Terms">
            <DefinitionList
              items={[
                {
                  term: c.projectType === 'FIXED' ? 'Amount' : 'Rate',
                  value: (
                    <span className="tabular font-semibold">
                      {c.amountMinor
                        ? money(c.amountMinor)
                        : c.hourlyRateMinor
                          ? `${money(c.hourlyRateMinor)} / hour`
                          : '—'}
                    </span>
                  ),
                },
                ...(c.estimatedHours
                  ? [{ term: 'Estimate', value: `${c.estimatedHours} hours` }]
                  : []),
                { term: 'Start', value: formatDate(c.startDate) },
                { term: 'Expected end', value: formatDate(c.expectedEndDate) },
                {
                  term: 'Client',
                  value: c.client.companyName
                    ? `${c.client.name}, ${c.client.companyName}`
                    : c.client.name,
                },
                {
                  term: 'Developer',
                  value: (
                    <Link to={`/freelancers/${c.freelancer.id}`} className="hover:underline">
                      {c.freelancer.name}
                    </Link>
                  ),
                },
              ]}
            />
            <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
              Payment is handled directly between the parties.{' '}
              <Link to="/legal/payments-disclaimer" className="underline">
                Disclaimer
              </Link>
            </p>
          </Section>
          <Section title="Activity">
            <ol className="space-y-3 px-5 py-4">
              {c.timeline.map((e) => (
                <li key={e.id} className="border-l-2 border-line pl-3">
                  <p className="text-sm text-ink">{EVENT_LABELS[e.type] ?? e.type}</p>
                  <p className="text-2xs text-ink-3">{formatDateTime(e.createdAt)}</p>
                </li>
              ))}
            </ol>
          </Section>
        </aside>
      </div>
    </>
  );
}
