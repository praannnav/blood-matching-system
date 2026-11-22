import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { authRouter } from '../../src/server/modules/auth';
import { InMemoryUserRepository } from '../../src/server/modules/auth/repository';
import { InMemoryDonorRepository } from '../../src/server/modules/donors/repository';
import { verifyJwt } from '../../src/server/utils/crypto';

describe('Auth Module Integration', () => {
  let app: Hono;
  let userRepo: InMemoryUserRepository;
  let donorRepo: InMemoryDonorRepository;
  const SECRET = 'test-secret-at-least-32-chars-long-blood-emergency';

  beforeEach(() => {
    userRepo = new InMemoryUserRepository();
    donorRepo = new InMemoryDonorRepository();
    app = new Hono();
    app.route('/api/auth', authRouter(userRepo, donorRepo, SECRET));
  });

  it('registers a new PATIENT successfully with PBKDF2 hash and returns JWT', async () => {
    const res = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'John Patient',
        email: 'patient@example.com',
        phone: '9876543210',
        password: 'securePassword123!',
        role: 'PATIENT',
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json() as any;
    expect(body.id).toBeDefined();
    expect(body.email).toBe('patient@example.com');
    expect(body.role).toBe('PATIENT');
    expect(body.token).toBeDefined();

    // Verify stored user has salt and hash, not plain password
    const stored = await userRepo.findByEmail('patient@example.com');
    expect(stored?.passwordHash).not.toBe('securePassword123!');
    expect(stored?.passwordSalt).toBeDefined();

    // Verify JWT payload
    const payload = await verifyJwt(body.token, SECRET);
    expect(payload?.email).toBe('patient@example.com');
  });

  it('registers a new DONOR and automatically initializes donor profile', async () => {
    const res = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Jane Donor',
        email: 'donor@example.com',
        phone: '9123456789',
        password: 'donorSecret123!',
        role: 'DONOR',
        bloodGroup: 'O-',
        whatsappNumber: '9123456789',
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json() as any;

    const donorProfile = await donorRepo.findByUserId(body.id);
    expect(donorProfile).not.toBeNull();
    expect(donorProfile?.bloodGroup).toBe('O-');
    expect(donorProfile?.isAvailable).toBe(true);
  });

  it('rejects duplicate email registration', async () => {
    await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'First User',
        email: 'dup@example.com',
        password: 'password123!',
        role: 'PATIENT',
      }),
    });

    const res = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Second User',
        email: 'dup@example.com',
        password: 'password123!',
        role: 'PATIENT',
      }),
    });

    expect(res.status).toBe(409);
  });

  it('logs in registered user with correct password and rejects wrong password', async () => {
    await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Login Test',
        email: 'login@example.com',
        password: 'correctPassword123',
        role: 'PATIENT',
      }),
    });

    // Wrong password
    const badRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'login@example.com',
        password: 'wrongPassword',
      }),
    });
    expect(badRes.status).toBe(401);

    // Correct password
    const goodRes = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'login@example.com',
        password: 'correctPassword123',
      }),
    });
    expect(goodRes.status).toBe(200);
    const body = await goodRes.json() as any;
    expect(body.token).toBeDefined();
    expect(body.email).toBe('login@example.com');
  });
});
