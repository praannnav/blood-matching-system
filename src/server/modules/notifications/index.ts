import { Hono } from 'hono';
import { NotificationRepository } from './repository';
import { JwtPayload } from '../../utils/crypto';

export function notificationRouter(notifRepo: NotificationRepository) {
  const router = new Hono<{ Variables: { user?: JwtPayload } }>();

  // Get notifications for current user
  router.get('/', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Not authenticated' }, 401);
    const notifications = await notifRepo.listByUserId(user.id);
    return c.json(notifications);
  });

  return router;
}
