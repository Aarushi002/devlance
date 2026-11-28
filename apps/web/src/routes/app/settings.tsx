import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, del, get, patch, put } from '../../lib/api';
import { authClient, authErrorMessage } from '../../lib/auth-client';
import { formatDateTime } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { useAccount, useRefreshAccount, type Account } from '../../lib/session';
import { Button } from '../../components/ui/button';
import { PageHeader, Section, Tabs } from '../../components/ui/data';
import { Alert, Loading } from '../../components/ui/feedback';
import { Checkbox, Field, Input } from '../../components/ui/field';
import { ConfirmDialog } from '../../components/ui/overlay';
import { toast } from '../../components/ui/toast';

export const meta = () => privateMeta('Settings');

function reauthMessage(e: unknown) {
  if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED')
    return 'For your security, sign out and sign in again, then retry within 10 minutes.';
  return e instanceof ApiError ? e.message : 'Something went wrong.';
}

function AccountTab({ account }: { account: Account }) {
  const refresh = useRefreshAccount();
  const [name, setName] = useState(account.name);
  const [newEmail, setNewEmail] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const saveName = useMutation({
    mutationFn: () => patch('/me', { name }),
    onSuccess: async () => {
      await refresh();
      toast.success('Name updated');
    },
  });
  return (
    <div className="space-y-6">
      <Section title="Your name">
        <form
          className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            saveName.mutate();
          }}
        >
          <Field label="Full name" className="flex-1">
            {(p) => (
              <Input {...p} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            )}
          </Field>
          <Button type="submit" loading={saveName.isPending}>
            Save
          </Button>
        </form>
      </Section>
      <Section title="Email address">
        <div className="space-y-3 px-5 py-4">
          <p className="text-sm text-ink-2">
            Current: <strong>{account.email}</strong>
            {account.emailVerified ? ' (verified)' : ' (not verified)'}
          </p>
          {emailSent ? (
            <Alert tone="success">
              We sent a confirmation link to your current address. The change takes effect after you
              approve it and verify the new address.
            </Alert>
          ) : (
            <form
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
              onSubmit={async (e) => {
                e.preventDefault();
                const { error } = await authClient.changeEmail({
                  newEmail,
                  callbackURL: `${window.location.origin}/app/settings`,
                });
                if (error) toast.error('Could not start the change', authErrorMessage(error));
                else setEmailSent(true);
              }}
            >
              <Field label="New email address" className="flex-1">
                {(p) => (
                  <Input
                    {...p}
                    type="email"
                    autoComplete="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                  />
                )}
              </Field>
              <Button type="submit" variant="secondary">
                Change email
              </Button>
            </form>
          )}
        </div>
      </Section>
    </div>
  );
}

function TwoFactor({ account }: { account: Account }) {
  const refresh = useRefreshAccount();
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState<{ uri: string; secret: string; backupCodes: string[] } | null>(
    null,
  );
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (account.twoFactorEnabled) {
    return (
      <div className="space-y-3 px-5 py-4">
        <Alert tone="success">
          Two-factor authentication is on. You will be asked for a code from your authenticator app
          when you sign in on a new device.
        </Alert>
        {account.staff ? (
          <p className="text-xs text-ink-3">
            Two-factor authentication is required for administrators and cannot be turned off while
            you hold an administrator role.
          </p>
        ) : (
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error: err } = await authClient.twoFactor.disable({ password });
              if (err) toast.error('Could not turn off', authErrorMessage(err));
              else {
                await refresh();
                toast.success('Two-factor authentication turned off');
              }
            }}
          >
            <Field label="Confirm with your password" className="flex-1">
              {(p) => (
                <Input
                  {...p}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              )}
            </Field>
            <Button type="submit" variant="secondary">
              Turn off
            </Button>
          </form>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-4 px-5 py-4">
      {account.staff ? (
        <Alert tone="warning">
          Administrator tools stay locked until you turn on two-factor authentication.
        </Alert>
      ) : (
        <p className="text-sm text-ink-2">
          Add a second step to sign-in using an authenticator app (for example Google Authenticator,
          1Password or Authy).
        </p>
      )}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!setup ? (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            setError(null);
            const { data, error: err } = await authClient.twoFactor.enable({ password });
            setPending(false);
            if (err || !data || !('totpURI' in data)) {
              setError(authErrorMessage(err));
              return;
            }
            const secret = new URL(data.totpURI).searchParams.get('secret') ?? '';
            setSetup({ uri: data.totpURI, secret, backupCodes: data.backupCodes });
          }}
        >
          <Field label="Confirm with your password" className="flex-1">
            {(p) => (
              <Input
                {...p}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" loading={pending}>
            Set up
          </Button>
        </form>
      ) : (
        <div className="space-y-4">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-ink-2">
            <li>
              In your authenticator app choose “Enter a setup key” and enter this key (or{' '}
              <a href={setup.uri} className="text-pine underline">
                open it on this device
              </a>
              ):
              <code className="mt-1 block break-all rounded-sm border border-line bg-paper px-3 py-2 font-mono text-sm text-ink">
                {setup.secret.match(/.{1,4}/g)?.join(' ')}
              </code>
            </li>
            <li>
              Save these backup codes somewhere safe. Each works once if you lose your device:
              <ul className="mt-1 grid grid-cols-2 gap-1 rounded-sm border border-line bg-paper px-3 py-2 font-mono text-xs sm:grid-cols-5">
                {setup.backupCodes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </li>
            <li>Enter the 6-digit code shown in the app to finish.</li>
          </ol>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error: err } = await authClient.twoFactor.verifyTotp({
                code: code.replace(/\s/g, ''),
              });
              if (err) {
                setError(authErrorMessage(err, 'That code did not work.'));
                return;
              }
              setSetup(null);
              await refresh();
              toast.success('Two-factor authentication is on');
            }}
          >
            <Field label="6-digit code" className="flex-1">
              {(p) => (
                <Input
                  {...p}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              )}
            </Field>
            <Button type="submit">Verify and turn on</Button>
          </form>
        </div>
      )}
    </div>
  );
}

function SecurityTab({ account }: { account: Account }) {
  const [pw, setPw] = useState({ current: '', next: '', revoke: true });
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => (await authClient.listSessions()).data ?? [],
  });
  const events = useQuery({
    queryKey: ['security-events'],
    queryFn: () =>
      get<{ id: string; type: string; ip: string | null; createdAt: string }[]>(
        '/me/security-events',
      ),
  });
  const queryClient = useQueryClient();
  return (
    <div className="space-y-6">
      <Section title="Password">
        <form
          className="space-y-4 px-5 py-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await authClient.changePassword({
              currentPassword: pw.current,
              newPassword: pw.next,
              revokeOtherSessions: pw.revoke,
            });
            if (error) toast.error('Password not changed', authErrorMessage(error));
            else {
              setPw({ current: '', next: '', revoke: true });
              toast.success('Password changed');
              void queryClient.invalidateQueries({ queryKey: ['sessions'] });
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Current password">
              {(p) => (
                <Input
                  {...p}
                  type="password"
                  autoComplete="current-password"
                  value={pw.current}
                  onChange={(e) => setPw({ ...pw, current: e.target.value })}
                />
              )}
            </Field>
            <Field label="New password" hint="At least 12 characters.">
              {(p) => (
                <Input
                  {...p}
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  value={pw.next}
                  onChange={(e) => setPw({ ...pw, next: e.target.value })}
                />
              )}
            </Field>
          </div>
          <Checkbox
            label="Sign out of all other devices"
            checked={pw.revoke}
            onChange={(e) => setPw({ ...pw, revoke: e.target.checked })}
          />
          <Button type="submit" disabled={pw.next.length < 12 || !pw.current}>
            Change password
          </Button>
        </form>
      </Section>
      <Section title="Two-factor authentication">
        <TwoFactor account={account} />
      </Section>
      <Section
        title="Active sessions"
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await authClient.revokeOtherSessions();
              void queryClient.invalidateQueries({ queryKey: ['sessions'] });
              toast.success('Other sessions signed out');
            }}
          >
            Sign out other sessions
          </Button>
        }
      >
        {sessions.isLoading ? <Loading /> : null}
        <ul className="divide-y divide-line">
          {sessions.data?.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate text-ink">{s.userAgent ?? 'Unknown device'}</p>
                <p className="text-2xs text-ink-3">
                  {s.ipAddress ?? 'Unknown IP'} · started {formatDateTime(s.createdAt)}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  await authClient.revokeSession({ token: s.token });
                  void queryClient.invalidateQueries({ queryKey: ['sessions'] });
                }}
              >
                Sign out
              </Button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Recent security activity">
        <ul className="divide-y divide-line">
          {events.data?.slice(0, 15).map((e) => (
            <li key={e.id} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
              <span>{e.type.replace(/_/g, ' ').toLowerCase()}</span>
              <span className="text-2xs text-ink-3">
                {e.ip ?? ''} · {formatDateTime(e.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

const NOTIFICATION_LABELS: Record<string, string> = {
  PROPOSAL_RECEIVED: 'New proposal on your job',
  PROPOSAL_SHORTLISTED: 'You were shortlisted',
  PROPOSAL_ACCEPTED: 'Contract accepted',
  PROPOSAL_REJECTED: 'Proposal not selected',
  MESSAGE_RECEIVED: 'New message (at most hourly per conversation)',
  JOB_INVITATION: 'Invitation to a job',
  CONTRACT_OFFERED: 'Contract offer',
  CONTRACT_STATUS_CHANGED: 'Contract status changes',
  MILESTONE_UPDATED: 'Milestone updates',
  DELIVERABLE_SUBMITTED: 'Work submitted for review',
  REVISION_REQUESTED: 'Revision requested',
  CONTRACT_COMPLETED: 'Contract completed',
  REVIEW_RECEIVED: 'Reviews published',
  SECURITY_ALERT: 'Security alerts (always on)',
};

function NotificationsTab() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: () =>
      get<{ type: string; emailEnabled: boolean; locked: boolean }[]>(
        '/me/notification-preferences',
      ),
  });
  const save = useMutation({
    mutationFn: (prefs: { type: string; emailEnabled: boolean }[]) =>
      put('/me/notification-preferences', { preferences: prefs }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notification-prefs'] });
      toast.success('Preferences saved');
    },
  });
  if (!data) return <Loading />;
  return (
    <Section title="Email notifications">
      <p className="px-5 pt-4 text-sm text-ink-2">
        In-app notifications are always shown. Choose which ones are also emailed to you.
      </p>
      <ul className="space-y-3 px-5 py-4">
        {data.map((p) => (
          <li key={p.type}>
            <Checkbox
              label={NOTIFICATION_LABELS[p.type] ?? p.type}
              checked={p.emailEnabled}
              disabled={p.locked || save.isPending}
              onChange={(e) => save.mutate([{ type: p.type, emailEnabled: e.target.checked }])}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function PrivacyTab() {
  const exportData = useMutation({
    mutationFn: () => get<unknown>('/me/export'),
    onSuccess: (data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-data.json';
      a.click();
      URL.revokeObjectURL(url);
    },
    onError: (e) => toast.error('Export not available', reauthMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => del('/me'),
    onSuccess: () => window.location.assign('/?deleted=1'),
    onError: (e) => toast.error('Account not deleted', reauthMessage(e)),
  });
  return (
    <div className="space-y-6">
      <Section title="Download your data">
        <div className="space-y-3 px-5 py-4">
          <p className="text-sm text-ink-2">
            A JSON file with your account, profile, jobs, proposals, contracts, messages you sent,
            reviews you wrote and recent sign-ins. For security this requires a sign-in within the
            last 10 minutes. One export per day.
          </p>
          <Button
            variant="secondary"
            loading={exportData.isPending}
            onClick={() => exportData.mutate()}
          >
            Download my data
          </Button>
        </div>
      </Section>
      <Section title="Delete account">
        <div className="space-y-3 px-5 py-4">
          <p className="text-sm text-ink-2">
            You will be signed out everywhere immediately. Your personal data is removed after 30
            days; contracts and reviews that others rely on are kept without your name. You must
            complete or cancel open contracts first. Requires a sign-in within the last 10 minutes.
          </p>
          <ConfirmDialog
            trigger={<Button variant="danger">Delete my account</Button>}
            title="Delete your account?"
            description="You will be signed out immediately. Contact support within 30 days if you change your mind."
            confirmLabel="Delete account"
            tone="danger"
            pending={remove.isPending}
            onConfirm={() => remove.mutateAsync()}
          />
        </div>
      </Section>
    </div>
  );
}

export default function Settings() {
  const { data: account } = useAccount();
  const [tab, setTab] = useState('account');
  if (!account) return null;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" />
      <Tabs
        label="Settings sections"
        value={tab}
        onValueChange={setTab}
        tabs={[
          { value: 'account', label: 'Account' },
          { value: 'security', label: 'Security' },
          { value: 'notifications', label: 'Notifications' },
          { value: 'privacy', label: 'Privacy' },
        ]}
      />
      <div className="mt-6">
        {tab === 'account' ? <AccountTab account={account} /> : null}
        {tab === 'security' ? <SecurityTab account={account} /> : null}
        {tab === 'notifications' ? <NotificationsTab /> : null}
        {tab === 'privacy' ? <PrivacyTab /> : null}
      </div>
    </div>
  );
}
