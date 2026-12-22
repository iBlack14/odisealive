import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { apiKeys, users } from '../src/db/schema.ts';
import { upsertGoogleUser } from '../src/db/users.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import type { OrgRole, RoomRole } from '../src/shared/types.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface AuthContext {
  userId: string;
  orgId: string;
  email: string;
  name: string;
  role: OrgRole;
  avatarUrl: string | null;
}

export interface RoomTokenPayload {
  sub: string;
  name: string;
  orgId: string;
  roomCode: string;
  roomRole: RoomRole;
  avatarUrl: string | null;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function signHmacToken<T extends object>(payload: T, ttlSeconds = 86400): string {
  const fullPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyHmacToken<T extends { exp?: number }>(token: string): T | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
  apiOrgId?: string;
}

export async function resolveBearerAuth(token: string): Promise<AuthContext | null> {
  if (!token) return null;

  // 1. Check Odisea HMAC session token (email/password accounts)
  const hmacPayload = verifyHmacToken<AuthContext & { exp: number }>(token);
  if (hmacPayload) {
    try {
      const rows = await db
        .select({
          id: users.id,
          orgId: users.orgId,
          email: users.email,
          name: users.name,
          role: users.role,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .where(eq(users.id, hmacPayload.userId))
        .limit(1);

      if (rows.length === 0) return null;
      const u = rows[0];
      return {
        userId: u.id,
        orgId: u.orgId,
        email: u.email,
        name: u.name,
        role: u.role as OrgRole,
        avatarUrl: u.avatarUrl,
      };
    } catch (error) {
      console.error('Database user verification failed:', error);
      return null;
    }
  }

  // 2. Check Firebase ID Token (Google Sign-In accounts)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const synced = await upsertGoogleUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@google.local`,
      name: decoded.name || null,
      avatarUrl: decoded.picture || null,
    });
    return {
      userId: synced.user.id,
      orgId: synced.user.orgId,
      email: synced.user.email,
      name: synced.user.name,
      role: synced.user.role,
      avatarUrl: synced.user.avatarUrl,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Sesión no iniciada. Incluye el encabezado Authorization: Bearer.' });
    return;
  }

  const authContext = await resolveBearerAuth(token);
  if (!authContext) {
    res.status(401).json({ error: 'Sesión inválida o expirada.' });
    return;
  }

  req.auth = authContext;
  next();
}

export async function requireApiKeyOrAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const apiKey = (req.headers['x-api-key'] as string | undefined)?.trim();
  if (apiKey) {
    try {
      const hashed = hashApiKey(apiKey);
      const rows = await db
        .select({ id: apiKeys.id, orgId: apiKeys.orgId })
        .from(apiKeys)
        .where(eq(apiKeys.keyHash, hashed))
        .limit(1);

      if (rows.length === 0) {
        res.status(401).json({ error: 'API Key inválida o revocada.' });
        return;
      }

      await db
        .update(apiKeys)
        .set({ lastUsedAt: new Date().toISOString() })
        .where(eq(apiKeys.id, rows[0].id));

      req.apiOrgId = rows[0].orgId;
      next();
      return;
    } catch (error) {
      console.error('API key lookup failed:', error);
      res.status(500).json({ error: 'Error al validar la clave de API.' });
      return;
    }
  }

  await requireAuth(req, res, () => {
    if (req.auth) {
      req.apiOrgId = req.auth.orgId;
      next();
    }
  });
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      res.status(429).json({
        error: 'Límite de peticiones excedido. Intenta nuevamente en unos segundos.',
        retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000),
      });
      return;
    }
    next();
  };
}
