import { describe, it, expect, beforeEach } from 'vitest';
import { InMemoryDonorRepository } from '../../src/server/modules/donors/repository';
import { InMemoryDonationRepository } from '../../src/server/modules/donations/repository';
import { InMemoryMatchRepository } from '../../src/server/modules/matches/repository';
import { InMemoryHospitalRepository } from '../../src/server/modules/hospitals/repository';
import { InMemoryUserRepository } from '../../src/server/modules/auth/repository';
import { InMemoryNotificationRepository } from '../../src/server/modules/notifications/repository';
import { NotificationService } from '../../src/server/modules/notifications/service';
import { runDonorMatchingPipeline } from '../../src/server/modules/matching/pipeline';
import { BloodRequestRecord } from '../../src/server/modules/requests/repository';

describe('Donor Matching Pipeline Integration', () => {
  let donorRepo: InMemoryDonorRepository;
  let donationRepo: InMemoryDonationRepository;
  let matchRepo: InMemoryMatchRepository;
  let hospitalRepo: InMemoryHospitalRepository;
  let userRepo: InMemoryUserRepository;
  let notifRepo: InMemoryNotificationRepository;
  let notifService: NotificationService;

  beforeEach(async () => {
    donorRepo = new InMemoryDonorRepository();
    donationRepo = new InMemoryDonationRepository();
    matchRepo = new InMemoryMatchRepository();
    hospitalRepo = new InMemoryHospitalRepository();
    userRepo = new InMemoryUserRepository();
    notifRepo = new InMemoryNotificationRepository();
    notifService = new NotificationService(notifRepo);

    // Seed hospital at Bengaluru coordinates (12.9716, 77.5946)
    await hospitalRepo.create({
      id: 'hosp-1',
      name: 'City Care Hospital',
      address: 'MG Road, Bengaluru',
      latitude: 12.9716,
      longitude: 77.5946,
      phone: '080-12345678',
      isVerified: true,
      isActive: true,
      createdAt: new Date(),
    });

    // Seed Donor 1: Eligible O+ donor nearby (3 km away)
    await userRepo.create({
      id: 'u-d1',
      email: 'd1@test.com',
      fullName: 'Near Eligible Donor',
      passwordHash: 'hash',
      passwordSalt: 'salt',
      role: 'DONOR',
      phone: '9000000001',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await donorRepo.create({
      id: 'donor-1',
      userId: 'u-d1',
      bloodGroup: 'O+',
      isAvailable: true,
      latitude: 12.9900, // ~2.5 km away
      longitude: 77.6000,
      whatsappNumber: '9000000001',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Seed Donor 2: Ineligible O+ donor (donated 2 months ago -> blocked by 6-month rule!)
    await userRepo.create({
      id: 'u-d2',
      email: 'd2@test.com',
      fullName: 'Recent Donor',
      passwordHash: 'hash',
      passwordSalt: 'salt',
      role: 'DONOR',
      phone: '9000000002',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await donorRepo.create({
      id: 'donor-2',
      userId: 'u-d2',
      bloodGroup: 'O+',
      isAvailable: true,
      latitude: 12.9720,
      longitude: 77.5950,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const twoMonthsAgo = new Date();
    twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
    await donationRepo.create({
      id: 'don-recent',
      donorId: 'donor-2',
      donationDate: twoMonthsAgo,
      bloodGroup: 'O+',
      unitsDonated: 1.0,
      status: 'COMPLETED',
      createdAt: twoMonthsAgo,
    });

    // Seed Donor 3: Compatible O- universal donor further away (~15 km)
    await userRepo.create({
      id: 'u-d3',
      email: 'd3@test.com',
      fullName: 'Far Universal Donor',
      passwordHash: 'hash',
      passwordSalt: 'salt',
      role: 'DONOR',
      phone: '9000000003',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await donorRepo.create({
      id: 'donor-3',
      userId: 'u-d3',
      bloodGroup: 'O-', // Compatible with O+
      isAvailable: true,
      latitude: 13.0800,
      longitude: 77.5500,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Seed Donor 4: Incompatible B+ donor
    await userRepo.create({
      id: 'u-d4',
      email: 'd4@test.com',
      fullName: 'Incompatible Donor',
      passwordHash: 'hash',
      passwordSalt: 'salt',
      role: 'DONOR',
      phone: '9000000004',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await donorRepo.create({
      id: 'donor-4',
      userId: 'u-d4',
      bloodGroup: 'B+',
      isAvailable: true,
      latitude: 12.9716,
      longitude: 77.5946,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it('filters candidates: selects compatible, eligible donors and excludes recent donors (6-month rule)', async () => {
    const request: BloodRequestRecord = {
      id: 'req-test-1',
      requesterId: 'u-patient',
      patientName: 'Secret Patient Name',
      bloodGroup: 'O+',
      componentType: 'WHOLE_BLOOD',
      requiredUnits: 6,
      urgency: 'EMERGENCY',
      hospitalId: 'hosp-1',
      requiredBy: null,
      status: 'DONOR_MATCHING',
      inventoryUnits: 4,
      donorUnitsRequired: 2,
      verifiedBy: 'u-staff',
      verifiedAt: new Date(),
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const matches = await runDonorMatchingPipeline(
      request,
      donorRepo,
      donationRepo,
      matchRepo,
      hospitalRepo,
      userRepo,
      notifService
    );

    // Only donor-1 (near eligible O+) and donor-3 (far universal O-) should be matched.
    // donor-2 excluded because donated 2 months ago (6-month rule).
    // donor-4 excluded because B+ is not compatible with O+.
    expect(matches.length).toBe(2);

    const matchedDonorIds = matches.map(m => m.donorId);
    expect(matchedDonorIds).toContain('donor-1');
    expect(matchedDonorIds).toContain('donor-3');
    expect(matchedDonorIds).not.toContain('donor-2');
    expect(matchedDonorIds).not.toContain('donor-4');

    // Nearest exact match should have higher rankScore
    const match1 = matches.find(m => m.donorId === 'donor-1');
    const match3 = matches.find(m => m.donorId === 'donor-3');
    expect(match1?.rankScore).toBeGreaterThan(match3?.rankScore || 0);

    // Verify privacy: patient name must NEVER appear in notification payloads
    const allNotifs = await notifRepo.listByUserId('u-d1');
    for (const n of allNotifs) {
      expect(n.payload).not.toContain('Secret Patient Name');
      expect(n.payload).toContain('O+');
      expect(n.payload).toContain('City Care Hospital');
    }
  });
});
