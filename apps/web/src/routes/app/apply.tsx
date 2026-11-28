import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { minorToMajorString, parseMajorToMinor } from '@devlance/shared';
import { ApiError, get, post, put } from '../../lib/api';
import { budgetLabel, LABELS } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { useAccount } from '../../lib/session';
import { Button } from '../../components/ui/button';
import { PageHeader, Section } from '../../components/ui/data';
import { Alert, ErrorState, Loading } from '../../components/ui/feedback';
import { CharCount, Checkbox, Field, Input, Textarea } from '../../components/ui/field';
import { toast } from '../../components/ui/toast';
import type { JobSummary } from '../../features/marketplace';
import { cleanIds, Uploader, uploadsBusy, type UploadedFile } from '../../features/uploader';
import type { Proposal } from '../../features/work-types';

export const meta = () => privateMeta('Submit a proposal');

export default function Apply() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const editId = params.get('edit');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: account } = useAccount();
  const job = useQuery({
    queryKey: ['job', id],
    queryFn: () => get<JobSummary & { description: string }>(`/jobs/${id}`),
  });
  const existing = useQuery({
    queryKey: ['proposal', editId],
    queryFn: () => get<Proposal>(`/proposals/${editId}`),
    enabled: !!editId,
  });
  const portfolio = useQuery({
    queryKey: ['my-portfolio'],
    queryFn: () => get<{ id: string; title: string }[]>('/me/portfolio'),
  });
  const [coverLetter, setCoverLetter] = useState('');
  const [approach, setApproach] = useState('');
  const [amount, setAmount] = useState('');
  const [hours, setHours] = useState('');
  const [days, setDays] = useState('14');
  const [selected, setSelected] = useState<string[]>([]);
  const [files, setFiles] = useState<UploadedFile[]>([]);

  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    setCoverLetter(p.coverLetter);
    setApproach(p.approach);
    setAmount(
      minorToMajorString(BigInt(p.amountMinor ?? p.hourlyRateMinor ?? '0'), 'INR').replace(
        /\.00$/,
        '',
      ),
    );
    setHours(p.estimatedHours ? String(p.estimatedHours) : '');
    setDays(String(p.deliveryDays));
    setSelected(p.portfolioProjectIds);
    setFiles(p.attachments.map((a) => ({ id: a.id, name: a.name, status: 'clean' })));
  }, [existing.data]);

  const fixed = job.data?.projectType !== 'HOURLY';
  const minor = parseMajorToMinor(amount, 'INR');
  const submit = useMutation({
    mutationFn: () => {
      const body = {
        coverLetter,
        approach,
        amountMinor: fixed ? String(minor) : null,
        hourlyRateMinor: fixed ? null : String(minor),
        estimatedHours: !fixed && hours ? Number(hours) : null,
        deliveryDays: Number(days),
        portfolioProjectIds: selected,
        attachmentFileIds: cleanIds(files),
        milestones: [],
      };
      return editId
        ? put<{ id: string }>(`/proposals/${editId}`, body)
        : post<{ id: string }>(`/jobs/${id}/proposals`, body);
    },
    onSuccess: async (p) => {
      await queryClient.invalidateQueries({ queryKey: ['job', id] });
      await queryClient.invalidateQueries({ queryKey: ['my-proposals'] });
      toast.success(
        editId ? 'Proposal updated' : 'Proposal sent',
        'You will be notified when the client responds.',
      );
      navigate(`/app/proposals/${p.id}`);
    },
  });

  if (job.isLoading) return <Loading />;
  if (job.error || !job.data) return <ErrorState error={job.error} />;
  const notReady = account?.freelancerChecklist?.some((i) => !i.met);
  const valid =
    coverLetter.trim().length >= 100 && minor !== null && minor > 0n && Number(days) >= 1;
  const serverError = submit.error instanceof ApiError ? submit.error : null;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={editId ? 'Edit your proposal' : 'Submit a proposal'}
        breadcrumbs={[
          { label: 'Jobs', to: '/jobs' },
          { label: job.data.title, to: `/jobs/${id}` },
          { label: 'Proposal' },
        ]}
      />
      <Section title="Job" className="mb-6">
        <div className="px-5 py-4 text-sm">
          <Link to={`/jobs/${id}`} className="font-medium hover:underline">
            {job.data.title}
          </Link>
          <p className="tabular mt-1 text-ink-3">
            {budgetLabel(job.data)} · {LABELS.projectType[job.data.projectType]} ·{' '}
            {LABELS.duration[job.data.estimatedDuration]}
          </p>
        </div>
      </Section>
      {notReady ? (
        <Alert tone="warning" className="mb-6" title="Your profile is not complete">
          You need a complete profile to send proposals.{' '}
          <Link to="/app/profile" className="underline">
            Finish your profile
          </Link>
          .
        </Alert>
      ) : null}
      {serverError ? (
        <Alert tone="danger" className="mb-6" title={serverError.message}>
          {serverError.details.map((d) => (
            <span key={d.path} className="block">
              {d.message}
            </span>
          ))}
        </Alert>
      ) : null}
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) submit.mutate();
        }}
      >
        <div className="grid gap-5 sm:grid-cols-3">
          <Field
            label={fixed ? 'Your price (₹)' : 'Your rate (₹/hour)'}
            required
            error={amount && (minor === null || minor <= 0n) ? 'Enter a valid amount' : undefined}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                className="tabular"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            )}
          </Field>
          {!fixed ? (
            <Field label="Estimated hours" optional>
              {(p) => (
                <Input
                  {...p}
                  inputMode="numeric"
                  className="tabular"
                  value={hours}
                  onChange={(e) => setHours(e.target.value.replace(/\D/g, ''))}
                />
              )}
            </Field>
          ) : null}
          <Field label="Delivery (days)" required>
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                className="tabular"
                value={days}
                onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 3))}
              />
            )}
          </Field>
        </div>
        <Field
          label="Cover letter"
          hint="Explain why you are a good fit for this specific job. Generic letters are less likely to be read."
          required
        >
          {(p) => (
            <>
              <Textarea
                {...p}
                rows={9}
                maxLength={5000}
                value={coverLetter}
                onChange={(e) => setCoverLetter(e.target.value)}
              />
              <CharCount value={coverLetter} max={5000} min={100} />
            </>
          )}
        </Field>
        <Field
          label="Approach"
          hint="How you would structure the work: phases, technologies, what you need from the client."
          optional
        >
          {(p) => (
            <Textarea
              {...p}
              rows={5}
              maxLength={5000}
              value={approach}
              onChange={(e) => setApproach(e.target.value)}
            />
          )}
        </Field>
        {portfolio.data?.length ? (
          <fieldset>
            <legend className="text-sm font-medium">
              Relevant portfolio projects <span className="font-normal text-ink-3">(up to 5)</span>
            </legend>
            <div className="mt-2 space-y-2">
              {portfolio.data.map((w) => (
                <Checkbox
                  key={w.id}
                  label={w.title}
                  checked={selected.includes(w.id)}
                  disabled={!selected.includes(w.id) && selected.length >= 5}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked ? [...selected, w.id] : selected.filter((x) => x !== w.id),
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
        ) : null}
        <Uploader purpose="PROPOSAL_ATTACHMENT" files={files} onChange={setFiles} />
        <div className="flex gap-3 border-t border-line pt-6">
          <Button
            type="submit"
            loading={submit.isPending}
            disabled={!valid || uploadsBusy(files) || notReady}
          >
            {editId ? 'Save proposal' : 'Send proposal'}
          </Button>
          <Button variant="ghost" onClick={() => navigate(-1)}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
