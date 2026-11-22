import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { requestRouter } from '../../src/server/modules/requests';
import { InMemoryRequestRepository } from '../../src/server/modules/requests/repository';
import { InMemoryInventoryRepository } from '../../src/server/modules/inventory/repository';
import { InMemoryDonorRepository } from '../../src/server/modules/donors/repository';
import { InMemoryDonationRepository } from '../../src/server/modules/donations/repository';
import { InMemoryMatchRepository } from '../../src/server/modules/matches/repository';
import { InMemoryHospitalRepository } from '../../src/server/modules/hospitals/repository';
import { InMemoryBloodBankRepository } from '../../src/server/modules/blood-banks/repository';
import { InMemoryUserRepository } from '../../src/server/modules/auth/repository';

describe('Blood Requests End-to-End API Integration', () => {
  let app: any;
  let requestRepo: InMemoryRequestRepository;
  let inventoryRepo: InMemoryInventoryRepository;
  let donorRepo: InMemoryDonorRepository;
  let donationRepo: InMemoryDonationRepository;
  let matchRepo: InMemoryMatchRepository;
  let hospitalRepo: InMemoryHospitalRepository;
  let bloodBankRepo: InMemoryBloodBankRepository;
  let userRepo: InMemoryUserRepository;

  beforeEach(async () => {
    requestRepo = new InMemoryRequestRepository();
    inventoryRepo = new InMemoryInventoryRepository();
    donorRepo = new InMemoryDonorRepository();
    donationRepo = new InMemoryDonationRepository();
    matchRepo = new InMemoryMatchRepository();
    hospitalRepo = new InMemoryHospitalRepository();
    bloodBankRepo = new InMemoryBloodBankRepository();
    userRepo = new InMemoryUserRepository();

    app = new Hono();
    app.use('*', async (c: any, next: any) => {
      const header = c.req.header('X-Test-User');
      if (header) {
        c.set('user', JSON.parse(header));
      }
      await next();
    });

    app.route(
      '/api/requests',
      requestRouter(
        requestRepo,
        inventoryRepo,
        donorRepo,
        donationRepo,
        matchRepo,
        hospitalRepo,
        bloodBankRepo,
        userRepo
      )
    );

    // Seed hospital
    await hospitalRepo.create({
      id: 'hosp-100',
      name: 'Memorial Emergency Center',
      address: '123 Health Ave',
      latitude: 12.9716,
      longitude: 77.5946,
      phone: '080-99999999',
      isVerified: true,
      isActive: true,
      createdAt: new Date(),
    });

    // Seed blood bank affiliated with hospital
    await bloodBankRepo.create({
      id: 'bank-100',
      name: 'Memorial Blood Bank',
      hospitalId: 'hosp-100',
      address: '123 Health Ave, Wing B',
      latitude: 12.9716,
      longitude: 77.5946,
      phone: '080-88888888',
      isVerified: true,
      isActive: true,
      createdAt: new Date(),
    });

    // Seed inventory: 4 units of O+
    await inventoryRepo.createOrUpdate({
      id: 'inv-100',
      bloodBankId: 'bank-100',
      bloodGroup: 'O+',
      componentType: 'WHOLE_BLOOD',
      totalUnits: 4,
      reservedUnits: 0,
      lastUpdated: new Date(),
    });
  });

  it('Patient creates blood request -> initial status is PENDING', async () => {
    const res = await app.request('/api/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'patient-1', role: 'PATIENT' }),
      },
      body: JSON.stringify({
        patientName: 'Alex Doe',
        bloodGroup: 'O+',
        componentType: 'WHOLE_BLOOD',
        requiredUnits: 6,
        urgency: 'EMERGENCY',
        hospitalId: 'hosp-100',
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json() as any;
    expect(body.requestId).toBeDefined();
    expect(body.status).toBe('PENDING');
    expect(body.requiredUnits).toBe(6);
  });

  it('Hospital verification executes Section 5.4: Reserves 4 from blood bank, shortage = 2', async () => {
    // 1. Create request
    const createRes = await app.request('/api/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'patient-1', role: 'PATIENT' }),
      },
      body: JSON.stringify({
        bloodGroup: 'O+',
        componentType: 'WHOLE_BLOOD',
        requiredUnits: 6,
        urgency: 'EMERGENCY',
        hospitalId: 'hosp-100',
      }),
    });
    const req = await createRes.json() as any;

    // 2. Hospital verifies
    const verifyRes = await app.request(`/api/requests/${req.requestId}/verify`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'staff-1', role: 'HOSPITAL_STAFF' }),
      },
      body: JSON.stringify({ bloodBankId: 'bank-100' }),
    });

    expect(verifyRes.status).toBe(200);
    const verifyData = await verifyRes.json() as any;
    expect(verifyData.status).toBe('PARTIALLY_FULFILLED');
    expect(verifyData.inventoryUnits).toBe(4);
    expect(verifyData.donorUnitsRequired).toBe(2);

    // Verify inventory reservedUnits is 4
    const inv = await inventoryRepo.findById('inv-100');
    expect(inv?.reservedUnits).toBe(4);
  });

  it('Prevents a student/patient from accessing another patient private request data', async () => {
    const createRes = await app.request('/api/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'patient-alice', role: 'PATIENT' }),
      },
      body: JSON.stringify({
        patientName: 'Alice Secret',
        bloodGroup: 'A+',
        componentType: 'WHOLE_BLOOD',
        requiredUnits: 2,
        urgency: 'ROUTINE',
        hospitalId: 'hosp-100',
      }),
    });
    const req = await createRes.json() as any;

    // Bob attempts to read Alice's request
    const bobRes = await app.request(`/api/requests/${req.requestId}`, {
      method: 'GET',
      headers: {
        'X-Test-User': JSON.stringify({ id: 'patient-bob', role: 'PATIENT' }),
      },
    });

    expect(bobRes.status).toBe(403);
    const err = await bobRes.json() as any;
    expect(err.error).toContain('Access denied');
  });

  it('Cancelling request releases all active inventory reservations', async () => {
    // Create and verify (reserving 4 units with 2 units shortage -> PARTIALLY_FULFILLED)
    const createRes = await app.request('/api/requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Test-User': JSON.stringify({ id: 'patient-1', role: 'PATIENT' }),
      },
      body: JSON.stringify({
        bloodGroup: 'O+',
        componentType: 'WHOLE_BLOOD',
        requiredUnits: 6,
        urgency: 'EMERGENCY',
        hospitalId: 'hosp-100',
      }),
    });
    const req = await createRes.json() as any;

    await app.request(`/api/requests/${req.requestId}/verify`, {
      method: 'PATCH',
      headers: {
        'X-Test-User': JSON.stringify({ id: 'staff-1', role: 'HOSPITAL_STAFF' }),
      },
    });

    const invBefore = await inventoryRepo.findById('inv-100');
    expect(invBefore?.reservedUnits).toBe(4);

    // Patient cancels
    const cancelRes = await app.request(`/api/requests/${req.requestId}/cancel`, {
      method: 'PATCH',
      headers: {
        'X-Test-User': JSON.stringify({ id: 'patient-1', role: 'PATIENT' }),
      },
    });

    expect(cancelRes.status).toBe(200);

    // Inventory reservation must be released!
    const invAfter = await inventoryRepo.findById('inv-100');
    expect(invAfter?.reservedUnits).toBe(0);
  });
});
