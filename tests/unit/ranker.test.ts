import { describe, it, expect } from 'vitest';
import { haversineDistanceKm } from '../../src/server/modules/matching/geo';
import { computeDonorRankScore, DonorCandidate } from '../../src/server/modules/matching/ranker';

describe('Haversine Distance & Donor Ranker', () => {
  it('calculates 0 distance for identical coordinates', () => {
    const dist = haversineDistanceKm(12.9716, 77.5946, 12.9716, 77.5946);
    expect(dist).toBe(0);
  });

  it('calculates accurate distance between known locations', () => {
    // Distance between Bengaluru (12.9716, 77.5946) and Mysuru (12.2958, 76.6394) is ~128-132 km
    const dist = haversineDistanceKm(12.9716, 77.5946, 12.2958, 76.6394);
    expect(dist).toBeGreaterThan(125);
    expect(dist).toBeLessThan(140);
  });

  it('ranks closer and available donors higher', () => {
    const closeAvailableDonor: DonorCandidate = {
      donorId: 'd1',
      distanceKm: 2.5,
      compatibilityScore: 1.0,
      isAvailable: true,
      responseHistoryScore: 0.9,
    };

    const distantUnavailableDonor: DonorCandidate = {
      donorId: 'd2',
      distanceKm: 45.0,
      compatibilityScore: 0.85,
      isAvailable: false,
      responseHistoryScore: 0.3,
    };

    const score1 = computeDonorRankScore(closeAvailableDonor);
    const score2 = computeDonorRankScore(distantUnavailableDonor);

    expect(score1).toBeGreaterThan(score2);
    expect(score1).toBeGreaterThan(0.8);
    expect(score2).toBeLessThan(0.4);
  });

  it('prioritizes exact compatibility when distance and availability are equal', () => {
    const exactDonor: DonorCandidate = {
      donorId: 'd1',
      distanceKm: 5,
      compatibilityScore: 1.0,
      isAvailable: true,
      responseHistoryScore: 0.8,
    };

    const altDonor: DonorCandidate = {
      donorId: 'd2',
      distanceKm: 5,
      compatibilityScore: 0.85,
      isAvailable: true,
      responseHistoryScore: 0.8,
    };

    expect(computeDonorRankScore(exactDonor)).toBeGreaterThan(computeDonorRankScore(altDonor));
  });
});
