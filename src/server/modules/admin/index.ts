import { Hono } from 'hono';
import { AuditRepository } from './repository';
import { UserRepository } from '../auth/repository';
import { DonorRepository } from '../donors/repository';
import { RequestRepository } from '../requests/repository';
import { DonationRepository } from '../donations/repository';
import { HospitalRepository } from '../hospitals/repository';
import { BloodBankRepository } from '../blood-banks/repository';
import { generateSalt, hashPassword, JwtPayload } from '../../utils/crypto';

export function adminRouter(
  auditRepo: AuditRepository,
  userRepo: UserRepository,
  donorRepo: DonorRepository,
  requestRepo: RequestRepository,
  donationRepo: DonationRepository,
  hospitalRepo: HospitalRepository,
  bloodBankRepo: BloodBankRepository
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

  return router;
}
