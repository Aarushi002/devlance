import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CheckCircle2, Circle } from 'lucide-react';
import {
  availabilityValues,
  FREELANCER_PROFILE_RULES,
  minorToMajorString,
  parseMajorToMinor,
  type EligibilityItem,
} from '@devlance/shared';
import { ApiError, del, get, post, put } from '../../lib/api';
import { LABELS } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { useAccount, useRefreshAccount } from '../../lib/session';
import { Button, ButtonLink } from '../../components/ui/button';
import { Avatar, PageHeader, Section, SkillTag } from '../../components/ui/data';
import { Alert, EmptyState, Loading } from '../../components/ui/feedback';
import { CharCount, Field, Input, Select, Textarea } from '../../components/ui/field';
import { ConfirmDialog, Dialog } from '../../components/ui/overlay';
import { toast } from '../../components/ui/toast';
import { useCategories } from '../../features/marketplace';
import { SkillPicker, type SkillOption } from '../../features/skill-picker';
import { cleanIds, Uploader, uploadsBusy, type UploadedFile } from '../../features/uploader';

export const meta = () => privateMeta('Your profile');

interface OwnProfile {
  headline: string;
  bio: string;
  primaryCategory: { id: string } | null;
  hourlyRateMinor: string | null;
  country: string | null;
  city: string | null;
  availability: string | null;
  languages: { name: string; level: string }[];
  githubUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
  visibility: 'PUBLIC' | 'LOGGED_IN' | 'HIDDEN';
  avatarUrl: string | null;
  skills: (SkillOption & { yearsExperience: number })[];
  experiences: {
    id: string;
    title: string;
    company: string;
    location: string | null;
    startMonth: string;
    endMonth: string | null;
    description: string | null;
  }[];
  checklist: EligibilityItem[];
  completion: number;
}

interface PortfolioItem {
  id: string;
  title: string;
  description: string;
  techStack: string[];
  liveUrl: string | null;
  repoUrl: string | null;
  files: { id: string; name: string; status: string }[];
}

function errorText(e: unknown) {
  if (e instanceof ApiError)
    return [e.message, ...e.details.map((d) => `${d.path}: ${d.message}`)].join(' ');
  return 'Something went wrong.';
}

function ProfileForm({ profile }: { profile: OwnProfile }) {
  const queryClient = useQueryClient();
  const refreshAccount = useRefreshAccount();
  const categories = useCategories();
  const [f, setF] = useState({
    headline: profile.headline,
    bio: profile.bio,
    primaryCategoryId: profile.primaryCategory?.id ?? '',
    rate: profile.hourlyRateMinor
      ? minorToMajorString(BigInt(profile.hourlyRateMinor), 'INR').replace(/\.00$/, '')
      : '',
    country: profile.country ?? 'IN',
    city: profile.city ?? '',
    availability: profile.availability ?? '',
    githubUrl: profile.githubUrl ?? '',
    linkedinUrl: profile.linkedinUrl ?? '',
    websiteUrl: profile.websiteUrl ?? '',
    visibility: profile.visibility,
    languages: profile.languages.map((l) => l.name).join(', '),
  });
  const [skills, setSkills] = useState<SkillOption[]>(profile.skills);
  const save = useMutation({
    mutationFn: async () => {
      const rate = f.rate ? parseMajorToMinor(f.rate, 'INR') : null;
      await put('/me/freelancer-profile', {
        headline: f.headline,
        bio: f.bio,
        primaryCategoryId: f.primaryCategoryId || null,
        hourlyRateMinor: rate === null ? null : String(rate),
        currency: 'INR',
        country: f.country || null,
        city: f.city || null,
        availability: f.availability || null,
        languages: f.languages
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 10)
          .map((name) => ({ name, level: 'FLUENT' })),
        githubUrl: f.githubUrl || null,
        linkedinUrl: f.linkedinUrl || null,
        websiteUrl: f.websiteUrl || null,
        visibility: f.visibility,
      });
      await put('/me/freelancer-profile/skills', {
        skills: skills.map((s) => ({
          skillId: s.id,
          yearsExperience: profile.skills.find((x) => x.id === s.id)?.yearsExperience ?? 1,
        })),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['own-profile'] });
      await refreshAccount();
      toast.success('Profile saved');
    },
  });
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="space-y-5 px-5 py-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {save.error ? <Alert tone="danger">{errorText(save.error)}</Alert> : null}
      <Field
        label="Professional headline"
        hint={`${FREELANCER_PROFILE_RULES.headlineMin}–${FREELANCER_PROFILE_RULES.headlineMax} characters, e.g. “Flutter developer for offline-first field apps”.`}
        required
      >
        {(p) => <Input {...p} maxLength={120} value={f.headline} onChange={set('headline')} />}
      </Field>
      <Field label="Biography" hint="What you build, for whom, and how you work." required>
        {(p) => (
          <>
            <Textarea {...p} rows={8} maxLength={5000} value={f.bio} onChange={set('bio')} />
            <CharCount value={f.bio} max={5000} min={FREELANCER_PROFILE_RULES.bioMin} />
          </>
        )}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Primary category" required>
          {(p) => (
            <Select {...p} value={f.primaryCategoryId} onChange={set('primaryCategoryId')}>
              <option value="">Choose a category</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Hourly rate (₹)" optional>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              className="tabular"
              value={f.rate}
              onChange={set('rate')}
            />
          )}
        </Field>
        <Field label="Country code" hint="Two letters, e.g. IN" required>
          {(p) => (
            <Input
              {...p}
              maxLength={2}
              value={f.country}
              onChange={(e) => setF({ ...f, country: e.target.value.toUpperCase() })}
            />
          )}
        </Field>
        <Field label="City" optional>
          {(p) => <Input {...p} maxLength={80} value={f.city} onChange={set('city')} />}
        </Field>
        <Field label="Availability" required>
          {(p) => (
            <Select {...p} value={f.availability} onChange={set('availability')}>
              <option value="">Choose</option>
              {availabilityValues.map((v) => (
                <option key={v} value={v}>
                  {LABELS.availability[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Languages" hint="Comma separated" optional>
          {(p) => <Input {...p} value={f.languages} onChange={set('languages')} />}
        </Field>
      </div>
      <SkillPicker
        value={skills}
        onChange={setSkills}
        max={FREELANCER_PROFILE_RULES.maxSkills}
        label={`Technical skills (at least ${FREELANCER_PROFILE_RULES.minSkills})`}
      />
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="GitHub" optional>
          {(p) => (
            <Input
              {...p}
              type="url"
              placeholder="https://github.com/…"
              value={f.githubUrl}
              onChange={set('githubUrl')}
            />
          )}
        </Field>
        <Field label="LinkedIn" optional>
          {(p) => (
            <Input
              {...p}
              type="url"
              placeholder="https://linkedin.com/in/…"
              value={f.linkedinUrl}
              onChange={set('linkedinUrl')}
            />
          )}
        </Field>
        <Field label="Website" optional>
          {(p) => (
            <Input
              {...p}
              type="url"
              placeholder="https://…"
              value={f.websiteUrl}
              onChange={set('websiteUrl')}
            />
          )}
        </Field>
      </div>
      <Field label="Profile visibility">
        {(p) => (
          <Select {...p} value={f.visibility} onChange={set('visibility')}>
            <option value="PUBLIC">
              Public — anyone can see it and it can appear in search engines
            </option>
            <option value="LOGGED_IN">Signed-in users only</option>
            <option value="HIDDEN">Hidden — only you (you can still send proposals)</option>
          </Select>
        )}
      </Field>
      <p className="text-xs text-ink-3">Your email address is never shown on your profile.</p>
      <Button type="submit" loading={save.isPending}>
        Save profile
      </Button>
    </form>
  );
}

function Experience({ items }: { items: OwnProfile['experiences'] }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    title: '',
    company: '',
    startMonth: '',
    endMonth: '',
    description: '',
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['own-profile'] });
  const add = useMutation({
    mutationFn: () =>
      post('/me/freelancer-profile/experiences', {
        title: f.title,
        company: f.company,
        location: null,
        startMonth: f.startMonth,
        endMonth: f.endMonth || null,
        description: f.description || null,
      }),
    onSuccess: () => {
      setOpen(false);
      setF({ title: '', company: '', startMonth: '', endMonth: '', description: '' });
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/me/freelancer-profile/experiences/${id}`),
    onSuccess: () => void refresh(),
  });
  return (
    <Section
      title="Work experience"
      action={
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title="Add experience"
          trigger={
            <Button size="sm" variant="secondary">
              Add
            </Button>
          }
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button loading={add.isPending} onClick={() => add.mutate()}>
                Add
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            {add.error ? <Alert tone="danger">{errorText(add.error)}</Alert> : null}
            <Field label="Role" required>
              {(p) => (
                <Input
                  {...p}
                  value={f.title}
                  onChange={(e) => setF({ ...f, title: e.target.value })}
                />
              )}
            </Field>
            <Field label="Company" required>
              {(p) => (
                <Input
                  {...p}
                  value={f.company}
                  onChange={(e) => setF({ ...f, company: e.target.value })}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Start" required>
                {(p) => (
                  <Input
                    {...p}
                    type="month"
                    value={f.startMonth}
                    onChange={(e) => setF({ ...f, startMonth: e.target.value })}
                  />
                )}
              </Field>
              <Field label="End" hint="Leave empty if current" optional>
                {(p) => (
                  <Input
                    {...p}
                    type="month"
                    value={f.endMonth}
                    onChange={(e) => setF({ ...f, endMonth: e.target.value })}
                  />
                )}
              </Field>
            </div>
            <Field label="Description" optional>
              {(p) => (
                <Textarea
                  {...p}
                  rows={3}
                  maxLength={2000}
                  value={f.description}
                  onChange={(e) => setF({ ...f, description: e.target.value })}
                />
              )}
            </Field>
          </div>
        </Dialog>
      }
    >
      {items.length === 0 ? (
        <p className="px-5 py-5 text-sm text-ink-3">No experience added.</p>
      ) : null}
      <ul className="divide-y divide-line">
        {items.map((e) => (
          <li key={e.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
            <div>
              <p className="font-medium">
                {e.title}, {e.company}
              </p>
              <p className="text-xs text-ink-3">
                {e.startMonth} – {e.endMonth ?? 'present'}
              </p>
            </div>
            <ConfirmDialog
              trigger={
                <button type="button" className="text-xs text-ink-3 hover:text-danger">
                  Remove
                </button>
              }
              title="Remove this entry?"
              description="It will be removed from your public profile."
              confirmLabel="Remove"
              tone="danger"
              onConfirm={() => remove.mutateAsync(e.id)}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function PortfolioEditor({ item, onClose }: { item: PortfolioItem | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [f, setF] = useState({
    title: item?.title ?? '',
    description: item?.description ?? '',
    techStack: item?.techStack.join(', ') ?? '',
    liveUrl: item?.liveUrl ?? '',
    repoUrl: item?.repoUrl ?? '',
  });
  const [files, setFiles] = useState<UploadedFile[]>(
    item?.files.map((x) => ({
      id: x.id,
      name: x.name,
      status: x.status === 'CLEAN' ? 'clean' : 'scanning',
    })) ?? [],
  );
  const save = useMutation({
    mutationFn: () => {
      const body = {
        title: f.title,
        description: f.description,
        techStack: f.techStack
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20),
        liveUrl: f.liveUrl || null,
        repoUrl: f.repoUrl || null,
        fileIds: cleanIds(files),
      };
      return item ? put(`/me/portfolio/${item.id}`, body) : post('/me/portfolio', body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-portfolio'] });
      onClose();
      toast.success('Portfolio saved');
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={item ? 'Edit project' : 'Add a portfolio project'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={save.isPending}
            disabled={uploadsBusy(files)}
            onClick={() => save.mutate()}
          >
            Save project
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.error ? <Alert tone="danger">{errorText(save.error)}</Alert> : null}
        <Field label="Project title" required>
          {(p) => (
            <Input
              {...p}
              maxLength={120}
              value={f.title}
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
          )}
        </Field>
        <Field label="What you built and why it mattered" hint="At least 20 characters." required>
          {(p) => (
            <Textarea
              {...p}
              rows={5}
              maxLength={3000}
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
          )}
        </Field>
        <Field label="Technologies" hint="Comma separated, e.g. React, PostgreSQL" optional>
          {(p) => (
            <Input
              {...p}
              value={f.techStack}
              onChange={(e) => setF({ ...f, techStack: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Live URL" optional>
            {(p) => (
              <Input
                {...p}
                type="url"
                placeholder="https://…"
                value={f.liveUrl}
                onChange={(e) => setF({ ...f, liveUrl: e.target.value })}
              />
            )}
          </Field>
          <Field label="Repository URL" optional>
            {(p) => (
              <Input
                {...p}
                type="url"
                placeholder="https://github.com/…"
                value={f.repoUrl}
                onChange={(e) => setF({ ...f, repoUrl: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Uploader
          purpose="PORTFOLIO"
          files={files}
          onChange={setFiles}
          max={8}
          label="Add screenshots or a PDF case study"
        />
      </div>
    </Dialog>
  );
}

function Portfolio() {
  const queryClient = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ['my-portfolio'],
    queryFn: () => get<PortfolioItem[]>('/me/portfolio'),
  });
  const [editing, setEditing] = useState<PortfolioItem | null | 'new'>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['my-portfolio'] });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => put('/me/portfolio/order', { projectIds: ids }),
    onSuccess: () => void refresh(),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/me/portfolio/${id}`),
    onSuccess: () => void refresh(),
  });
  const move = (i: number, d: -1 | 1) => {
    const ids = data.map((p) => p.id);
    const [x] = ids.splice(i, 1);
    if (x) ids.splice(i + d, 0, x);
    reorder.mutate(ids);
  };
  return (
    <Section
      title="Portfolio"
      action={
        <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>
          Add project
        </Button>
      }
    >
      {data.length === 0 ? (
        <div className="p-5">
          <EmptyState
            title="No projects yet"
            description="Projects with screenshots and links make clients far more likely to hire you."
          />
        </div>
      ) : null}
      <ul className="divide-y divide-line">
        {data.map((p, i) => (
          <li key={p.id} className="flex items-start gap-3 px-5 py-3">
            <div className="flex flex-col">
              <button
                type="button"
                aria-label={`Move ${p.title} up`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
                className="rounded-xs p-0.5 text-ink-3 hover:text-ink disabled:opacity-30"
              >
                <ArrowUp className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Move ${p.title} down`}
                disabled={i === data.length - 1}
                onClick={() => move(i, 1)}
                className="rounded-xs p-0.5 text-ink-3 hover:text-ink disabled:opacity-30"
              >
                <ArrowDown className="size-3.5" />
              </button>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{p.title}</p>
              <p className="line-clamp-2 text-xs text-ink-3">{p.description}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {p.techStack.map((t) => (
                  <SkillTag key={t}>{t}</SkillTag>
                ))}
              </div>
            </div>
            <div className="flex gap-3 text-xs">
              <button
                type="button"
                className="text-pine hover:underline"
                onClick={() => setEditing(p)}
              >
                Edit
              </button>
              <ConfirmDialog
                trigger={
                  <button type="button" className="text-ink-3 hover:text-danger">
                    Delete
                  </button>
                }
                title="Delete this project?"
                description="It will be removed from your profile."
                confirmLabel="Delete"
                tone="danger"
                onConfirm={() => remove.mutateAsync(p.id)}
              />
            </div>
          </li>
        ))}
      </ul>
      {editing ? (
        <PortfolioEditor
          item={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Section>
  );
}

function AvatarEditor({ name, url }: { name: string; url: string | null }) {
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const ready = cleanIds(files)[0];
  const save = useMutation({
    mutationFn: (fileId: string | null) => put('/me/avatar', { fileId }),
    onSuccess: () => {
      setFiles([]);
      void queryClient.invalidateQueries({ queryKey: ['own-profile'] });
      toast.success('Photo updated');
    },
  });
  useEffect(() => {
    if (ready) save.mutate(ready);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps -- save once per uploaded file
  return (
    <div className="flex items-center gap-4 px-5 py-4">
      <Avatar name={name} src={url} size={64} />
      <div className="space-y-2">
        <Uploader
          purpose="AVATAR"
          files={files}
          onChange={setFiles}
          max={1}
          label="Upload a photo"
        />
        {url ? (
          <Button variant="link" size="sm" onClick={() => save.mutate(null)}>
            Remove photo
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function ClientProfileForm() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['client-profile'],
    queryFn: () =>
      get<{
        displayName: string;
        companyName: string | null;
        companySize: string | null;
        websiteUrl: string | null;
        country: string | null;
        about: string | null;
      }>('/me/client-profile'),
  });
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => {
    if (data)
      setF({
        displayName: data.displayName,
        companyName: data.companyName ?? '',
        companySize: data.companySize ?? '',
        websiteUrl: data.websiteUrl ?? '',
        country: data.country ?? 'IN',
        about: data.about ?? '',
      });
  }, [data]);
  const save = useMutation({
    mutationFn: () =>
      put('/me/client-profile', {
        displayName: f['displayName'],
        companyName: f['companyName'] || null,
        companySize: f['companySize'] || null,
        websiteUrl: f['websiteUrl'] || null,
        country: f['country'] || null,
        about: f['about'] || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['client-profile'] });
      toast.success('Client profile saved');
    },
  });
  if (!data) return <Loading />;
  return (
    <form
      className="space-y-4 px-5 py-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {save.error ? <Alert tone="danger">{errorText(save.error)}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Display name" required>
          {(p) => (
            <Input
              {...p}
              maxLength={80}
              value={f['displayName'] ?? ''}
              onChange={(e) => setF({ ...f, displayName: e.target.value })}
            />
          )}
        </Field>
        <Field label="Company" optional>
          {(p) => (
            <Input
              {...p}
              maxLength={120}
              value={f['companyName'] ?? ''}
              onChange={(e) => setF({ ...f, companyName: e.target.value })}
            />
          )}
        </Field>
        <Field label="Team size" optional>
          {(p) => (
            <Select
              {...p}
              value={f['companySize'] ?? ''}
              onChange={(e) => setF({ ...f, companySize: e.target.value })}
            >
              <option value="">Not specified</option>
              {Object.entries(LABELS.companySize).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Website" optional>
          {(p) => (
            <Input
              {...p}
              type="url"
              value={f['websiteUrl'] ?? ''}
              onChange={(e) => setF({ ...f, websiteUrl: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="About" optional>
        {(p) => (
          <Textarea
            {...p}
            rows={4}
            maxLength={2000}
            value={f['about'] ?? ''}
            onChange={(e) => setF({ ...f, about: e.target.value })}
          />
        )}
      </Field>
      <Button type="submit" loading={save.isPending}>
        Save client profile
      </Button>
    </form>
  );
}

export default function ProfilePage() {
  const { data: account } = useAccount();
  const profile = useQuery({
    queryKey: ['own-profile'],
    queryFn: () => get<OwnProfile>('/me/freelancer-profile'),
    enabled: !!account?.capabilities.freelancer,
  });
  if (!account) return null;
  return (
    <>
      <PageHeader
        title="Profile and portfolio"
        actions={
          account.capabilities.freelancer ? (
            <ButtonLink to={`/freelancers/${account.id}`} variant="secondary">
              View public profile
            </ButtonLink>
          ) : null
        }
      />
      {!account.capabilities.freelancer && !account.capabilities.client ? (
        <Alert tone="info">
          Set up a workspace first.{' '}
          <Link to="/app/onboarding" className="underline">
            Get started
          </Link>
        </Alert>
      ) : null}
      {account.capabilities.freelancer ? (
        profile.isLoading || !profile.data ? (
          <Loading />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
            <div className="space-y-6">
              <Section title="Photo">
                <AvatarEditor name={account.name} url={profile.data.avatarUrl} />
              </Section>
              <Section title="Freelancer profile">
                <ProfileForm key={profile.dataUpdatedAt} profile={profile.data} />
              </Section>
              <Experience items={profile.data.experiences} />
              <Portfolio />
            </div>
            <aside>
              <Section title={`Ready to bid · ${profile.data.completion}%`}>
                <ul className="space-y-2 px-5 py-4">
                  {profile.data.checklist.map((i) => (
                    <li key={i.key} className="flex items-start gap-2 text-sm">
                      {i.met ? (
                        <CheckCircle2
                          className="mt-0.5 size-4 shrink-0 text-success"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden="true" />
                      )}
                      <span className={i.met ? 'text-ink-3' : 'text-ink'}>
                        {i.label}
                        <span className="sr-only">{i.met ? ' (done)' : ' (to do)'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            </aside>
          </div>
        )
      ) : null}
      {account.capabilities.client ? (
        <div className="mt-6 max-w-3xl">
          <Section title="Client profile">
            <ClientProfileForm />
          </Section>
        </div>
      ) : null}
    </>
  );
}
