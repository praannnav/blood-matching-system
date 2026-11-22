import { Hono } from 'hono';
import { MatchRepository } from './repository';
import { RequestRepository } from '../requests/repository';
import { DonorRepository } from '../donors/repository';
import { DonationRepository } from '../donations/repository';
import { InventoryRepository } from '../inventory/repository';
import { RequestStatus } from '../../../shared/schemas/request';
import { RespondMatchSchema, ConfirmDonationSchema } from '../../../shared/schemas/match';
import { JwtPayload } from '../../utils/crypto';

export function matchRouter(
  matchRepo: MatchRepository,
  requestRepo: RequestRepository,
  donorRepo: DonorRepository,
  donationRepo: DonationRepository,
  inventoryRepo: InventoryRepository
) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // GET /api/matches/request/:requestId - Review candidates for a request
  router.get('/request/:requestId', async (c) => {
    const user = c.get('user');
    if (!user || !['HOSPITAL_STAFF', 'ADMIN'].includes(user.role)) {
      return c.json({ error: 'Unauthorized to view match candidates' }, 403);
    }
    const matches = await matchRepo.findByRequestId(c.req.param('requestId'));
    return c.json(matches);
  });

  // GET /api/matches/mine - Donor gets their matches
  router.get('/mine', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'DONOR') {
      return c.json({ error: 'Only donors can access their matches' }, 403);
    }
    const profile = await donorRepo.findByUserId(user.id);
    if (!profile) return c.json([]);

    const matches = await matchRepo.findByDonorId(profile.id);
    return c.json(matches);
  });

  // PATCH /api/matches/:id/respond - Donor accepts or rejects emergency match
  router.patch('/:id/respond', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'DONOR') {
      return c.json({ error: 'Only donors can respond to matches' }, 403);
    }

    const match = await matchRepo.findById(c.req.param('id'));
    if (!match) return c.json({ error: 'Match record not found' }, 404);

    const profile = await donorRepo.findByUserId(user.id);
    if (!profile || match.donorId !== profile.id) {
      return c.json({ error: 'Forbidden: You cannot respond to another donor match' }, 403);
    }

    const body = await c.req.json();
    const parsed = RespondMatchSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const nextStatus = parsed.data.action === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED';
    const updated = await matchRepo.updateStatus(match.id, nextStatus, new Date());
    return c.json(updated);
  });

  // PATCH /api/matches/:id/confirm - Hospital confirms blood donation completed
  router.patch('/:id/confirm', async (c) => {
    const user = c.get('user');
    if (!user || !['HOSPITAL_STAFF', 'ADMIN'].includes(user.role)) {
      return c.json({ error: 'Only hospital staff can confirm blood donation' }, 403);
    }

    const match = await matchRepo.findById(c.req.param('id'));
    if (!match) return c.json({ error: 'Match record not found' }, 404);

    const request = await requestRepo.findById(match.requestId);
    if (!request) return c.json({ error: 'Associated request not found' }, 404);

    const body = await c.req.json().catch(() => ({ matchId: match.id }));
    const parsed = ConfirmDonationSchema.safeParse(body);
    const units = parsed.success ? parsed.data.unitsDonated : 1.0;

    // 1. Record completed donation (enforcing 6-month rule for future matches)
    const donation = await donationRepo.create({
      id: crypto.randomUUID(),
      donorId: match.donorId,
      donationDate: new Date(),
      bloodGroup: request.bloodGroup,
      unitsDonated: units,
      hospitalId: request.hospitalId,
      requestId: request.id,
      status: 'COMPLETED',
      notes: parsed.success ? parsed.data.notes || null : null,
      recordedBy: user.id,
      createdAt: new Date(),
    });

    // 2. Update match status to DONATED with reference to donation
    const updatedMatch = await matchRepo.updateStatus(match.id, 'DONATED', new Date(), donation.id);

    // 3. Decrement shortage & update request status
    const remainingShortage = Math.max(0, request.donorUnitsRequired - units);
    const newStatus: RequestStatus = remainingShortage === 0 ? 'FULFILLED' : (request.status as RequestStatus);

    await requestRepo.updateFulfillment(
      request.id,
      request.inventoryUnits,
      remainingShortage,
      newStatus
    );

    // 4. If request is fulfilled, consume any active inventory reservations
    if (newStatus === 'FULFILLED') {
      const reservations = await inventoryRepo.getReservationsByRequestId(request.id);
      for (const r of reservations) {
        if (r.status === 'ACTIVE') {
          await inventoryRepo.consumeReservation(r.id);
        }
      }
    }

    return c.json({
      match: updatedMatch,
      donation,
      requestStatus: newStatus,
      remainingShortage,
    });
  });

  return router;
}
