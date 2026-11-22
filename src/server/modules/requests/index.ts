import { Hono } from 'hono';
import { RequestRepository } from './repository';
import { InventoryRepository } from '../inventory/repository';
import { DonorRepository } from '../donors/repository';
import { DonationRepository } from '../donations/repository';
import { MatchRepository } from '../matches/repository';
import { HospitalRepository } from '../hospitals/repository';
import { BloodBankRepository } from '../blood-banks/repository';
import { UserRepository } from '../auth/repository';
import { NotificationService } from '../notifications/service';
import { CreateBloodRequestSchema, VerifyBloodRequestSchema } from '../../../shared/schemas/request';
import { calculateAndReserveInventory } from '../inventory/service';
import { runDonorMatchingPipeline } from '../matching/pipeline';
import { JwtPayload } from '../../utils/crypto';

export function requestRouter(
  requestRepo: RequestRepository,
  inventoryRepo: InventoryRepository,
  donorRepo: DonorRepository,
  donationRepo: DonationRepository,
  matchRepo: MatchRepository,
  hospitalRepo: HospitalRepository,
  bloodBankRepo: BloodBankRepository,
  userRepo: UserRepository,
  notificationService?: NotificationService
) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // POST /api/requests - Create blood emergency request
  router.post('/', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required' }, 401);

    const body = await c.req.json();
    const parsed = CreateBloodRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const { patientName, bloodGroup, componentType, requiredUnits, urgency, hospitalId, requiredBy, notes } = parsed.data;

    const hospital = await hospitalRepo.findById(hospitalId);
    if (!hospital || !hospital.isActive) {
      return c.json({ error: 'Selected hospital is invalid or inactive' }, 400);
    }

    const requestId = crypto.randomUUID();
    const newReq = await requestRepo.create({
      id: requestId,
      requesterId: user.id,
      patientName: patientName || null,
      bloodGroup,
      componentType,
      requiredUnits,
      urgency,
      hospitalId,
      requiredBy: requiredBy ? new Date(requiredBy) : null,
      status: 'PENDING',
      inventoryUnits: 0,
      donorUnitsRequired: requiredUnits,
      notes: notes || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    return c.json({
      requestId: newReq.id,
      status: newReq.status,
      bloodGroup: newReq.bloodGroup,
      componentType: newReq.componentType,
      requiredUnits: newReq.requiredUnits,
      inventoryUnits: newReq.inventoryUnits,
      donorUnitsRequired: newReq.donorUnitsRequired,
      hospitalId: newReq.hospitalId,
      urgency: newReq.urgency,
      createdAt: newReq.createdAt,
    }, 201);
  });

  // GET /api/requests - List requests (filtered by user role/query)
  router.get('/', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required' }, 401);

    const hospitalId = c.req.query('hospitalId');
    if (hospitalId) {
      const list = await requestRepo.listByHospital(hospitalId);
      return c.json(list);
    }

    if (user.role === 'PATIENT') {
      const list = await requestRepo.listByRequester(user.id);
      return c.json(list);
    }

    // Staff and Admin see all
    const all = await requestRepo.listAll();
    return c.json(all);
  });

  // GET /api/requests/:id - View status & fulfillment breakdown
  router.get('/:id', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required' }, 401);

    const req = await requestRepo.findById(c.req.param('id'));
    if (!req) return c.json({ error: 'Blood request not found' }, 404);

    // Security check: Patients can only view their own requests unless staff/admin
    if (user.role === 'PATIENT' && req.requesterId !== user.id) {
      return c.json({ error: 'Access denied to other patient private data' }, 403);
    }

    const reservations = await inventoryRepo.getReservationsByRequestId(req.id);
    const matches = await matchRepo.findByRequestId(req.id);

    return c.json({
      requestId: req.id,
      status: req.status,
      patientName: req.patientName,
      bloodGroup: req.bloodGroup,
      componentType: req.componentType,
      requiredUnits: req.requiredUnits,
      inventoryUnits: req.inventoryUnits,
      donorUnitsRequired: req.donorUnitsRequired,
      urgency: req.urgency,
      hospitalId: req.hospitalId,
      verifiedBy: req.verifiedBy,
      verifiedAt: req.verifiedAt,
      reservations,
      matches,
      createdAt: req.createdAt,
    });
  });

  // PATCH /api/requests/:id/verify - Hospital staff verifies & triggers inventory reservation + matching
  router.patch('/:id/verify', async (c) => {
    const user = c.get('user');
    if (!user || !['HOSPITAL_STAFF', 'ADMIN'].includes(user.role)) {
      return c.json({ error: 'Only hospital staff can verify blood requests' }, 403);
    }

    const req = await requestRepo.findById(c.req.param('id'));
    if (!req) return c.json({ error: 'Request not found' }, 404);

    if (req.status !== 'PENDING') {
      return c.json({ error: `Cannot verify request in ${req.status} status` }, 400);
    }

    const body = await c.req.json().catch(() => ({}));
    const parsed = VerifyBloodRequestSchema.safeParse(body);
    const customBankId = parsed.success ? parsed.data.bloodBankId : undefined;

    // 1. Identify blood bank to check
    let targetBankId = customBankId;
    if (!targetBankId) {
      const allBanks = await bloodBankRepo.listVerified();
      // Match bank affiliated with this hospital or nearest
      const affiliated = allBanks.find(b => b.hospitalId === req.hospitalId);
      targetBankId = affiliated ? affiliated.id : allBanks[0]?.id;
    }

    // 2. Check and reserve inventory atomically
    let inventoryReserved = 0;
    let shortage = req.requiredUnits;

    if (targetBankId) {
      const res = await calculateAndReserveInventory(
        inventoryRepo,
        targetBankId,
        req.bloodGroup as any,
        req.componentType as any,
        req.requiredUnits,
        req.id
      );
      inventoryReserved = res.inventoryUnitsReserved;
      shortage = res.shortageUnits;
    }

    // 3. Determine status
    let nextStatus: any = 'DONOR_MATCHING';
    if (shortage === 0) {
      nextStatus = 'FULFILLED';
    } else if (inventoryReserved > 0) {
      nextStatus = 'PARTIALLY_FULFILLED';
    }

    // 4. Update request fulfillment numbers
    await requestRepo.updateFulfillment(
      req.id,
      inventoryReserved,
      shortage,
      nextStatus
    );
    await requestRepo.updateStatus(req.id, nextStatus, user.id, new Date());

    // 5. If shortage exists, run donor matching pipeline!
    let createdMatches: any[] = [];
    if (shortage > 0) {
      createdMatches = await runDonorMatchingPipeline(
        req,
        donorRepo,
        donationRepo,
        matchRepo,
        hospitalRepo,
        userRepo,
        notificationService,
        { maxCandidates: Math.max(10, Math.ceil(shortage * 3)) }
      );
    }

    return c.json({
      requestId: req.id,
      status: nextStatus,
      requiredUnits: req.requiredUnits,
      inventoryUnits: inventoryReserved,
      donorUnitsRequired: shortage,
      matchesGenerated: createdMatches.length,
    });
  });

  // PATCH /api/requests/:id/cancel - Cancel request & release active reservations
  router.patch('/:id/cancel', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required' }, 401);

    const req = await requestRepo.findById(c.req.param('id'));
    if (!req) return c.json({ error: 'Request not found' }, 404);

    if (user.role === 'PATIENT' && req.requesterId !== user.id) {
      return c.json({ error: 'Access denied' }, 403);
    }

    if (['FULFILLED', 'CANCELLED', 'EXPIRED'].includes(req.status)) {
      return c.json({ error: `Cannot cancel request in ${req.status} status` }, 400);
    }

    // Release all active inventory reservations
    const reservations = await inventoryRepo.getReservationsByRequestId(req.id);
    for (const r of reservations) {
      if (r.status === 'ACTIVE') {
        await inventoryRepo.releaseReservation(r.id);
      }
    }

    const updated = await requestRepo.updateStatus(req.id, 'CANCELLED');
    return c.json(updated);
  });

  return router;
}
