import type { ReactNode } from 'react';

/** Editorial page frame for marketing, help and legal content. */
export function EditorialPage({
  eyebrow,
  title,
  intro,
  children,
  aside,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[var(--container-page)] px-4 py-12 sm:px-6 lg:py-16">
      <header className="max-w-3xl border-b border-line pb-8">
        {eyebrow ? (
          <p className="font-mono text-xs uppercase tracking-wider text-pine">{eyebrow}</p>
        ) : null}
        <h1 className="mt-3 font-serif text-3xl font-semibold leading-tight">{title}</h1>
        {intro ? <div className="mt-4 text-md leading-relaxed text-ink-2">{intro}</div> : null}
      </header>
      <div className={aside ? 'mt-10 grid gap-12 lg:grid-cols-[1fr_16rem]' : 'mt-10'}>
        <div className="min-w-0">{children}</div>
        {aside ? <aside className="lg:sticky lg:top-24 lg:self-start">{aside}</aside> : null}
      </div>
    </div>
  );
}
