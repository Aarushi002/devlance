import { z } from 'zod';
import { SUPPORTED_CURRENCIES, isMinorString } from '../money.js';

/**
 * Shared primitives. All object schemas built from these use `z.strictObject` so unknown keys
 * (e.g. `role`, `status`, `clientId`) are rejected rather than silently accepted — the main
 * defence against mass assignment.
 */
export const idSchema = z.uuid({ message: 'Invalid identifier' });

export const idParams = z.strictObject({ id: idSchema });

// These patterns deliberately match control characters in order to strip them from user input.
// eslint-disable-next-line no-control-regex
const ALL_CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_EXCEPT_TAB_NEWLINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Single-line text: trimmed, control characters removed. */
export const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((s) => s.replace(ALL_CONTROL_CHARS, ''))
    .pipe(z.string().min(min).max(max));

/** Multi-line text: keeps newlines/tabs, strips other control characters, normalises CRLF. */
export const longText = (min: number, max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS_EXCEPT_TAB_NEWLINE, ''))
    .pipe(z.string().trim().min(min).max(max));

/**
 * External link supplied by a user (portfolio, website, GitHub). Only http(s), no embedded
 * credentials, bounded length. The server never fetches these URLs (SSRF), they are only
 * rendered as links.
 */
export const externalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        (url.protocol === 'https:' || url.protocol === 'http:') &&
        url.username === '' &&
        url.password === '' &&
        url.hostname.includes('.')
      );
    } catch {
      return false;
    }
  }, 'Enter a full http:// or https:// link');

export const optionalExternalUrl = z.union([
  externalUrl,
  z.literal('').transform(() => null),
  z.null(),
]);

export const currencySchema = z.enum(SUPPORTED_CURRENCIES);

/** Minor-unit amount transported as a decimal string (bigint-safe). */
export const minorAmount = z
  .string()
  .refine(isMinorString, 'Invalid amount')
  .refine((v) => BigInt(v) <= 10_000_000_000_00n, 'Amount is too large');

export const countryCode = z.string().regex(/^[A-Z]{2}$/, 'Use a two-letter country code');

export const paginationQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const cursorQuery = z.strictObject({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

/** Relative in-app path for post-login redirects; rejects protocol-relative and absolute URLs. */
export const safeRedirectPath = z
  .string()
  .max(300)
  .refine((p) => p.startsWith('/') && !p.startsWith('//') && !p.includes('\\'), 'Invalid redirect');
