import { describe, expect, it } from 'vitest';
import {
  availableActions,
  contractMachine,
  externalUrl,
  findTransition,
  formatMoney,
  freelancerBiddingChecklist,
  isEligibleToBid,
  jobDraftSchema,
  jobMachine,
  minorToMajorString,
  parseMajorToMinor,
  proposalMachine,
  safeRedirectPath,
  sanitizeCheck,
} from './test-exports.js';

describe('money (integer minor units, no floating point)', () => {
  it('parses major-unit input exactly', () => {
    expect(parseMajorToMinor('12,500.50', 'INR')).toBe(1_250_050n);
    expect(parseMajorToMinor('0.1', 'INR')).toBe(10n);
    expect(parseMajorToMinor('0.10', 'INR')).toBe(10n);
    expect(parseMajorToMinor('99999999999.99', 'INR')).toBe(9_999_999_999_999n);
  });
  it('rejects malformed or over-precise input', () => {
    for (const bad of ['', 'abc', '1.234', '-5', '1e3', '12..5'])
      expect(parseMajorToMinor(bad, 'INR'), bad).toBeNull();
  });
  it('round-trips and formats', () => {
    expect(minorToMajorString(1_250_050n, 'INR')).toBe('12500.50');
    expect(formatMoney(1_250_000n, 'INR')).toBe('₹12,500');
    expect(formatMoney('10', 'INR')).toBe('₹0.10');
    // 0.1 + 0.2 style errors cannot happen with bigint arithmetic.
    expect(10n + 20n).toBe(30n);
  });
});

describe('state machines', () => {
  it('job: owners cannot reach system-only states', () => {
    const ownerTargets = jobMachine.filter((t) => t.actor === 'owner').map((t) => t.to);
    expect(ownerTargets).not.toContain('AWARDED');
    expect(ownerTargets).not.toContain('COMPLETED');
    expect(findTransition(jobMachine, 'publish', 'CANCELLED')).toBeUndefined();
    expect(findTransition(jobMachine, 'award', 'CLOSED')).toBeUndefined();
    expect(availableActions(jobMachine, 'PUBLISHED', 'owner').sort()).toEqual([
      'cancel',
      'close',
      'pause',
    ]);
  });
  it('proposal: terminal states have no exits', () => {
    for (const s of ['ACCEPTED', 'REJECTED', 'WITHDRAWN'] as const) {
      expect(
        proposalMachine.some((t) => t.from.includes(s)),
        s,
      ).toBe(false);
    }
  });
  it('contract: completion only by the client, cancellation by either party', () => {
    expect(findTransition(contractMachine, 'complete', 'ACTIVE')?.actor).toBe('client');
    expect(findTransition(contractMachine, 'cancel', 'ACTIVE')?.actor).toBe('participant');
    expect(findTransition(contractMachine, 'cancel', 'COMPLETED')).toBeUndefined();
    expect(findTransition(contractMachine, 'accept', 'ACTIVE')).toBeUndefined();
  });
});

describe('freelancer bidding eligibility', () => {
  const complete = {
    headline: 'Senior engineer for web apps',
    bio: 'x'.repeat(160),
    primaryCategoryId: 'c',
    country: 'IN',
    availability: 'FULL_TIME',
    skillCount: 3,
  };
  it('requires every item including a verified email', () => {
    expect(isEligibleToBid(complete, true)).toBe(true);
    expect(isEligibleToBid(complete, false)).toBe(false);
    expect(isEligibleToBid({ ...complete, skillCount: 2 }, true)).toBe(false);
    expect(isEligibleToBid({ ...complete, bio: 'short' }, true)).toBe(false);
    expect(isEligibleToBid(null, true)).toBe(false);
    expect(freelancerBiddingChecklist(null, true).filter((i) => i.met)).toHaveLength(1);
  });
});

describe('schemas', () => {
  it('reject unknown keys (mass assignment)', () => {
    const result = jobDraftSchema.safeParse({ status: 'PUBLISHED' });
    expect(result.success).toBe(false);
  });
  it('external URLs: only http(s), no credentials', () => {
    expect(externalUrl.safeParse('https://github.com/x').success).toBe(true);
    for (const bad of [
      'javascript:alert(1)',
      'https://u:p@x.com',
      'data:text/html,x',
      'http://localhost',
      '//evil.com',
    ]) {
      expect(externalUrl.safeParse(bad).success, bad).toBe(false);
    }
  });
  it('redirect paths must be in-app', () => {
    expect(safeRedirectPath.safeParse('/app/jobs').success).toBe(true);
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)']) {
      expect(safeRedirectPath.safeParse(bad).success, bad).toBe(false);
    }
  });
  it('sanity: helper export present', () => {
    expect(sanitizeCheck).toBe(true);
  });
});
