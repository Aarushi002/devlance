import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, ChevronRight as Crumb } from 'lucide-react';
import { Tabs as RTabs } from 'radix-ui';
import { apiUrl } from '../../lib/api';
import { cn } from '../../lib/cn';
import { initials } from '../../lib/format';

/** Status chip. Colour is never the only signal: the label text always states the status. */
type StatusTone = 'neutral' | 'pine' | 'ochre' | 'success' | 'warning' | 'danger' | 'info';
const statusTones: Record<StatusTone, string> = {
  neutral: 'bg-sunken text-ink-2 border-line',
  pine: 'bg-pine-soft text-pine-ink border-pine/20',
  ochre: 'bg-ochre-soft text-ochre-ink border-ochre/25',
  success: 'bg-success-soft text-success border-success/20',
  warning: 'bg-warning-soft text-warning border-warning/20',
  danger: 'bg-danger-soft text-danger border-danger/20',
  info: 'bg-info-soft text-info border-info/20',
};

export function Status({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-sm border px-2 text-2xs font-medium whitespace-nowrap',
        statusTones[tone],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {children}
    </span>
  );
}

/** Technical skill label: monospace, quiet, rectangular (not a pill). */
export function SkillTag({ children, to }: { children: ReactNode; to?: string }) {
  const cls =
    'inline-flex h-6 items-center rounded-xs border border-line bg-paper px-1.5 font-mono text-2xs text-ink-2';
  return to ? (
    <Link to={to} className={cn(cls, 'hover:border-line-strong hover:text-ink')}>
      {children}
    </Link>
  ) : (
    <span className={cls}>{children}</span>
  );
}

export function Avatar({
  name,
  src,
  size = 36,
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) };
  return src ? (
    <img
      src={src.startsWith('/api/') ? apiUrl(src) : src}
      alt=""
      width={size}
      height={size}
      style={style}
      className={cn('shrink-0 rounded-sm border border-line object-cover', className)}
      loading="lazy"
    />
  ) : (
    <span
      aria-hidden="true"
      style={style}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-sm border border-pine/15 bg-pine-soft font-semibold text-pine-ink',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-ink-3">
        {items.map((item, i) => (
          <li key={`${item.label}-${i}`} className="flex items-center gap-1">
            {item.to ? (
              <Link to={item.to} className="hover:text-ink hover:underline">
                {item.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-ink-2">
                {item.label}
              </span>
            )}
            {i < items.length - 1 ? <Crumb className="size-3" aria-hidden="true" /> : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-4 pt-4 text-sm">
      <p className="tabular text-ink-3">
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="inline-flex h-8 items-center gap-1 rounded-sm border border-line bg-surface px-2.5 hover:bg-sunken disabled:opacity-50"
        >
          <ChevronLeft className="size-4" aria-hidden="true" /> Previous
        </button>
        <span className="tabular px-2 text-ink-3" aria-live="polite">
          Page {page} of {pages}
        </span>
        <button
          type="button"
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          className="inline-flex h-8 items-center gap-1 rounded-sm border border-line bg-surface px-2.5 hover:bg-sunken disabled:opacity-50"
        >
          Next <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

/** Responsive data table: a real table on wide screens, stacked rows on narrow ones. */
export function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
}: {
  columns: {
    header: string;
    cell: (row: T) => ReactNode;
    className?: string;
    hideOnMobile?: boolean;
  }[];
  rows: T[];
  rowKey: (row: T) => string;
  caption: string;
  empty?: ReactNode;
}) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="hidden bg-paper md:table-header-group">
          <tr>
            {columns.map((c) => (
              <th
                key={c.header}
                scope="col"
                className={cn(
                  'border-b border-line px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-wide text-ink-3',
                  c.className,
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="block px-4 py-3 hover:bg-paper/70 md:table-row md:p-0">
              {columns.map((c, i) => (
                <td
                  key={c.header}
                  className={cn(
                    'block py-0.5 align-top md:table-cell md:px-4 md:py-3',
                    c.hideOnMobile && 'hidden md:table-cell',
                    c.className,
                  )}
                >
                  {i > 0 ? (
                    <span className="mr-2 text-2xs font-medium uppercase tracking-wide text-ink-3 md:hidden">
                      {c.header}
                    </span>
                  ) : null}
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Tabs({
  value,
  onValueChange,
  tabs,
  label,
}: {
  value: string;
  onValueChange: (v: string) => void;
  tabs: { value: string; label: string; count?: number }[];
  label: string;
}) {
  return (
    <RTabs.Root value={value} onValueChange={onValueChange}>
      <RTabs.List aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => (
          <RTabs.Trigger
            key={t.value}
            value={t.value}
            className="-mb-px inline-flex h-10 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm text-ink-3 hover:text-ink data-[state=active]:border-pine data-[state=active]:font-medium data-[state=active]:text-ink"
          >
            {t.label}
            {t.count !== undefined ? (
              <span className="tabular rounded-xs bg-sunken px-1.5 text-2xs text-ink-2">
                {t.count}
              </span>
            ) : null}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
    </RTabs.Root>
  );
}

/** Page heading used across the app and admin. */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: { label: string; to?: string }[];
}) {
  return (
    <header className="mb-6 flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {breadcrumbs ? (
          <div className="mb-2">
            <Breadcrumbs items={breadcrumbs} />
          </div>
        ) : null}
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description ? <div className="mt-1 text-sm text-ink-3">{description}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

/** Small labelled metric used in dashboards (real numbers only; no decorative charts). */
export function Metric({
  label,
  value,
  hint,
  to,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  to?: string;
}) {
  const body = (
    <>
      <p className="text-2xs font-medium uppercase tracking-wide text-ink-3">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink-3">{hint}</p> : null}
    </>
  );
  return to ? (
    <Link to={to} className="block px-5 py-4 hover:bg-paper">
      {body}
    </Link>
  ) : (
    <div className="px-5 py-4">{body}</div>
  );
}

export function MetricStrip({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-md border border-line bg-surface sm:grid-cols-4 sm:divide-y-0">
      {children}
    </div>
  );
}

/** Section within a page: title row + bordered body. */
export function Section({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-md border border-line bg-surface', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {action}
      </div>
      <div>{children}</div>
    </section>
  );
}

export function DefinitionList({ items }: { items: { term: string; value: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-line">
      {items.map((item) => (
        <div
          key={item.term}
          className="grid grid-cols-[minmax(0,10rem)_1fr] gap-4 px-5 py-2.5 text-sm"
        >
          <dt className="text-ink-3">{item.term}</dt>
          <dd className="min-w-0 text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
