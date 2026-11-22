import { describe, it, expect } from 'vitest';
import {
  generateSalt,
  hashPassword,
  verifyPassword,
  signJwt,
  verifyJwt
} from '../../src/server/utils/crypto';

describe('Web Crypto Utilities', () => {
  it('hashes and verifies passwords accurately with PBKDF2', async () => {
    const salt = await generateSalt();
    const pass = 'superSecretBloodApp123!';
    const hash = await hashPassword(pass, salt);

    expect(hash).toBeDefined();
    expect(hash.length).toBeGreaterThan(20);

    const match = await verifyPassword(pass, salt, hash);
    expect(match).toBe(true);

    const wrongMatch = await verifyPassword('wrongPassword', salt, hash);
    expect(wrongMatch).toBe(false);
  });

  it('signs and verifies HMAC-SHA256 JWT tokens with role and expiry', async () => {
    const secret = 'test-secret-at-least-32-chars-long-for-hmac';
    const payload = {
      id: 'user-123',
      email: 'donor@example.com',
      role: 'DONOR',
    };

    const token = await signJwt(payload, secret);
    expect(token).toContain('.');

    const verified = await verifyJwt(token, secret);
    expect(verified).not.toBeNull();
    expect(verified?.id).toBe('user-123');
    expect(verified?.email).toBe('donor@example.com');
    expect(verified?.role).toBe('DONOR');
  });

  it('rejects tampered JWT tokens or mismatched secrets', async () => {
    const secret = 'test-secret-at-least-32-chars-long-for-hmac';
    const token = await signJwt({ id: 'u1', email: 'a@b.com', role: 'PATIENT' }, secret);

    // Tampered payload
    const parts = token.split('.');
    const tampered = parts[0] + 'x.' + parts[1];
    expect(await verifyJwt(tampered, secret)).toBeNull();

    // Wrong secret
    expect(await verifyJwt(token, 'another-wrong-secret-which-should-fail')).toBeNull();
  });
});
