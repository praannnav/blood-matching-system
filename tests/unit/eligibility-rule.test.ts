import { describe, it, expect } from 'vitest';
import {
  isDonorEligible,
  calculateNextEligibleDate,
} from '../../src/server/modules/matching/eligibilityRule';

describe('Six-Month Eligibility Rule', () => {
  it('allows donors with no prior donation history', () => {
    const res = isDonorEligible([], new Date('2026-09-21T10:00:00Z'), 6);
    expect(res.isEligible).toBe(true);
    expect(res.lastDonationDate).toBeUndefined();
  });

  it('correctly calculates next eligible date exactly 6 months later', () => {
    const donationDate = new Date('2026-01-10T00:00:00Z');
    const nextDate = calculateNextEligibleDate(donationDate, 6);
    expect(nextDate.toISOString().slice(0, 10)).toBe('2026-07-10');
  });

  it('excludes donor if requestDate is before nextEligibleDate (e.g. 5 months after)', () => {
    const donations = [
      { donationDate: new Date('2026-01-10T00:00:00Z'), status: 'COMPLETED' },
    ];
    // Request date: 15 May 2026 (< 10 July 2026)
    const res = isDonorEligible(donations, new Date('2026-05-15T00:00:00Z'), 6);
    expect(res.isEligible).toBe(false);
    expect(res.nextEligibleDate?.toISOString().slice(0, 10)).toBe('2026-07-10');
  });

  it('allows donor if requestDate is on or after nextEligibleDate', () => {
    const donations = [
      { donationDate: new Date('2026-01-10T00:00:00Z'), status: 'COMPLETED' },
    ];
    // Request date: 11 July 2026
    const res = isDonorEligible(donations, new Date('2026-07-11T00:00:00Z'), 6);
    expect(res.isEligible).toBe(true);
  });

  it('ignores CANCELLED or PENDING donations and looks at latest COMPLETED one', () => {
    const donations = [
      { donationDate: new Date('2026-06-01T00:00:00Z'), status: 'CANCELLED' }, // cancelled 1 month ago
      { donationDate: new Date('2025-01-01T00:00:00Z'), status: 'COMPLETED' }, // completed 1.5 years ago
    ];
    const res = isDonorEligible(donations, new Date('2026-07-01T00:00:00Z'), 6);
    expect(res.isEligible).toBe(true);
    expect(res.lastDonationDate?.toISOString().slice(0, 10)).toBe('2025-01-01');
  });

  it('supports configurable cooldown periods', () => {
    const donations = [
      { donationDate: new Date('2026-01-10T00:00:00Z'), status: 'COMPLETED' },
    ];
    // With 3-month cooldown instead of 6: eligible by April 10
    const res = isDonorEligible(donations, new Date('2026-05-01T00:00:00Z'), 3);
    expect(res.isEligible).toBe(true);
  });
});
