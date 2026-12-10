import { Hono } from 'hono';
import { DonorRepository } from './repository';
import { DonationRepository } from '../donations/repository';
import { UpdateDonorProfileSchema, UpdateLocationSchema, SavePushSubscriptionSchema } from '../../../shared/schemas/donor';
import { isDonorEligible } from '../matching/eligibilityRule';
import { JwtPayload } from '../../utils/crypto';

export function donorRouter(
  donorRepo: DonorRepository,
  donationRepo: DonationRepository,
  cooldownMonths = 6
) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // Public aggregate donor statistics (Zero PII - safe for public metrics)
  router.get('/public-summary', async (c) => {
    const donors = await donorRepo.listAll();
    const totalDonors = donors.length;
    const availableDonors = donors.filter(d => d.isAvailable).length;
    const byBloodGroup: Record<string, number> = {};
    for (const d of donors) {
      const bg = d.bloodGroup;
      byBloodGroup[bg] = (byBloodGroup[bg] || 0) + 1;
    }
    return c.json({
      totalDonors,
      availableDonors,
      byBloodGroup,
    });
  });

  // Get current donor profile & eligibility info
  router.get('/me', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'DONOR') {
      return c.json({ error: 'Donor profile only accessible by donors' }, 403);
    }

    const profile = await donorRepo.findByUserId(user.id);
    if (!profile) return c.json({ error: 'Donor profile not found' }, 404);

    const history = await donationRepo.findByDonorId(profile.id);
    const eligibility = isDonorEligible(history, new Date(), cooldownMonths);

    return c.json({
      ...profile,
      eligibility,
    });
  });

  // Update donor profile details
  router.put('/me', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'DONOR') {
      return c.json({ error: 'Unauthorized' }, 403);
    }

    const profile = await donorRepo.findByUserId(user.id);
    if (!profile) return c.json({ error: 'Donor profile not found' }, 404);

    const body = await c.req.json();
    const parsed = UpdateDonorProfileSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const updated = await donorRepo.update(profile.id, parsed.data);
    return c.json(updated);
  });

  // Update donor location coordinates
  router.put('/me/location', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'DONOR') {
      return c.json({ error: 'Unauthorized' }, 403);
    }

    const profile = await donorRepo.findByUserId(user.id);
    if (!profile) return c.json({ error: 'Donor profile not found' }, 404);

    const body = await c.req.json();
    const parsed = UpdateLocationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const updated = await donorRepo.update(profile.id, {
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      locationUpdated: new Date(),
    });

    return c.json(updated);
  });

  // Register push notification subscription
  router.post('/me/push-subscription', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'DONOR') {
      return c.json({ error: 'Unauthorized' }, 403);
    }

    const profile = await donorRepo.findByUserId(user.id);
    if (!profile) return c.json({ error: 'Donor profile not found' }, 404);

    const body = await c.req.json();
    const parsed = SavePushSubscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    await donorRepo.update(profile.id, {
      pushSubscription: JSON.stringify(parsed.data),
    });

    return c.json({ message: 'Push subscription saved' });
  });

  // Get donation history
  router.get('/me/history', async (c) => {
    const user = c.get('user');
    if (!user || user.role !== 'DONOR') {
      return c.json({ error: 'Unauthorized' }, 403);
    }

    const profile = await donorRepo.findByUserId(user.id);
    if (!profile) return c.json({ error: 'Donor profile not found' }, 404);

    const history = await donationRepo.findByDonorId(profile.id);
    return c.json(history);
  });

  return router;
}
