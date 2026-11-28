import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { BriefcaseBusiness, Code2 } from 'lucide-react';
import { authClient, authErrorMessage } from '../../lib/auth-client';
import { privateMeta } from '../../lib/seo';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/feedback';
import { Field, Input, RadioCards } from '../../components/ui/field';
import { AuthHeading } from './auth-layout';

export const meta = () => privateMeta('Create an account');

/** The chosen role is stored locally until the user verifies their email and finishes onboarding. */
export const PENDING_ROLE_KEY = 'devlance.pendingRole';

export default function SignUp() {
  const [params] = useSearchParams();
  const [role, setRole] = useState<'client' | 'freelancer'>(
    params.get('role') === 'freelancer' ? 'freelancer' : 'client',
  );
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <>
        <AuthHeading
          title="Check your email"
          description={
            <>
              If <strong>{form.email}</strong> can be used, we have sent a link to confirm it. The
              link expires in 24 hours.
            </>
          }
        />
        <p className="text-sm text-ink-2">
          After confirming, sign in to finish setting up your account.
        </p>
        <Link
          to="/sign-in"
          className="mt-6 inline-block text-sm font-medium text-pine underline underline-offset-2"
        >
          Go to sign in
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthHeading
        title="Create your account"
        description={
          <>
            Already registered?{' '}
            <Link to="/sign-in" className="font-medium text-pine underline underline-offset-2">
              Sign in
            </Link>
          </>
        }
      />
      {error ? (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      ) : null}
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (form.password.length < 12) {
            setError('Use a password of at least 12 characters.');
            return;
          }
          setPending(true);
          setError(null);
          // The role is not sent to the auth endpoint (it would be rejected); it is applied after sign-in.
          const { error: err } = await authClient.signUp.email({
            name: form.name,
            email: form.email,
            password: form.password,
            callbackURL: `${window.location.origin}/sign-in`,
          });
          setPending(false);
          if (err) {
            setError(authErrorMessage(err));
            return;
          }
          window.localStorage.setItem(PENDING_ROLE_KEY, role);
          setDone(true);
        }}
      >
        <RadioCards
          legend="What do you want to do first?"
          name="role"
          value={role}
          onChange={setRole}
          options={[
            {
              value: 'client',
              title: 'Hire talent',
              description: 'Post jobs and hire developers',
              icon: <BriefcaseBusiness className="size-4" />,
            },
            {
              value: 'freelancer',
              title: 'Find freelance work',
              description: 'Build a profile and send proposals',
              icon: <Code2 className="size-4" />,
            },
          ]}
        />
        <p className="-mt-2 text-xs text-ink-3">You can switch on the other later.</p>
        <Field label="Full name" required>
          {(p) => (
            <Input
              {...p}
              autoComplete="name"
              maxLength={80}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Email address" required>
          {(p) => (
            <Input
              {...p}
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Password"
          hint="At least 12 characters. A passphrase is easiest to remember."
          required
        >
          {(p) => (
            <Input
              {...p}
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={pending}>
          Create account
        </Button>
      </form>
    </>
  );
}
