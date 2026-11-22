import { Hono } from 'hono';
import { UserRepository } from './repository';
import { DonorRepository } from '../donors/repository';
import { RegisterUserSchema, LoginUserSchema } from '../../../shared/schemas/auth';
import { generateSalt, hashPassword, verifyPassword, signJwt, verifyJwt, JwtPayload } from '../../utils/crypto';

export async function resolveAuthSession(token: string | undefined, secret?: string): Promise<JwtPayload | null> {
  if (!token || !secret) return null;
  return verifyJwt(token, secret);
}

export function authRouter(
  userRepo: UserRepository,
  donorRepo?: DonorRepository,
  sessionSecret?: string | ((env: unknown) => string | undefined)
) {
  const router = new Hono<{
    Variables: { user?: JwtPayload };
  }>();

  const getSecret = (env?: unknown) =>
    typeof sessionSecret === 'function' ? sessionSecret(env) : (sessionSecret || 'default-secret-at-least-32-chars-for-blood-emergency');

  // Register
  router.post('/register', async (c) => {
    const body = await c.req.json();
    const parsed = RegisterUserSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const { fullName, email, phone, password, role, bloodGroup, whatsappNumber } = parsed.data;

    // Check if email already exists
    const existing = await userRepo.findByEmail(email);
    if (existing) {
      return c.json({ error: 'User with this email already exists' }, 409);
    }

    if (role === 'DONOR' && !bloodGroup) {
      return c.json({ error: 'Blood group is required for donors' }, 400);
    }

    const salt = await generateSalt();
    const passwordHash = await hashPassword(password, salt);
    const userId = crypto.randomUUID();

    const newUser = await userRepo.create({
      id: userId,
      email,
      phone: phone || null,
      passwordHash,
      passwordSalt: salt,
      role,
      fullName,
      isActive: true,
      isVerified: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // If role is DONOR, create donor profile
    if (role === 'DONOR' && bloodGroup && donorRepo) {
      await donorRepo.create({
        id: crypto.randomUUID(),
        userId: newUser.id,
        bloodGroup,
        isAvailable: true,
        whatsappNumber: whatsappNumber || phone || null,
        responseHistoryScore: 0.5,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    const secret = getSecret(c.env) || 'default-secret-at-least-32-chars-for-blood-emergency';
    const token = await signJwt({ id: newUser.id, email: newUser.email, role: newUser.role }, secret);

    return c.json({
      id: newUser.id,
      email: newUser.email,
      fullName: newUser.fullName,
      role: newUser.role,
      phone: newUser.phone,
      token,
    }, 201);
  });

  // Login
  router.post('/login', async (c) => {
    const body = await c.req.json();
    const parsed = LoginUserSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const { email, password } = parsed.data;
    const user = await userRepo.findByEmail(email);
    if (!user) {
      return c.json({ error: 'Invalid email or password' }, 401);
    }

    const isMatch = await verifyPassword(password, user.passwordSalt, user.passwordHash);
    if (!isMatch) {
      return c.json({ error: 'Invalid email or password' }, 401);
    }

    if (!user.isActive) {
      return c.json({ error: 'Account is deactivated' }, 403);
    }

    const secret = getSecret(c.env) || 'default-secret-at-least-32-chars-for-blood-emergency';
    const token = await signJwt({ id: user.id, email: user.email, role: user.role }, secret);

    return c.json({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      phone: user.phone,
      token,
    }, 200);
  });

  // Me
  router.get('/me', async (c) => {
    const currentUser = c.get('user');
    if (!currentUser) {
      return c.json({ error: 'Not authenticated' }, 401);
    }

    const user = await userRepo.findById(currentUser.id);
    if (!user) {
      return c.json({ error: 'User not found' }, 404);
    }

    let donorProfile = null;
    if (user.role === 'DONOR' && donorRepo) {
      donorProfile = await donorRepo.findByUserId(user.id);
    }

    return c.json({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      phone: user.phone,
      isVerified: user.isVerified,
      donorProfile,
    });
  });

  // Logout
  router.post('/logout', (c) => {
    return c.json({ message: 'Logged out successfully' });
  });

  return router;
}
