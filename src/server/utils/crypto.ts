// Web Crypto API implementations for PBKDF2 hashing and HMAC-SHA256 JWT

export const DEFAULT_SESSION_SECRET = 'blood-emergency-default-secret-32-chars-long';

export async function generateSalt(): Promise<string> {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  const bytes = new Uint8Array(derivedBits);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPassword(password: string, salt: string, hash: string): Promise<boolean> {
  const computed = await hashPassword(password, salt);
  return computed === hash;
}

export interface JwtPayload {
  id: string;
  email: string;
  role: string;
  hospitalId?: string;
  bloodBankId?: string;
  exp: number;
}

export async function signJwt(payload: Omit<JwtPayload, 'exp'>, secret: string, expiresInMs = 1000 * 60 * 60 * 24 * 14): Promise<string> {
  const fullPayload: JwtPayload = {
    ...payload,
    exp: Date.now() + expiresInMs,
  };
  const json = JSON.stringify(fullPayload);
  const enc = new TextEncoder();
  const payloadBase64 = btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(payloadBase64));
  const sigBase64 = btoa(String.fromCharCode(...new Uint8Array(sigBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  return `${payloadBase64}.${sigBase64}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JwtPayload | null> {
  try {
    const [payloadBase64, sigBase64] = token.split('.');
    if (!payloadBase64 || !sigBase64) return null;

    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const normalizedSig = sigBase64.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalizedSig + '='.repeat((4 - (normalizedSig.length % 4)) % 4));
    const sigBytes = Uint8Array.from(binary, c => c.charCodeAt(0));

    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(payloadBase64));
    if (!valid) return null;

    const normalizedPayload = payloadBase64.replace(/-/g, '+').replace(/_/g, '/');
    const payloadJson = atob(normalizedPayload + '='.repeat((4 - (normalizedPayload.length % 4)) % 4));
    const payload = JSON.parse(payloadJson) as JwtPayload;

    if (!payload.id || !payload.role || !payload.exp || payload.exp < Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
