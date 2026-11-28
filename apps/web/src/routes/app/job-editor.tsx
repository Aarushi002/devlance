import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  estimatedDurationValues,
  experienceLevelValues,
  minorToMajorString,
  parseMajorToMinor,
} from '@devlance/shared';
import { ApiError, get, post, put } from '../../lib/api';
import { LABELS } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/ui/data';
import { Alert, Loading } from '../../components/ui/feedback';
import { CharCount, Field, Input, RadioCards, Select, Textarea } from '../../components/ui/field';
import { toast } from '../../components/ui/toast';
import { useCategories } from '../../features/marketplace';
import { SkillPicker, type SkillOption } from '../../features/skill-picker';
import { cleanIds, Uploader, uploadsBusy, type UploadedFile } from '../../features/uploader';

export const meta = () => privateMeta('Job post');

const money = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || parseMajorToMinor(v, 'INR') !== null,
    'Enter an amount like 25000 or 25,000.50',
  );

/** Form schema in major units (what people type). Converted to minor units before sending. */
const formSchema = z
  .object({
    title: z.string().trim().min(10, 'At least 10 characters').max(120),
    description: z.string().trim().min(50, 'At least 50 characters').max(10000),
    categoryId: z.string().min(1, 'Choose a category'),
    experienceLevel: z.enum(experienceLevelValues),
    projectType: z.enum(['FIXED', 'HOURLY']),
    min: money,
    max: money.refine((v) => v !== '', 'Enter a maximum'),
    estimatedHours: z.string().regex(/^\d{0,4}$/, 'Whole hours only'),
    estimatedDuration: z.enum(estimatedDurationValues),
    proposalDeadline: z.string(),
    visibility: z.enum(['PUBLIC', 'INVITE_ONLY']),
  })
  .refine(
    (v) =>
      v.min === '' ||
      (parseMajorToMinor(v.min, 'INR') ?? 0n) <= (parseMajorToMinor(v.max, 'INR') ?? 0n),
    { path: ['max'], message: 'Maximum must be at least the minimum' },
  );
type FormValues = z.infer<typeof formSchema>;

interface OwnerJob {
  id: string;
  title: string;
  description: string;
  category: { id: string };
  experienceLevel: FormValues['experienceLevel'];
  projectType: 'FIXED' | 'HOURLY';
  budgetMinMinor: string | null;
  budgetMaxMinor: string | null;
  hourlyRateMinMinor: string | null;
  hourlyRateMaxMinor: string | null;
  estimatedHours: number | null;
  estimatedDuration: FormValues['estimatedDuration'];
  proposalDeadline: string | null;
  visibility: 'PUBLIC' | 'INVITE_ONLY';
  status: string;
  skills: SkillOption[];
  attachments: { id: string; name: string }[];
  isOwner: boolean;
}

const major = (v: string | null) =>
  v ? minorToMajorString(BigInt(v), 'INR').replace(/\.00$/, '') : '';

export default function JobEditor() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const categories = useCategories();
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const existing = useQuery({
    queryKey: ['job', id],
    queryFn: () => get<OwnerJob>(`/jobs/${id}`),
    enabled: editing,
  });
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: '',
      description: '',
      categoryId: '',
      experienceLevel: 'INTERMEDIATE',
      projectType: 'FIXED',
      min: '',
      max: '',
      estimatedHours: '',
      estimatedDuration: 'ONE_TO_FOUR_WEEKS',
      proposalDeadline: '',
      visibility: 'PUBLIC',
    },
  });
  const { register, handleSubmit, formState, setValue, reset, control } = form;
  const type = useWatch({ control, name: 'projectType' });
  const description = useWatch({ control, name: 'description' });
  const visibility = useWatch({ control, name: 'visibility' });

  useEffect(() => {
    const j = existing.data;
    if (!j) return;
    reset({
      title: j.title,
      description: j.description,
      categoryId: j.category.id,
      experienceLevel: j.experienceLevel,
      projectType: j.projectType,
      min: major(j.projectType === 'FIXED' ? j.budgetMinMinor : j.hourlyRateMinMinor),
      max: major(j.projectType === 'FIXED' ? j.budgetMaxMinor : j.hourlyRateMaxMinor),
      estimatedHours: j.estimatedHours ? String(j.estimatedHours) : '',
      estimatedDuration: j.estimatedDuration,
      proposalDeadline: j.proposalDeadline ?? '',
      visibility: j.visibility,
    });
    setSkills(j.skills);
    setFiles(j.attachments.map((a) => ({ id: a.id, name: a.name, status: 'clean' })));
  }, [existing.data, reset]);

  const save = useMutation({
    mutationFn: async ({ values, publish }: { values: FormValues; publish: boolean }) => {
      const toMinor = (v: string) => (v ? String(parseMajorToMinor(v, 'INR')) : null);
      const fixed = values.projectType === 'FIXED';
      const body = {
        title: values.title,
        description: values.description,
        categoryId: values.categoryId,
        skillIds: skills.map((s) => s.id),
        experienceLevel: values.experienceLevel,
        projectType: values.projectType,
        currency: 'INR',
        budgetMinMinor: fixed ? toMinor(values.min) : null,
        budgetMaxMinor: fixed ? toMinor(values.max) : null,
        hourlyRateMinMinor: fixed ? null : toMinor(values.min),
        hourlyRateMaxMinor: fixed ? null : toMinor(values.max),
        estimatedHours: !fixed && values.estimatedHours ? Number(values.estimatedHours) : null,
        estimatedDuration: values.estimatedDuration,
        deadline: null,
        proposalDeadline: values.proposalDeadline || null,
        visibility: values.visibility,
        attachmentFileIds: cleanIds(files),
      };
      const saved = editing
        ? await put<{ id: string }>(`/jobs/${id}`, body)
        : await post<{ id: string }>('/jobs', body);
      if (publish) await post(`/jobs/${saved.id}/status/publish`);
      return { id: saved.id, publish };
    },
    onSuccess: async ({ id: jobId, publish }) => {
      await queryClient.invalidateQueries({ queryKey: ['my-jobs'] });
      await queryClient.invalidateQueries({ queryKey: ['job', jobId] });
      toast.success(publish ? 'Job published' : 'Draft saved');
      navigate(`/app/client/jobs/${jobId}`);
    },
  });

  if (editing && existing.isLoading) return <Loading />;
  if (editing && existing.data && !existing.data.isOwner)
    return <Alert tone="danger">You can only edit your own jobs.</Alert>;
  const errors = formState.errors;
  const serverError = save.error instanceof ApiError ? save.error : null;
  const canPublish = !editing || existing.data?.status === 'DRAFT';
  const submit = (publish: boolean) =>
    handleSubmit((values) => {
      if (skills.length === 0) {
        toast.error('Add at least one skill');
        return;
      }
      save.mutate({ values, publish });
    })();

  return (
    <div className="max-w-3xl">
      <PageHeader
        title={editing ? 'Edit job' : 'Post a job'}
        description="Drafts are private. Publish when you are ready for proposals."
        breadcrumbs={[
          { label: 'My jobs', to: '/app/client/jobs' },
          { label: editing ? 'Edit' : 'New job' },
        ]}
      />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit(false);
        }}
        className="space-y-8"
      >
        {serverError ? (
          <Alert tone="danger" title={serverError.message}>
            {serverError.details.length ? (
              <ul className="list-disc pl-4">
                {serverError.details.map((d) => (
                  <li key={d.path}>
                    {d.path}: {d.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}

        <fieldset className="space-y-5">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-3">
            The work
          </legend>
          <Field
            label="Title"
            hint="A specific title gets better proposals, e.g. “Flutter app for field inspections”."
            error={errors.title?.message}
            required
          >
            {(p) => <Input {...p} maxLength={120} {...register('title')} />}
          </Field>
          <Field
            label="Description"
            hint="Goals, current state, what “done” means, technical constraints and access you can provide."
            error={errors.description?.message}
            required
          >
            {(p) => (
              <>
                <Textarea {...p} rows={12} maxLength={10000} {...register('description')} />
                <CharCount value={description} max={10000} min={50} />
              </>
            )}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Category" error={errors.categoryId?.message} required>
              {(p) => (
                <Select {...p} {...register('categoryId')}>
                  <option value="">Choose a category</option>
                  {categories.data?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Experience level" required>
              {(p) => (
                <Select {...p} {...register('experienceLevel')}>
                  {experienceLevelValues.map((v) => (
                    <option key={v} value={v}>
                      {LABELS.experienceLevel[v]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <SkillPicker value={skills} onChange={setSkills} />
        </fieldset>

        <fieldset className="space-y-5 border-t border-line pt-8">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-3">
            Budget and timing
          </legend>
          <RadioCards
            legend="Project type"
            name="projectType"
            value={type}
            onChange={(v) => setValue('projectType', v, { shouldDirty: true })}
            options={[
              {
                value: 'FIXED',
                title: 'Fixed price',
                description: 'One agreed price, paid by milestone.',
              },
              {
                value: 'HOURLY',
                title: 'Hourly',
                description: 'An hourly rate and an estimate of hours.',
              },
            ]}
          />
          <div className="grid gap-5 sm:grid-cols-3">
            <Field
              label={type === 'FIXED' ? 'Minimum budget (₹)' : 'Minimum rate (₹/hour)'}
              error={errors.min?.message}
              optional
            >
              {(p) => <Input {...p} inputMode="decimal" className="tabular" {...register('min')} />}
            </Field>
            <Field
              label={type === 'FIXED' ? 'Maximum budget (₹)' : 'Maximum rate (₹/hour)'}
              error={errors.max?.message}
              required
            >
              {(p) => <Input {...p} inputMode="decimal" className="tabular" {...register('max')} />}
            </Field>
            {type === 'HOURLY' ? (
              <Field label="Estimated hours" error={errors.estimatedHours?.message} optional>
                {(p) => (
                  <Input
                    {...p}
                    inputMode="numeric"
                    className="tabular"
                    {...register('estimatedHours')}
                  />
                )}
              </Field>
            ) : null}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Estimated duration" required>
              {(p) => (
                <Select {...p} {...register('estimatedDuration')}>
                  {estimatedDurationValues.map((v) => (
                    <option key={v} value={v}>
                      {LABELS.duration[v]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field
              label="Proposal deadline"
              hint="After this date the job closes to new proposals."
              optional
            >
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  {...register('proposalDeadline')}
                />
              )}
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-5 border-t border-line pt-8">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-3">
            Visibility and files
          </legend>
          <RadioCards
            legend="Who can see this job"
            name="visibility"
            value={visibility}
            onChange={(v) => setValue('visibility', v, { shouldDirty: true })}
            options={[
              {
                value: 'PUBLIC',
                title: 'Public',
                description: 'Listed in search; any eligible developer can apply.',
              },
              {
                value: 'INVITE_ONLY',
                title: 'Invite only',
                description: 'Only developers you invite can see and apply.',
              },
            ]}
          />
          <Uploader
            purpose="JOB_ATTACHMENT"
            files={files}
            onChange={setFiles}
            label="Attach a brief, wireframes or specs"
          />
        </fieldset>

        <div className="flex flex-wrap gap-3 border-t border-line pt-6">
          <Button
            type="submit"
            variant="secondary"
            loading={save.isPending && !save.variables?.publish}
            disabled={uploadsBusy(files)}
          >
            {editing ? 'Save changes' : 'Save draft'}
          </Button>
          {canPublish ? (
            <Button
              loading={save.isPending && save.variables?.publish}
              disabled={uploadsBusy(files)}
              onClick={() => void submit(true)}
            >
              {editing ? 'Save and publish' : 'Publish job'}
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
