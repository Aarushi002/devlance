import '@fontsource/source-serif-4/600.css';
import '@fontsource/source-serif-4/700.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import './styles/app.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteError,
} from 'react-router';
import { brand } from '@devlance/shared';
import { ApiError } from './lib/api';
import { Toaster } from './components/ui/toast';
import { buttonClasses } from './components/ui/button';
import { Logo } from './components/layout/logo';

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#f7f5f0" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export const meta = () => [
  { title: `${brand.name} — ${brand.tagline}` },
  { name: 'description', content: brand.description },
];

export default function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: true,
            retry: (count, error) =>
              !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
              count < 2,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Toaster />
    </QueryClientProvider>
  );
}

/** Friendly error page for routing errors and unexpected crashes; no technical details shown. */
export function ErrorBoundary() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-16">
      <Logo />
      <p className="mt-12 font-mono text-xs text-ink-3">{notFound ? '404' : 'Error'}</p>
      <h1 className="mt-2 font-serif text-3xl font-semibold">
        {notFound ? 'We could not find that page' : 'Something went wrong on this page'}
      </h1>
      <p className="mt-3 text-ink-2">
        {notFound
          ? 'The link may be out of date, or the page may have been moved or made private.'
          : 'The problem has been logged. Reloading the page usually helps; if it keeps happening, contact support.'}
      </p>
      <div className="mt-8 flex gap-3">
        <Link to="/" className={buttonClasses('primary')}>
          Go to the homepage
        </Link>
        <Link to="/help" className={buttonClasses('secondary')}>
          Visit the help centre
        </Link>
      </div>
    </main>
  );
}

export function HydrateFallback() {
  return <div className="min-h-dvh bg-paper" aria-busy="true" />;
}
