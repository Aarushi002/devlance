import { createAuthClient } from 'better-auth/react';
import { twoFactorClient } from 'better-auth/client/plugins';

/**
 * Better Auth browser client. Sessions live in an HttpOnly cookie set by the API; this client
 * only calls the auth endpoints. It never stores tokens in localStorage.
 */
const base =
  import.meta.env.VITE_PUBLIC_API_URL ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173');

export const authClient = createAuthClient({
  baseURL: `${base.replace(/\/$/, '')}/api/auth`,
  fetchOptions: { credentials: 'include' },
  plugins: [
    twoFactorClient({
      onTwoFactorRedirect() {
        window.location.assign('/sign-in/two-factor');
      },
    }),
  ],
});

/** Normalises Better Auth error responses into a user-facing message. */
export function authErrorMessage(
  error: { message?: string; status?: number } | null | undefined,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (!error) return fallback;
  if (error.status === 429) return 'Too many attempts. Please wait a minute and try again.';
  return error.message || fallback;
}
