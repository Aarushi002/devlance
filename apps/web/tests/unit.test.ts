import { describe, expect, it } from 'vitest';
import { safeRedirect } from '../src/routes/auth/auth-layout';
import { budgetLabel, countryName, initials } from '../src/lib/format';

describe('post-login redirects (open-redirect protection)', () => {
  it('keeps in-app paths', () => {
    expect(safeRedirect('/app/contracts')).toBe('/app/contracts');
    expect(safeRedirect('/jobs?q=react')).toBe('/jobs?q=react');
  });

  it('rejects external, protocol-relative and malformed destinations', () => {
    for (const bad of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '',
      null,
    ]) {
      expect(safeRedirect(bad)).toBe('/app');
    }
  });
});

describe('display formatting', () => {
  it('formats fixed and hourly budgets from minor units', () => {
    const base = {
      currency: 'INR',
      hourlyRateMinMinor: null,
      hourlyRateMaxMinor: null,
      budgetMinMinor: null,
      budgetMaxMinor: null,
    };
    expect(
      budgetLabel({
        ...base,
        projectType: 'FIXED',
        budgetMinMinor: '5000000',
        budgetMaxMinor: '8000000',
      }),
    ).toBe('₹50,000 – ₹80,000');
    expect(budgetLabel({ ...base, projectType: 'HOURLY', hourlyRateMaxMinor: '150000' })).toBe(
      '₹1,500 / hour',
    );
  });

  it('derives initials and country names safely', () => {
    expect(initials('Ananya Rao')).toBe('AR');
    expect(initials('  single  ')).toBe('S');
    expect(countryName('IN')).toBe('India');
    expect(countryName(null)).toBe('');
  });
});
