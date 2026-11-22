import { Hono } from 'hono';
import { BloodBankRepository } from './repository';
import { JwtPayload } from '../../utils/crypto';

export function bloodBankRouter(bloodBankRepo: BloodBankRepository) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // List verified blood banks
  router.get('/', async (c) => {
    const list = await bloodBankRepo.listVerified();
    return c.json(list);
  });

  router.get('/:id', async (c) => {
    const bank = await bloodBankRepo.findById(c.req.param('id'));
    if (!bank) return c.json({ error: 'Blood bank not found' }, 404);
    return c.json(bank);
  });

  // Admin only: create blood bank
  router.post('/', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'ADMIN') {
      return c.json({ error: 'Only admins can register blood banks' }, 403);
    }
    const body = await c.req.json();
    const created = await bloodBankRepo.create({
      id: crypto.randomUUID(),
      name: body.name,
      hospitalId: body.hospitalId || null,
      address: body.address,
      latitude: body.latitude,
      longitude: body.longitude,
      phone: body.phone,
      isVerified: true,
      isActive: true,
      createdAt: new Date(),
    });
    return c.json(created, 201);
  });

  return router;
}
