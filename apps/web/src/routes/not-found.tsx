import { Link } from 'react-router';
import { seo } from '../lib/seo';
import { buttonClasses } from '../components/ui/button';
import { Logo } from '../components/layout/logo';

export const meta = () => seo({ title: 'Page not found', noindex: true });

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-16">
      <Logo />
      <p className="mt-12 font-mono text-xs text-ink-3">404</p>
      <h1 className="mt-2 font-serif text-3xl font-semibold">We could not find that page</h1>
      <p className="mt-3 text-ink-2">
        The link may be out of date, or the page may have been moved or made private.
      </p>
      <div className="mt-8 flex gap-3">
        <Link to="/" className={buttonClasses('primary')}>
          Go to the homepage
        </Link>
        <Link to="/jobs" className={buttonClasses('secondary')}>
          Browse jobs
        </Link>
      </div>
    </main>
  );
}
