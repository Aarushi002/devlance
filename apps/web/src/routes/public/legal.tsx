import { Link, useParams } from 'react-router';
import { LEGAL_DOCS, LEGAL_LAST_UPDATED } from '../../content/legal';
import { seo } from '../../lib/seo';
import { EditorialPage } from '../../components/layout/page';
import { Alert } from '../../components/ui/feedback';
import { cn } from '../../lib/cn';

export const meta = ({ params }: { params: { doc?: string } }) => {
  const doc = LEGAL_DOCS.find((d) => d.slug === params.doc);
  return seo({
    title: doc?.title ?? 'Policies',
    description: doc?.summary,
    path: `/legal/${params.doc ?? ''}`,
  });
};

export default function Legal() {
  const { doc: slug } = useParams();
  const doc = LEGAL_DOCS.find((d) => d.slug === slug);
  if (!doc) {
    return (
      <EditorialPage title="Policy not found">
        <p className="text-ink-2">
          See the list of{' '}
          <Link to="/legal/terms" className="text-pine underline">
            policies
          </Link>
          .
        </p>
      </EditorialPage>
    );
  }
  return (
    <EditorialPage
      eyebrow="Policies"
      title={doc.title}
      intro={doc.summary}
      aside={
        <nav aria-label="Policies">
          <ul className="space-y-1 text-sm">
            {LEGAL_DOCS.map((d) => (
              <li key={d.slug}>
                <Link
                  to={`/legal/${d.slug}`}
                  aria-current={d.slug === doc.slug ? 'page' : undefined}
                  className={cn(
                    'block rounded-sm px-2 py-1.5 hover:bg-surface',
                    d.slug === doc.slug ? 'bg-surface font-medium text-ink' : 'text-ink-2',
                  )}
                >
                  {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      }
    >
      <Alert tone="warning" title="Draft — not yet legally reviewed">
        This document is a draft prepared for the platform owner. It must be reviewed by the owner
        and qualified legal counsel before it is relied upon or published in production.
      </Alert>
      <p className="mt-6 text-xs text-ink-3">Last updated: {LEGAL_LAST_UPDATED}</p>
      <div className="prose-ledger">
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            {s.body.map((p) => (
              <p key={p.slice(0, 40)}>{p}</p>
            ))}
          </section>
        ))}
      </div>
    </EditorialPage>
  );
}
