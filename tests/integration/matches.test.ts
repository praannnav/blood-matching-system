import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { matchRouter } from '../../src/server/modules/matches';
import { InMemoryMatchRepository } from '../../src/server/modules/matches/repository';
import { InMemoryRequestRepository } from '../../src/server/modules/requests/repository';
import { InMemoryDonorRepository } from '../../src/server/modules/donors/repository';
import { InMemoryDonationRepository } from '../../src/server/modules/donations/repository';
import { InMemoryInventoryRepository } from '../../src/server/modules/inventory/repository';

describe('Donor Matches & Confirmation Lifecycle Integration', () => {
  let app: any;
  let matchRepo: InMemoryMatchRepository;
  let requestRepo: InMemoryRequestRepository;
  let donorRepo: InMemoryDonorRepository;
  let donationRepo: InMemoryDonationRepository;
  let inventoryRepo: InMemoryInventoryRepository;

  beforeEach(async () => {
    matchRepo = new InMemoryMatchRepository();
    requestRepo = new InMemoryRequestRepository();
    donorRepo = new InMemoryDonorRepository();
    donationRepo = new InMemoryDonationRepository();
    inventoryRepo = new InMemoryInventoryRepository();

    app = new Hono();
    app.use('*', async (c: any, next: any) => {
      const header = c.req.header('X-Test-User');
      if (header) {
        c.set('user', JSON.parse(header));
      }
      await next();
    });

    app.route(
      '/api/matches',
      matchRouter(matchRepo, requestRepo, donorRepo, donationRepo, inventoryRepo)
    );

    // Seed donor profile
    await donorRepo.create({
      id: 'donor-1',
      userId: 'user-donor-1',
      bloodGroup: 'O+',
      isAvailable: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Seed request with shortage = 1
    await requestRepo.create({
      id: 'req-1',
      requesterId: 'patient-1',
      patientName: 'John Doe',
      bloodGroup: 'O+',
      componentType: 'WHOLE_BLOOD',
      requiredUnits: 2,
      urgency: 'EMERGENCY',
      hospitalId: 'hosp-1',
      status: 'DONOR_MATCHING',
      inventoryUnits: 1,
      donorUnitsRequired: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Seed active reservation for the 1 inventory unit
    await inventoryRepo.createOrUpdate({
      id: 'inv-1',
      bloodBankId: 'bank-1',
      bloodGroup: 'O+',
      componentType: 'WHOLE_BLOOD',
      totalUnits: 5,
      reservedUnits: 1,
      lastUpdated: new Date(),
    });
    await inventoryRepo.reserve('inv-1', 'req-1', 1);

    // Seed match
    await matchRepo.create({
      id: 'match-1',
      requestId: 'req-1',
      donorId: 'donor-1',
      distanceKm: 4.2,
      compatibilityScore: 1.0,
      rankScore: 0.88,
      status: 'NOTIFIED',
      createdAt: new Date(),
    });
  });

  it('Donor accepts match and updates status to ACCEPTED', async () => {
    const res = await app.request('/api/matches/match-1/respond', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'user-donor-1', role: 'DONOR' }),
      },
      body: JSON.stringify({ action: 'ACCEPT' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.status).toBe('ACCEPTED');
    expect(body.respondedAt).toBeDefined();
  });

  it('Prevents another donor from responding to this match', async () => {
    const res = await app.request('/api/matches/match-1/respond', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'impostor-user', role: 'DONOR' }),
      },
      body: JSON.stringify({ action: 'ACCEPT' }),
    });

    expect(res.status).toBe(403);
  });

  it('Hospital confirms completed donation: updates match, records donation history, consumes inventory, and completes request', async () => {
    const res = await app.request('/api/matches/match-1/confirm', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'staff-1', role: 'HOSPITAL_STAFF' }),
      },
      body: JSON.stringify({
        matchId: 'match-1',
        unitsDonated: 1.0,
        notes: 'Smooth transfusion, donor in good health',
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.match.status).toBe('DONATED');
    expect(body.requestStatus).toBe('FULFILLED');
    expect(body.remainingShortage).toBe(0);

    // Verify donation record is stored in database
    const history = await donationRepo.findByDonorId('donor-1');
    expect(history.length).toBe(1);
    expect(history[0].status).toBe('COMPLETED');
    expect(history[0].requestId).toBe('req-1');

    // Verify inventory reservation was consumed
    const reservations = await inventoryRepo.getReservationsByRequestId('req-1');
    expect(reservations[0].status).toBe('CONSUMED');
  });
});
