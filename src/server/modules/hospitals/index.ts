import { Hono } from 'hono';
import { HospitalRepository } from './repository';
import { JwtPayload } from '../../utils/crypto';

export function hospitalRouter(hospitalRepo: HospitalRepository) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // Public: List verified hospitals
  router.get('/', async (c) => {
    const list = await hospitalRepo.listVerified();
    return c.json(list);
  });

  // Get hospital by ID
  router.get('/:id', async (c) => {
    const hospital = await hospitalRepo.findById(c.req.param('id'));
    if (!hospital) return c.json({ error: 'Hospital not found' }, 404);
    return c.json(hospital);
  });

  // Admin only: create hospital
  router.post('/', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'ADMIN') {
      return c.json({ error: 'Only admins can register hospitals' }, 403);
    }
    const body = await c.req.json();
    const created = await hospitalRepo.create({
      id: crypto.randomUUID(),
      name: body.name,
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
