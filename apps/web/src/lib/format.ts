import { brand, formatMoney, formatMoneyRange, type CurrencyCode } from '@devlance/shared';

export { formatMoney, formatMoneyRange };

const dateFormatter = new Intl.DateTimeFormat(brand.defaults.locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat(brand.defaults.locale, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const relative = new Intl.RelativeTimeFormat(brand.defaults.locale, { numeric: 'auto' });

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return dateFormatter.format(new Date(value));
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return dateTimeFormatter.format(new Date(value));
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

export function timeAgo(value: string | Date | null | undefined): string {
  if (!value) return '';
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

export const LABELS = {
  experienceLevel: { ENTRY: 'Entry level', INTERMEDIATE: 'Intermediate', EXPERT: 'Expert' },
  projectType: { FIXED: 'Fixed price', HOURLY: 'Hourly' },
  duration: {
    LESS_THAN_WEEK: 'Less than a week',
    ONE_TO_FOUR_WEEKS: '1–4 weeks',
    ONE_TO_THREE_MONTHS: '1–3 months',
    THREE_TO_SIX_MONTHS: '3–6 months',
    MORE_THAN_SIX_MONTHS: 'More than 6 months',
  },
  availability: {
    FULL_TIME: 'Full time',
    PART_TIME: 'Part time',
    LIMITED: 'Limited',
    UNAVAILABLE: 'Not available',
  },
  jobStatus: {
    DRAFT: 'Draft',
    PUBLISHED: 'Open',
    PAUSED: 'Paused',
    AWARDED: 'Offer sent',
    IN_PROGRESS: 'In progress',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
    CLOSED: 'Closed',
  },
  proposalStatus: {
    SUBMITTED: 'Submitted',
    UNDER_REVIEW: 'Under review',
    SHORTLISTED: 'Shortlisted',
    ACCEPTED: 'Hired',
    REJECTED: 'Not selected',
    WITHDRAWN: 'Withdrawn',
  },
  contractStatus: {
    PENDING_ACCEPTANCE: 'Awaiting acceptance',
    ACTIVE: 'Active',
    SUBMITTED_FOR_REVIEW: 'Work submitted',
    REVISION_REQUESTED: 'Revision requested',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
  },
  milestoneStatus: {
    PENDING: 'Not started',
    SUBMITTED: 'Submitted',
    REVISION_REQUESTED: 'Revision requested',
    APPROVED: 'Approved',
  },
  companySize: {
    SOLO: 'Individual',
    SMALL: '2–10 people',
    MEDIUM: '11–100 people',
    LARGE: '100+ people',
  },
} as const;

export function budgetLabel(job: {
  projectType: 'FIXED' | 'HOURLY';
  currency: string;
  budgetMinMinor: string | null;
  budgetMaxMinor: string | null;
  hourlyRateMinMinor: string | null;
  hourlyRateMaxMinor: string | null;
}): string {
  const currency = job.currency as CurrencyCode;
  if (job.projectType === 'FIXED')
    return formatMoneyRange(job.budgetMinMinor, job.budgetMaxMinor, currency);
  return `${formatMoneyRange(job.hourlyRateMinMinor, job.hourlyRateMaxMinor, currency)} / hour`;
}

const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
export function countryName(code: string | null | undefined): string {
  if (!code) return '';
  try {
    return COUNTRY_NAMES.of(code) ?? code;
  } catch {
    return code;
  }
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
