import { StaffSession } from '../../src/shared/types.ts';
import { DbClient, Env, RuntimeOptions } from './types.ts';

export const ADMIN_COOKIE_NAME = 'teg_admin';
export const PARTNER_COOKIE_NAME = 'teg_partner';
const SESSION_TTL_SECONDS = 12 * 60 * 60;

// Ephemeral runtime secret used ONLY when ADMIN_PASSWORD is unset in local preview
let ephemeralPreviewSecret: string | null = null;

function getEphemeralPreviewSecret(): string {
  if (!ephemeralPreviewSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    ephemeralPreviewSecret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return ephemeralPreviewSecret;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getSigningSecret(env: Env, options?: RuntimeOptions): string | null {
  if (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.trim().length > 0) {
    return env.ADMIN_PASSWORD;
  }
  if (options?.isLocalPreview) {
    return getEphemeralPreviewSecret();
  }
  return null;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const binary = atob(padded);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const derivedKeyMaterial = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${secret}::teg-session-hmac-v1`)
  );
  return crypto.subtle.importKey(
    'raw',
    derivedKeyMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

interface TokenPayload {
  role: 'admin' | 'cashier';
  branchId: string | null;
  branchName: string | null;
  displayName: string;
  iat: number;
  exp: number;
}

export async function signSessionToken(
  payload: Omit<TokenPayload, 'iat' | 'exp'>,
  secret: string
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: TokenPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encodedPayload = toBase64Url(new TextEncoder().encode(JSON.stringify(fullPayload)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
  return `${encodedPayload}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  token: string,
  secret: string
): Promise<TokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  const sigBytes = fromBase64Url(encodedSig);
  const payloadBytes = fromBase64Url(encodedPayload);
  if (!sigBytes || !payloadBytes) return null;

  const key = await importHmacKey(secret);
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    new TextEncoder().encode(encodedPayload)
  );
  if (!valid) return null;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as TokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp <= nowSec) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildCookieHeader(name: string, value: string, maxAge = SESSION_TTL_SECONDS): string {
  return `${name}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function clearCookieHeader(name: string): string {
  return `${name}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

function getCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function getTokenFromRequest(request: Request, cookieName: string): { token: string | null; viaCookie: boolean } {
  const authHeader = request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  const cookieVal = getCookieValue(request.headers.get('Cookie'), cookieName);
  return { token: cookieVal, viaCookie: Boolean(cookieVal) };
}

function isSameOriginMutationAllowed(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (request.headers.get('X-Requested-With')) return true;
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = request.headers.get('X-Forwarded-Host') || request.headers.get('Host') || new URL(request.url).host;
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

export async function hashPasswordPbkdf2(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `${toBase64Url(salt)}.${toBase64Url(new Uint8Array(bits))}`;
}

export async function verifyPasswordPbkdf2(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('.');
  if (parts.length !== 2) return false;
  const salt = fromBase64Url(parts[0]);
  const expected = parts[1];
  if (!salt) return false;
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return constantTimeEqual(toBase64Url(new Uint8Array(bits)), expected);
}

export async function verifyAdminPassword(
  password: string,
  env: Env,
  db: DbClient,
  options?: RuntimeOptions
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const configured = env.ADMIN_PASSWORD?.trim();
  if (configured && configured.length > 0) {
    if (configured.startsWith('sha256:')) {
      const expectedHex = configured.slice('sha256:'.length).toLowerCase();
      const inputHex = await sha256Hex(password);
      if (constantTimeEqual(inputHex, expectedHex)) {
        return { ok: true };
      }
      return { ok: false, status: 401, error: 'Incorrect admin password.' };
    }

    if (configured.startsWith('pbkdf2:')) {
      const valid = await verifyPasswordPbkdf2(password, configured.slice('pbkdf2:'.length));
      return valid ? { ok: true } : { ok: false, status: 401, error: 'Incorrect admin password.' };
    }

    const [inputDigest, configuredDigest] = await Promise.all([
      sha256Hex(password),
      sha256Hex(configured),
    ]);
    if (constantTimeEqual(inputDigest, configuredDigest)) {
      return { ok: true };
    }
    return { ok: false, status: 401, error: 'Incorrect admin password.' };
  }

  if (options?.isLocalPreview) {
    const res = await db.execute({
      sql: `SELECT value FROM app_settings WHERE key = 'admin_password_hash' LIMIT 1`,
      args: [],
    });
    if (res.rows.length === 0) {
      return { ok: false, status: 403, error: 'Set an initial admin password first.' };
    }
    const valid = await verifyPasswordPbkdf2(password, String(res.rows[0].value));
    return valid ? { ok: true } : { ok: false, status: 401, error: 'Incorrect admin password.' };
  }

  return { ok: false, status: 503, error: 'ADMIN_PASSWORD is not configured on this server.' };
}

export async function authenticateAdmin(
  request: Request,
  env: Env,
  options?: RuntimeOptions
): Promise<{ ok: true; session: StaffSession } | { ok: false; status: number; error: string }> {
  const secret = getSigningSecret(env, options);
  if (!secret) {
    return { ok: false, status: 503, error: 'ADMIN_PASSWORD is not configured.' };
  }

  const { token, viaCookie } = getTokenFromRequest(request, ADMIN_COOKIE_NAME);
  if (!token) {
    return { ok: false, status: 401, error: 'Admin sign-in required.' };
  }
  if (viaCookie && !isSameOriginMutationAllowed(request)) {
    return { ok: false, status: 403, error: 'Cross-origin request rejected.' };
  }

  const payload = await verifySessionToken(token, secret);
  if (!payload || payload.role !== 'admin') {
    return { ok: false, status: 401, error: 'Invalid or expired admin session.' };
  }

  return {
    ok: true,
    session: {
      role: 'admin',
      branchId: null,
      branchName: null,
      displayName: payload.displayName,
    },
  };
}

export async function authenticatePartner(
  request: Request,
  env: Env,
  options?: RuntimeOptions
): Promise<{ ok: true; session: StaffSession } | { ok: false; status: number; error: string }> {
  const secret = getSigningSecret(env, options);
  if (!secret) {
    return { ok: false, status: 503, error: 'Signing key is not configured.' };
  }

  // Prefer branch-scoped partner token, also allow admin token if explicitly sent on partner cookie/bearer
  const { token, viaCookie } = getTokenFromRequest(request, PARTNER_COOKIE_NAME);
  if (!token) {
    return { ok: false, status: 401, error: 'Select your branch and enter your cashier PIN.' };
  }
  if (viaCookie && !isSameOriginMutationAllowed(request)) {
    return { ok: false, status: 403, error: 'Cross-origin request rejected.' };
  }

  const payload = await verifySessionToken(token, secret);
  if (!payload || payload.role !== 'cashier' || !payload.branchId) {
    return { ok: false, status: 401, error: 'Invalid or expired branch cashier session.' };
  }

  return {
    ok: true,
    session: {
      role: 'cashier',
      branchId: payload.branchId,
      branchName: payload.branchName,
      displayName: payload.displayName,
    },
  };
}

export function canAccessBranch(session: StaffSession, branchId: string): boolean {
  if (session.role === 'admin') return true;
  return session.branchId === branchId;
}
