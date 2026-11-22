export interface RankingWeights {
  distance: number;       // default 0.40
  compatibility: number;  // default 0.25
  availability: number;   // default 0.20
  responseHistory: number;// default 0.15
}

export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  distance: 0.40,
  compatibility: 0.25,
  availability: 0.20,
  responseHistory: 0.15,
};

export interface DonorCandidate {
  donorId: string;
  distanceKm: number;
  compatibilityScore: number; // 1.0 = exact, 0.85 = compatible alternative
  isAvailable: boolean;
  responseHistoryScore: number; // 0.0 to 1.0
}

/**
 * Normalizes and computes a composite ranking score between 0 and 1.
 * Higher score = higher priority candidate.
 */
export function computeDonorRankScore(
  candidate: DonorCandidate,
  maxSearchRadiusKm = 50,
  weights: RankingWeights = DEFAULT_RANKING_WEIGHTS
): number {
  // Distance score: closer is better. 0 km = 1.0, maxSearchRadiusKm = 0.0
  const distClamped = Math.min(candidate.distanceKm, maxSearchRadiusKm);
  const distanceScore = Math.max(0, 1 - distClamped / maxSearchRadiusKm);

  // Availability: boolean 1 or 0
  const availabilityScore = candidate.isAvailable ? 1.0 : 0.0;

  // Compatibility: 1.0 (exact) or 0.85 (alternative)
  const compScore = Math.max(0, Math.min(1.0, candidate.compatibilityScore));

  // Response history: 0..1
  const historyScore = Math.max(0, Math.min(1.0, candidate.responseHistoryScore));

  const totalScore =
    distanceScore * weights.distance +
    compScore * weights.compatibility +
    availabilityScore * weights.availability +
    historyScore * weights.responseHistory;

  return Math.round(totalScore * 10000) / 10000;
}
