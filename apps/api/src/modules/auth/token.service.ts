import crypto from 'node:crypto';
import { loadEnvironment } from '../../../../../infrastructure/env/env.schema.ts';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  roles: string[];
  tv: number;
  jti: string;
  iat: number;
  exp: number;
}

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signAccessToken(claims: {
  sub: string;
  email: string;
  roles: string[];
  tv: number;
}): { token: string; expiresInSeconds: number; expiresAt: string } {
  const env = loadEnvironment();
  const now = Math.floor(Date.now() / 1000);
  const exp = now + ACCESS_TOKEN_TTL_SECONDS;
  const payload: AccessTokenPayload = {
    sub: claims.sub,
    email: claims.email,
    roles: claims.roles,
    tv: claims.tv,
    jti: crypto.randomUUID(),
    iat: now,
    exp,
  };

  const headerSegment = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadSegment = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = crypto
    .createHmac('sha256', env.effectiveAuthSecret)
    .update(signingInput)
    .digest('base64url');

  return {
    token: `${signingInput}.${signature}`,
    expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  const env = loadEnvironment();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const expectedSig = crypto
    .createHmac('sha256', env.effectiveAuthSecret)
    .update(signingInput)
    .digest('base64url');

  const actualBuf = Buffer.from(signatureSegment);
  const expectedBuf = Buffer.from(expectedSig);
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadSegment)) as AccessTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.sub || !parsed.exp || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generateOpaqueToken(bytes = 40): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
