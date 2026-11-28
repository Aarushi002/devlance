/**
 * Money is always an integer number of minor units (paise for INR) paired with an ISO 4217 code.
 * Over the wire amounts are decimal strings so they survive JSON without float conversion;
 * in memory they are `bigint`. Floating-point arithmetic is never used for money.
 */
export const SUPPORTED_CURRENCIES = ['INR', 'USD', 'GBP', 'EUR'] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

/** Minor units per major unit. All supported currencies currently use 2 decimal places. */
const MINOR_DIGITS: Record<CurrencyCode, number> = { INR: 2, USD: 2, GBP: 2, EUR: 2 };

export interface Money {
  amountMinor: string;
  currency: CurrencyCode;
}

const MINOR_STRING = /^(0|[1-9]\d{0,15})$/;

export function isMinorString(value: string): boolean {
  return MINOR_STRING.test(value);
}

/**
 * Parse a user-entered major-unit amount such as "12,500.50" into minor units without using
 * floating point. Returns null for malformed input or more decimals than the currency allows.
 */
export function parseMajorToMinor(input: string, currency: CurrencyCode): bigint | null {
  const digits = MINOR_DIGITS[currency];
  const cleaned = input.replace(/[,\s_]/g, '');
  const match = /^(\d{1,13})(?:\.(\d+))?$/.exec(cleaned);
  if (!match) return null;
  const whole = match[1] ?? '0';
  const fraction = match[2] ?? '';
  if (fraction.length > digits) return null;
  return BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, '0') || '0');
}

/** Convert minor units to a plain major-unit string, e.g. 1250050n → "12500.50". */
export function minorToMajorString(minor: bigint, currency: CurrencyCode): string {
  const digits = MINOR_DIGITS[currency];
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const base = 10n ** BigInt(digits);
  const whole = abs / base;
  const fraction = (abs % base).toString().padStart(digits, '0');
  return `${negative ? '-' : ''}${whole.toString()}${digits > 0 ? `.${fraction}` : ''}`;
}

/**
 * Format for display. Intl.NumberFormat accepts a decimal string (no float rounding) on modern
 * runtimes; whole amounts are shown without decimals.
 */
export function formatMoney(
  minor: bigint | string,
  currency: CurrencyCode,
  locale = 'en-IN',
): string {
  const value = typeof minor === 'string' ? BigInt(minor) : minor;
  const digits = MINOR_DIGITS[currency];
  const isWhole = value % 10n ** BigInt(digits) === 0n;
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: isWhole ? 0 : digits,
    maximumFractionDigits: digits,
  });
  // `format` accepts numeric strings (ES2023 Intl.NumberFormat v3), avoiding float conversion.
  return formatter.format(minorToMajorString(value, currency) as Intl.StringNumericLiteral);
}

export function formatMoneyRange(
  minMinor: string | null,
  maxMinor: string | null,
  currency: CurrencyCode,
  locale = 'en-IN',
): string {
  if (minMinor && maxMinor && minMinor !== maxMinor) {
    return `${formatMoney(minMinor, currency, locale)} – ${formatMoney(maxMinor, currency, locale)}`;
  }
  const single = maxMinor ?? minMinor;
  return single ? formatMoney(single, currency, locale) : 'Budget not specified';
}
