import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { authClient, authErrorMessage } from '../../lib/auth-client';
import { privateMeta } from '../../lib/seo';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/feedback';
import { Field, Input } from '../../components/ui/field';
import { AuthHeading, safeRedirect } from './auth-layout';

export const meta = () => privateMeta('Sign in');

export default function SignIn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const redirect = safeRedirect(params.get('redirect'));

  return (
    <>
      <AuthHeading
        title="Sign in"
        description={
          <>
            New here?{' '}
            <Link to="/sign-up" className="font-medium text-pine underline underline-offset-2">
              Create an account
            </Link>
          </>
        }
      />
      {params.get('reset') === '1' ? (
        <Alert tone="success" className="mb-4">
          Your password was changed. Sign in with the new one.
        </Alert>
      ) : null}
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
          const { data, error: err } = await authClient.signIn.email({ email, password });
          setPending(false);
          if (err) {
            setError(
              err.status === 403 && /verif/i.test(err.message ?? '')
                ? 'Verify your email address first. We sent you a new link.'
                : authErrorMessage(err, 'Incorrect email or password.'),
            );
            return;
          }
          if (data && 'twoFactorRedirect' in data && data.twoFactorRedirect) {
            navigate(`/sign-in/two-factor?redirect=${encodeURIComponent(redirect)}`);
            return;
          }
          await queryClient.invalidateQueries();
          navigate(redirect);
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
        <Field label="Password" required>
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
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-sm text-pine hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" className="w-full" loading={pending}>
          Sign in
        </Button>
      </form>
      {import.meta.env.VITE_PUBLIC_GOOGLE_ENABLED === 'true' ? (
        <>
          <div className="my-6 flex items-center gap-3 text-xs text-ink-3">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() =>
              authClient.signIn.social({
                provider: 'google',
                callbackURL: `${window.location.origin}${redirect}`,
              })
            }
          >
            Continue with Google
          </Button>
        </>
      ) : null}
    </>
  );
}
