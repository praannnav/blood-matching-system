import { Hono } from 'hono';
import { DonationRepository } from './repository';
import { JwtPayload } from '../../utils/crypto';

export function donationRouter(donationRepo: DonationRepository) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // List all donations (Staff / Admin)
  router.get('/', async (c) => {
    const user = c.get('user');
    if (!user || !['HOSPITAL_STAFF', 'BLOOD_BANK_STAFF', 'ADMIN'].includes(user.role)) {
      return c.json({ error: 'Unauthorized' }, 403);
    }
    const list = await donationRepo.listAll();
    return c.json(list);
  });

  // Get single donation by ID
  router.get('/:id', async (c) => {
    const donation = await donationRepo.findById(c.req.param('id'));
    if (!donation) return c.json({ error: 'Donation record not found' }, 404);
    return c.json(donation);
  });

  return router;
}
