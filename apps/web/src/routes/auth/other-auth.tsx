import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { authClient, authErrorMessage } from '../../lib/auth-client';
import { Button } from '../../components/ui/button';
import { Alert, Loading } from '../../components/ui/feedback';
import { Checkbox, Field, Input } from '../../components/ui/field';
import { AuthHeading, safeRedirect } from './auth-layout';

export function TwoFactorPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [trust, setTrust] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <>
      <AuthHeading
        title="Two-factor verification"
        description={
          useBackup
            ? 'Enter one of your backup codes.'
            : 'Enter the 6-digit code from your authenticator app.'
        }
      />
      {error ? (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      ) : null}
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          setError(null);
          const result = useBackup
            ? await authClient.twoFactor.verifyBackupCode({ code: code.trim(), trustDevice: trust })
            : await authClient.twoFactor.verifyTotp({
                code: code.replace(/\s/g, ''),
                trustDevice: trust,
              });
          setPending(false);
          if (result.error) {
            setError(authErrorMessage(result.error, 'That code did not work. Try again.'));
            return;
          }
          await queryClient.invalidateQueries();
          navigate(safeRedirect(params.get('redirect')));
        }}
      >
        <Field label={useBackup ? 'Backup code' : 'Authentication code'} required>
          {(p) => (
            <Input
              {...p}
              inputMode={useBackup ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              maxLength={useBackup ? 20 : 6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          )}
        </Field>
        <Checkbox
          label="Trust this device for 30 days"
          checked={trust}
          onChange={(e) => setTrust(e.target.checked)}
        />
        <Button type="submit" className="w-full" loading={pending}>
          Verify
        </Button>
      </form>
      <button
        type="button"
        className="mt-4 text-sm text-pine hover:underline"
        onClick={() => setUseBackup((v) => !v)}
      >
        {useBackup ? 'Use your authenticator app instead' : 'Use a backup code instead'}
      </button>
    </>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [state, setState] = useState<'pending' | 'ok' | 'error'>('pending');
  const token = params.get('token');
  useEffect(() => {
    if (!token) {
      setState('error');
      return;
    }
    void authClient
      .verifyEmail({ query: { token } })
      .then(({ error }) => setState(error ? 'error' : 'ok'));
  }, [token]);
  if (state === 'pending') return <Loading label="Confirming your email" />;
  return state === 'ok' ? (
    <>
      <AuthHeading
        title="Email confirmed"
        description="Thank you. Sign in to continue setting up your account."
      />
      <Link to="/sign-in" className="text-sm font-medium text-pine underline underline-offset-2">
        Sign in
      </Link>
    </>
  ) : (
    <>
      <AuthHeading
        title="This link did not work"
        description="Confirmation links work once and expire after 24 hours. Sign in to receive a new one."
      />
      <Link to="/sign-in" className="text-sm font-medium text-pine underline underline-offset-2">
        Sign in
      </Link>
    </>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (sent) {
    return (
      <AuthHeading
        title="Check your email"
        description={
          <>
            If an account exists for <strong>{email}</strong>, we have sent a reset link. It works
            once and expires in one hour.
          </>
        }
      />
    );
  }
  return (
    <>
      <AuthHeading
        title="Reset your password"
        description="Enter the email address on your account and we will send you a reset link."
      />
      {error ? (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      ) : null}
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          const { error: err } = await authClient.requestPasswordReset({
            email,
            redirectTo: `${window.location.origin}/reset-password`,
          });
          setPending(false);
          // The same confirmation is shown whether or not the account exists.
          if (err && err.status === 429) setError(authErrorMessage(err));
          else setSent(true);
        }}
      >
        <Field label="Email address" required>
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={pending}>
          Send reset link
        </Button>
      </form>
      <Link to="/sign-in" className="mt-4 inline-block text-sm text-pine hover:underline">
        Back to sign in
      </Link>
    </>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const token = params.get('token') ?? '';
  return (
    <>
      <AuthHeading
        title="Choose a new password"
        description="All other sessions will be signed out."
      />
      {error ? (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      ) : null}
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          const { error: err } = await authClient.resetPassword({ newPassword: password, token });
          setPending(false);
          if (err)
            setError(
              authErrorMessage(
                err,
                'This reset link is invalid or has expired. Request a new one.',
              ),
            );
          else navigate('/sign-in?reset=1');
        }}
      >
        <Field label="New password" hint="At least 12 characters." required>
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={pending} disabled={!token}>
          Save password
        </Button>
      </form>
    </>
  );
}
