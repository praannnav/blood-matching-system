import { Hono } from 'hono';
import { AuditRepository } from './repository';
import { UserRepository } from '../auth/repository';
import { DonorRepository } from '../donors/repository';
import { RequestRepository } from '../requests/repository';
import { DonationRepository } from '../donations/repository';
import { HospitalRepository } from '../hospitals/repository';
import { BloodBankRepository } from '../blood-banks/repository';
import { MatchRepository } from '../matches/repository';
import { InventoryRepository } from '../inventory/repository';
import { generateSalt, hashPassword, JwtPayload } from '../../utils/crypto';

export function adminRouter(
  auditRepo: AuditRepository,
  userRepo: UserRepository,
  donorRepo: DonorRepository,
  requestRepo: RequestRepository,
  donationRepo: DonationRepository,
  hospitalRepo: HospitalRepository,
  bloodBankRepo: BloodBankRepository,
  matchRepo?: MatchRepository,
  inventoryRepo?: InventoryRepository
) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // Guard: all admin routes require ADMIN role
  router.use('*', async (c, next) => {
    const user = c.get('user');
    if (!user || user.role !== 'ADMIN') {
      return c.json({ error: 'Admin access required' }, 403);
    }
    await next();
  });

  // GET /api/admin/stats - System health & KPIs
  router.get('/stats', async (c) => {
    const users = await userRepo.listAll();
    const donors = await donorRepo.listAll();
    const requests = await requestRepo.listAll();
    const donations = await donationRepo.listAll();
    const hospitals = await hospitalRepo.listAll();
    const bloodBanks = await bloodBankRepo.listAll();

    return c.json({
      totalUsers: users.length,
      donorsCount: donors.length,
      totalRequests: requests.length,
      activeRequests: requests.filter(r => ['PENDING', 'VERIFIED', 'DONOR_MATCHING', 'PARTIALLY_FULFILLED'].includes(r.status)).length,
      fulfilledRequests: requests.filter(r => r.status === 'FULFILLED').length,
      totalDonations: donations.length,
      hospitalsCount: hospitals.length,
      bloodBanksCount: bloodBanks.length,
    });
  });

  // GET /api/admin/audit-logs
  router.get('/audit-logs', async (c) => {
    const logs = await auditRepo.listRecent(50);
    return c.json(logs);
  });

  // POST /api/admin/create-staff - Create verified hospital or blood bank staff
  router.post('/create-staff', async (c) => {
    const body = await c.req.json();
    const { email, password, fullName, phone, role } = body;

    if (!['HOSPITAL_STAFF', 'BLOOD_BANK_STAFF'].includes(role)) {
      return c.json({ error: 'Role must be HOSPITAL_STAFF or BLOOD_BANK_STAFF' }, 400);
    }

    const existing = await userRepo.findByEmail(email);
    if (existing) {
      return c.json({ error: 'User with this email already exists' }, 409);
    }

    const salt = await generateSalt();
    const passwordHash = await hashPassword(password, salt);

    const newUser = await userRepo.create({
      id: crypto.randomUUID(),
      email,
      phone: phone || null,
      passwordHash,
      passwordSalt: salt,
      role,
      fullName,
      isActive: true,
      isVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await auditRepo.create({
      id: crypto.randomUUID(),
      actorId: c.get('user')?.id || 'admin',
      action: 'CREATE_STAFF_ACCOUNT',
      resourceType: 'users',
      resourceId: newUser.id,
      details: JSON.stringify({ email: newUser.email, role: newUser.role }),
      createdAt: new Date(),
    });

    return c.json({
      id: newUser.id,
      email: newUser.email,
      fullName: newUser.fullName,
      role: newUser.role,
    }, 201);
  });

  // GET /api/admin/requests - All requests with enriched data for tracking
  router.get('/requests', async (c) => {
    const requests = await requestRepo.listAll();
    const hospitals = await hospitalRepo.listAll();
    const users = await userRepo.listAll();

    const hospitalMap = new Map(hospitals.map(h => [h.id, h]));
    const userMap = new Map(users.map(u => [u.id, u]));

    const enriched = requests.map(r => ({
      ...r,
      hospital: hospitalMap.get(r.hospitalId) || null,
      requester: userMap.has(r.requesterId)
        ? { id: r.requesterId, fullName: userMap.get(r.requesterId)!.fullName, email: userMap.get(r.requesterId)!.email }
        : null,
    }));

    return c.json(enriched);
  });

  // GET /api/admin/requests/:id/detail - Full detail for one request incl matches
  router.get('/requests/:id/detail', async (c) => {
    const reqId = c.req.param('id');
    const request = await requestRepo.findById(reqId);
    if (!request) return c.json({ error: 'Request not found' }, 404);

    const hospitals = await hospitalRepo.listAll();
    const users = await userRepo.listAll();
    const hospitalMap = new Map(hospitals.map(h => [h.id, h]));
    const userMap = new Map(users.map(u => [u.id, u]));

    const matches = matchRepo ? await matchRepo.findByRequestId(reqId) : [];

    return c.json({
      ...request,
      hospital: hospitalMap.get(request.hospitalId) || null,
      requester: userMap.has(request.requesterId)
        ? { id: request.requesterId, fullName: userMap.get(request.requesterId)!.fullName }
        : null,
      matches,
      matchCount: matches.length,
      acceptedMatches: matches.filter(m => m.status === 'ACCEPTED').length,
      donatedMatches: matches.filter(m => m.status === 'DONATED').length,
    });
  });

  // GET /api/admin/users - All users (omits password fields)
  router.get('/users', async (c) => {
    const users = await userRepo.listAll();
    return c.json(users.map(u => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      phone: u.phone,
      role: u.role,
      isActive: u.isActive,
      isVerified: u.isVerified,
      createdAt: u.createdAt,
    })));
  });

  // PATCH /api/admin/users/:id/toggle-active - Deactivate / reactivate a user
  router.patch('/users/:id/toggle-active', async (c) => {
    const userId = c.req.param('id');
    const target = await userRepo.findById(userId);
    if (!target) return c.json({ error: 'User not found' }, 404);

    // Admins cannot deactivate themselves
    if (userId === c.get('user')?.id) {
      return c.json({ error: 'Cannot deactivate your own account' }, 400);
    }

    const updated = await userRepo.update(userId, { isActive: !target.isActive });

    await auditRepo.create({
      id: crypto.randomUUID(),
      actorId: c.get('user')?.id || 'admin',
      action: updated?.isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
      resourceType: 'users',
      resourceId: userId,
      details: JSON.stringify({ email: target.email, role: target.role }),
      createdAt: new Date(),
    });

    return c.json({ id: userId, isActive: updated?.isActive });
  });

  // GET /api/admin/inventory - All inventory across all banks
  router.get('/inventory', async (c) => {
    if (!inventoryRepo) return c.json([]);
    const all = await inventoryRepo.listAll();
    const bloodBanks = await bloodBankRepo.listAll();
    const bankMap = new Map(bloodBanks.map(b => [b.id, b]));
    return c.json(all.map(item => ({
      ...item,
      bloodBank: bankMap.get(item.bloodBankId) || null,
      availableUnits: Math.max(0, item.totalUnits - item.reservedUnits),
    })));
  });

  return router;
}
