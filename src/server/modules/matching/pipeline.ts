import { DonorRepository } from '../donors/repository';
import { DonationRepository } from '../donations/repository';
import { MatchRepository } from '../matches/repository';
import { HospitalRepository } from '../hospitals/repository';
import { UserRepository } from '../auth/repository';
import { NotificationService } from '../notifications/service';
import { BloodRequestRecord } from '../requests/repository';
import { getCompatibleDonorGroups, getCompatibilityScore } from './compatibilityMatrix';
import { isDonorEligible } from './eligibilityRule';
import { haversineDistanceKm } from './geo';
import { computeDonorRankScore, DonorCandidate, DEFAULT_RANKING_WEIGHTS } from './ranker';
import { BloodGroup } from '../../../shared/schemas/request';

export interface MatchingPipelineOptions {
  maxRadiusKm?: number;
  maxCandidates?: number;
  cooldownMonths?: number;
}

export async function runDonorMatchingPipeline(
  request: BloodRequestRecord,
  donorRepo: DonorRepository,
  donationRepo: DonationRepository,
  matchRepo: MatchRepository,
  hospitalRepo: HospitalRepository,
  userRepo: UserRepository,
  notificationService?: NotificationService,
  options: MatchingPipelineOptions = {}
) {
  const maxRadiusKm = options.maxRadiusKm ?? 50;
  const maxCandidates = options.maxCandidates ?? 10;
  const cooldownMonths = options.cooldownMonths ?? 6;

  // 1. Get hospital location
  const hospital = await hospitalRepo.findById(request.hospitalId);
  const hospLat = hospital?.latitude ?? 12.9716;
  const hospLon = hospital?.longitude ?? 77.5946;

  // 2. Identify compatible blood groups
  const compatibleGroups = getCompatibleDonorGroups(request.bloodGroup as BloodGroup);

  // 3. Find available donors matching compatible groups
  const candidateDonors = await donorRepo.findAvailableByBloodGroups(compatibleGroups);

  const scoredCandidates: Array<{
    donor: typeof candidateDonors[0];
    distanceKm: number;
    compatibilityScore: number;
    rankScore: number;
  }> = [];

  // 4. Filter by 6-month eligibility & location distance
  for (const donor of candidateDonors) {
    // Check 6-month eligibility against full donation history
    const history = await donationRepo.findByDonorId(donor.id);
    const eligibility = isDonorEligible(history, new Date(request.createdAt), cooldownMonths);
    if (!eligibility.isEligible) {
      continue; // Excluded by 6-month rule
    }

    // Distance calculation
    const dLat = donor.latitude ?? hospLat;
    const dLon = donor.longitude ?? hospLon;
    const distanceKm = haversineDistanceKm(hospLat, hospLon, dLat, dLon);

    if (distanceKm > maxRadiusKm) {
      continue; // Outside search radius
    }

    const compScore = getCompatibilityScore(request.bloodGroup as BloodGroup, donor.bloodGroup as BloodGroup);

    const candidateData: DonorCandidate = {
      donorId: donor.id,
      distanceKm,
      compatibilityScore: compScore,
      isAvailable: donor.isAvailable,
      responseHistoryScore: donor.responseHistoryScore,
    };

    const rankScore = computeDonorRankScore(candidateData, maxRadiusKm, DEFAULT_RANKING_WEIGHTS);

    scoredCandidates.push({
      donor,
      distanceKm,
      compatibilityScore: compScore,
      rankScore,
    });
  }

  // 5. Rank candidates in descending order
  scoredCandidates.sort((a, b) => b.rankScore - a.rankScore);

  // Take top N candidates needed for the shortage
  const topCandidates = scoredCandidates.slice(0, maxCandidates);

  // 6. Create match records
  const createdMatches = [];
  for (const c of topCandidates) {
    const match = await matchRepo.create({
      id: crypto.randomUUID(),
      requestId: request.id,
      donorId: c.donor.id,
      distanceKm: c.distanceKm,
      compatibilityScore: c.compatibilityScore,
      rankScore: c.rankScore,
      status: 'NOTIFIED',
      notifiedAt: new Date(),
      createdAt: new Date(),
    });
    createdMatches.push(match);

    // 7. Dispatch notifications (safe PII)
    if (notificationService) {
      const donorUser = await userRepo.findById(c.donor.userId);
      await notificationService.dispatchDonorAlert(
        c.donor.userId,
        match.id,
        request.id,
        {
          matchId: match.id,
          requestId: request.id,
          bloodGroup: request.bloodGroup,
          hospitalName: hospital?.name || 'Emergency Hospital',
          distanceKm: c.distanceKm,
          urgency: request.urgency,
        },
        c.donor.pushSubscription,
        c.donor.whatsappNumber,
        donorUser?.email
      );
    }
  }

  return createdMatches;
}
