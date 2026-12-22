import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import { and, asc, count, countDistinct, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  apiKeys,
  attendanceLogs,
  auditLogs,
  invoices,
  ltiConfigs,
  organizations,
  recordings,
  roomMaterials,
  roomMessages,
  rooms,
  users,
  webhookDeliveries,
  webhooks,
  webinarRegistrations,
} from './src/db/schema.ts';
import {
  getUserAndOrgById,
  mapOrgRow,
  mapUserRow,
  recordAuditLog,
  upsertGoogleUser,
} from './src/db/users.ts';
import { verifyFirebaseToken, type FirebaseAuthRequest } from './src/middleware/auth.ts';
import {
  hashApiKey,
  hashPassword,
  rateLimit,
  requireApiKeyOrAuth,
  requireAuth,
  resolveBearerAuth,
  signHmacToken,
  verifyHmacToken,
  verifyPassword,
  type AuthedRequest,
  type RoomTokenPayload,
} from './server/auth.ts';
import {
  forceCloseLiveRoom,
  getActiveLiveRoomsSnapshot,
  getLiveRoomDetails,
  hostControlViaApi,
  setupRealtimeWebSocket,
} from './server/realtime.ts';
import { generateClassQuizWithGemini, summarizeMeetingWithGemini, translateTextWithGemini } from './server/ai.ts';
import { dispatchOrgWebhooks } from './server/webhooks.ts';
import {
  buildDirectInviteUrl,
  buildIceServersConfig,
  calculateUsageMetrics,
  canManageOrg,
  canPerformRoomAction,
  generateIcsCalendarInvite,
  isOriginAllowed,
  PLAN_CATALOG,
  resolveRecordingExtension,
  sanitizeRecordingId,
  validateSafeWebhookUrl,
} from './src/shared/rules.ts';
import type { PlanTier, Room, RoomMode, RoomRole, RoomStatus } from './src/shared/types.ts';

const RECORDINGS_DIR = path.resolve(process.cwd(), '.recordings');

function resolveRecordingFilePath(recordingId: string, extension: 'webm' | 'mp4'): string | null {
  const safeId = sanitizeRecordingId(recordingId);
  if (!safeId) return null;
  const resolved = path.resolve(RECORDINGS_DIR, `${safeId}.${extension}`);
  if (!resolved.startsWith(RECORDINGS_DIR + path.sep)) return null;
  return resolved;
}

function findExistingRecordingFile(recordingId: string, mimeType?: string | null): { path: string; mimeType: string; ext: 'webm' | 'mp4' } | null {
  const preferred = resolveRecordingExtension(mimeType);
  const candidates: Array<{ ext: 'webm' | 'mp4'; mime: string }> =
    preferred.extension === 'mp4'
      ? [
          { ext: 'mp4', mime: 'video/mp4' },
          { ext: 'webm', mime: 'video/webm' },
        ]
      : [
          { ext: 'webm', mime: preferred.mimeType || 'video/webm' },
          { ext: 'mp4', mime: 'video/mp4' },
        ];
  for (const c of candidates) {
    const filePath = resolveRecordingFilePath(recordingId, c.ext);
    if (filePath && fs.existsSync(filePath)) {
      return { path: filePath, mimeType: c.mime, ext: c.ext };
    }
  }
  return null;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

function mapRoom(row: typeof rooms.$inferSelect): Room {
  return {
    id: row.id,
    orgId: row.orgId,
    code: row.code,
    title: row.title,
    description: row.description,
    mode: row.mode as RoomMode,
    status: row.status as RoomStatus,
    scheduledAt: row.scheduledAt,
    recurrenceRule: row.recurrenceRule as Room['recurrenceRule'],
    waitingRoomEnabled: Boolean(row.waitingRoomEnabled),
    hasPasscode: Boolean(row.passcodeHash),
    isLocked: Boolean(row.isLocked),
    e2eeEnabled: Boolean(row.e2eeEnabled),
    maxParticipants: row.maxParticipants,
    allowChat: Boolean(row.allowChat),
    allowScreenShare: Boolean(row.allowScreenShare),
    allowReactions: Boolean(row.allowReactions),
    isPermanent: Boolean(row.isPermanent),
    courseCode: row.courseCode,
    rtmpStreamUrl: row.rtmpStreamUrl,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

function getBaseUrl(req: express.Request) {
  if (process.env.APP_URL) return process.env.APP_URL;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

function issueDirectInviteToken(roomRow: typeof rooms.$inferSelect): string {
  return signHmacToken(
    {
      typ: 'direct_invite',
      roomCode: roomRow.code,
      orgId: roomRow.orgId,
    },
    60 * 60 * 24 * 7,
  );
}

function verifyDirectInviteToken(token: unknown, roomRow: typeof rooms.$inferSelect): boolean {
  if (typeof token !== 'string' || !token.trim()) return false;
  const parsed = verifyHmacToken<{ typ?: string; roomCode?: string; orgId?: string; exp?: number }>(token.trim());
  if (!parsed) return false;
  return (
    parsed.typ === 'direct_invite' &&
    parsed.roomCode === roomRow.code &&
    parsed.orgId === roomRow.orgId
  );
}

function handleDbRouteError(res: express.Response, context: string, error: unknown) {
  console.error(`${context}:`, error);
  res.status(500).json({ error: 'Error interno al procesar la solicitud en la base de datos.' });
}

// ==========================================
// HEALTHCHECK
// ==========================================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'odisea-live',
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// AUTHENTICATION & ORGANIZATIONS (GOOGLE + EMAIL)
// ==========================================
app.post('/api/auth/google', rateLimit(30, 60_000), verifyFirebaseToken, async (req: FirebaseAuthRequest, res) => {
  try {
    const fbUser = req.user!;
    const email = fbUser.email || `${fbUser.uid}@google.local`;
    const orgName = typeof req.body?.orgName === 'string' && req.body.orgName.trim() ? req.body.orgName.trim() : null;

    const { user, organization, isNew } = await upsertGoogleUser({
      uid: fbUser.uid,
      email,
      name: fbUser.name || null,
      avatarUrl: fbUser.picture || null,
      orgName,
    });

    await recordAuditLog(
      organization.id,
      user.name,
      isNew ? 'org.registered_google' : 'auth.google_login',
      user.email,
      req.ip || '127.0.0.1',
    );

    res.status(isNew ? 201 : 200).json({ user, organization });
  } catch (error) {
    handleDbRouteError(res, 'Failed Google auth sync', error);
  }
});

const registerSchema = z.object({
  orgName: z.string().min(2).max(80),
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(120),
});

app.post('/api/auth/register', rateLimit(15, 60_000), async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos de registro inválidos. La contraseña debe tener al menos 8 caracteres.' });
    return;
  }

  try {
    const { orgName, name, email, password } = parsed.data;
    const cleanEmail = email.trim().toLowerCase();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, cleanEmail))
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
      return;
    }

    const orgId = `org_${crypto.randomUUID().slice(0, 10)}`;
    const slug =
      (orgName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'org') +
      '-' +
      crypto.randomBytes(2).toString('hex');
    const userId = `usr_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

    const [createdOrg] = await db
      .insert(organizations)
      .values({
        id: orgId,
        slug,
        name: orgName.trim(),
        plan: 'free',
        accentColor: '#0866f5',
        allowedDomainsJson: '["localhost","127.0.0.1"]',
        createdAt: now,
      })
      .returning();

    const [createdUser] = await db
      .insert(users)
      .values({
        id: userId,
        uid: `local_${userId}`,
        orgId,
        email: cleanEmail,
        name: name.trim(),
        role: 'owner',
        passwordHash: hashPassword(password),
        twoFactorEnabled: 0,
        isDemoSandbox: 0,
        createdAt: now,
      })
      .returning();

    await recordAuditLog(orgId, name.trim(), 'org.registered', orgName.trim(), req.ip || '127.0.0.1');

    const token = signHmacToken({
      userId,
      orgId,
      email: cleanEmail,
      name: name.trim(),
      role: 'owner',
      avatarUrl: null,
    });

    res.status(201).json({
      token,
      user: mapUserRow(createdUser),
      organization: mapOrgRow(createdOrg),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed user registration', error);
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

app.post('/api/auth/login', rateLimit(20, 60_000), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ingresa un correo y contraseña válidos.' });
    return;
  }

  try {
    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
    const userRow = rows[0];

    if (!userRow || !userRow.passwordHash || !verifyPassword(parsed.data.password, userRow.passwordHash)) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }

    const orgRows = await db.select().from(organizations).where(eq(organizations.id, userRow.orgId)).limit(1);
    if (orgRows.length === 0) {
      res.status(404).json({ error: 'Organización no encontrada.' });
      return;
    }

    const token = signHmacToken({
      userId: userRow.id,
      orgId: userRow.orgId,
      email: userRow.email,
      name: userRow.name,
      role: userRow.role,
      avatarUrl: userRow.avatarUrl,
    });

    await recordAuditLog(userRow.orgId, userRow.name, 'auth.login', userRow.email, req.ip || '127.0.0.1');

    res.json({
      token,
      user: mapUserRow(userRow),
      organization: mapOrgRow(orgRows[0]),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed user login', error);
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const found = await getUserAndOrgById(auth.userId);
    if (!found) {
      res.status(404).json({ error: 'Cuenta no encontrada.' });
      return;
    }
    res.json({
      user: mapUserRow(found.user),
      organization: mapOrgRow(found.organization),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching profile', error);
  }
});

app.post('/api/auth/recovery', rateLimit(10, 60_000), (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email.includes('@')) {
    res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    return;
  }
  res.json({
    ok: true,
    message: 'Si el correo pertenece a una cuenta activa, recibirás instrucciones de recuperación y verificación 2FA.',
  });
});

// ==========================================
// ORGANIZATION SETTINGS & WHITE-LABEL
// ==========================================
app.put('/api/org/settings', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageOrg(auth.role)) {
    res.status(403).json({ error: 'Solo propietarios o administradores pueden modificar la organización.' });
    return;
  }

  const schema = z.object({
    name: z.string().min(2).max(100).optional(),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    logoUrl: z.string().max(400).nullable().optional(),
    customDomain: z.string().max(120).nullable().optional(),
    hideOdiseaBrand: z.boolean().optional(),
    retentionDays: z.number().int().min(7).max(3650).optional(),
    ssoEnabled: z.boolean().optional(),
    allowedDomains: z.array(z.string().min(1).max(120)).max(30).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Parámetros de configuración inválidos.' });
    return;
  }

  try {
    const currentRows = await db.select().from(organizations).where(eq(organizations.id, auth.orgId)).limit(1);
    const current = currentRows[0];
    if (!current) {
      res.status(404).json({ error: 'Organización no encontrada.' });
      return;
    }

    const d = parsed.data;
    const planQuota = PLAN_CATALOG[current.plan as PlanTier];
    const hideBrand =
      d.hideOdiseaBrand !== undefined
        ? planQuota.allowWhiteLabel && d.hideOdiseaBrand
          ? 1
          : 0
        : current.hideOdiseaBrand;

    const [updated] = await db
      .update(organizations)
      .set({
        name: d.name ?? current.name,
        accentColor: d.accentColor ?? current.accentColor,
        logoUrl: d.logoUrl !== undefined ? d.logoUrl : current.logoUrl,
        customDomain: d.customDomain !== undefined ? d.customDomain : current.customDomain,
        hideOdiseaBrand: hideBrand,
        retentionDays: d.retentionDays ?? current.retentionDays,
        ssoEnabled: d.ssoEnabled !== undefined ? (d.ssoEnabled ? 1 : 0) : current.ssoEnabled,
        allowedDomainsJson: d.allowedDomains ? JSON.stringify(d.allowedDomains) : current.allowedDomainsJson,
      })
      .where(eq(organizations.id, auth.orgId))
      .returning();

    await recordAuditLog(auth.orgId, auth.name, 'org.settings_updated', d.name ?? current.name, req.ip || '127.0.0.1');
    res.json({ organization: mapOrgRow(updated) });
  } catch (error) {
    handleDbRouteError(res, 'Failed updating organization settings', error);
  }
});

app.get('/api/org/users', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.orgId, req.auth!.orgId))
      .orderBy(desc(users.createdAt));

    res.json({
      users: rows.map(mapUserRow),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed listing org users', error);
  }
});

app.post('/api/org/users', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageOrg(auth.role)) {
    res.status(403).json({ error: 'Permisos insuficientes.' });
    return;
  }
  const schema = z.object({
    name: z.string().min(2).max(80),
    email: z.string().email(),
    role: z.enum(['admin', 'host', 'member']),
    password: z.string().min(8).max(120),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Datos inválidos para crear usuario.' });
    return;
  }

  try {
    const cleanEmail = parsed.data.email.trim().toLowerCase();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, cleanEmail)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'Correo ya registrado.' });
      return;
    }

    const id = `usr_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const [created] = await db
      .insert(users)
      .values({
        id,
        uid: `local_${id}`,
        orgId: auth.orgId,
        email: cleanEmail,
        name: parsed.data.name.trim(),
        role: parsed.data.role,
        passwordHash: hashPassword(parsed.data.password),
        twoFactorEnabled: 0,
        isDemoSandbox: 0,
        createdAt: now,
      })
      .returning();

    await recordAuditLog(auth.orgId, auth.name, 'user.created', `${cleanEmail} (${parsed.data.role})`, req.ip || '127.0.0.1');
    res.status(201).json({ user: mapUserRow(created) });
  } catch (error) {
    handleDbRouteError(res, 'Failed creating org user', error);
  }
});

// ==========================================
// ROOMS & PUBLIC INVITES / ICS
// ==========================================
app.get('/api/rooms', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(rooms)
      .where(eq(rooms.orgId, req.auth!.orgId))
      .orderBy(desc(rooms.createdAt));

    const liveSnapshot = getActiveLiveRoomsSnapshot(req.auth!.orgId);
    const liveMap = new Map(liveSnapshot.map((s) => [s.code, s]));

    res.json({
      rooms: rows.map((r) => ({
        ...mapRoom(r),
        activeParticipants: liveMap.get(r.code)?.participantCount || 0,
      })),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed listing rooms', error);
  }
});

const createRoomSchema = z.object({
  title: z.string().min(2).max(120),
  description: z.string().max(400).optional(),
  mode: z.enum(['meeting', 'education', 'webinar']).default('meeting'),
  scheduledAt: z.string().nullable().optional(),
  recurrenceRule: z.enum(['none', 'daily', 'weekly', 'monthly']).default('none'),
  waitingRoomEnabled: z.boolean().default(false),
  passcode: z.string().trim().min(4, 'La clave de sala debe tener al menos 4 caracteres.').max(40),
  e2eeEnabled: z.boolean().default(false),
  maxParticipants: z.number().int().min(2).max(2000).default(100),
  isPermanent: z.boolean().default(false),
  courseCode: z.string().max(40).nullable().optional(),
  rtmpStreamUrl: z.string().max(250).nullable().optional(),
});

app.post('/api/rooms', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  const parsed = createRoomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Debes ingresar título y una clave de sala obligatoria (mínimo 4 caracteres).' });
    return;
  }

  try {
    const d = parsed.data;
    const orgRows = await db.select({ plan: organizations.plan }).from(organizations).where(eq(organizations.id, auth.orgId)).limit(1);
    const orgPlan = (orgRows[0]?.plan || 'free') as PlanTier;
    const quota = PLAN_CATALOG[orgPlan];
    const cappedMax = Math.min(d.maxParticipants, quota.maxParticipantsPerRoom);

    const id = `room_${crypto.randomUUID().slice(0, 10)}`;
    const code = `ODI-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date().toISOString();
    const passcodeHash = hashPassword(d.passcode.trim());

    const [created] = await db
      .insert(rooms)
      .values({
        id,
        orgId: auth.orgId,
        code,
        title: d.title.trim(),
        description: (d.description || '').trim(),
        mode: d.mode,
        status: d.scheduledAt ? 'scheduled' : 'live',
        scheduledAt: d.scheduledAt || null,
        recurrenceRule: d.recurrenceRule,
        waitingRoomEnabled: d.waitingRoomEnabled ? 1 : 0,
        passcodeHash,
        isLocked: 0,
        e2eeEnabled: d.e2eeEnabled ? 1 : 0,
        maxParticipants: cappedMax,
        isPermanent: d.isPermanent ? 1 : 0,
        courseCode: d.courseCode || null,
        rtmpStreamUrl: d.rtmpStreamUrl || null,
        createdBy: auth.userId,
        createdAt: now,
      })
      .returning();

    await recordAuditLog(auth.orgId, auth.name, 'room.created', `${code} (${d.title.trim()})`, req.ip || '127.0.0.1');
    res.status(201).json({
      room: mapRoom(created),
      directInviteToken: issueDirectInviteToken(created),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed creating room', error);
  }
});

app.post('/api/rooms/:code/end', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, auth.orgId)))
      .limit(1);

    if (roomRows.length === 0) {
      res.status(404).json({ error: 'Sala no encontrada en tu organización.' });
      return;
    }
    const roomRow = roomRows[0];
    if (!['owner', 'admin', 'host'].includes(auth.role) && roomRow.createdBy !== auth.userId) {
      res.status(403).json({ error: 'No tienes permisos para finalizar esta sala.' });
      return;
    }

    await forceCloseLiveRoom(roomRow.code, auth.name);
    const [updated] = await db
      .update(rooms)
      .set({ status: 'ended' })
      .where(and(eq(rooms.id, roomRow.id), eq(rooms.orgId, auth.orgId)))
      .returning();

    await recordAuditLog(auth.orgId, auth.name, 'room.ended', roomRow.code, req.ip || '127.0.0.1');
    void dispatchOrgWebhooks(auth.orgId, 'room.ended', { roomCode: roomRow.code });
    res.json({ ok: true, room: mapRoom(updated || roomRow) });
  } catch (error) {
    handleDbRouteError(res, 'Failed ending room', error);
  }
});

app.delete('/api/rooms/:code', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, auth.orgId)))
      .limit(1);

    if (roomRows.length === 0) {
      res.status(404).json({ error: 'Sala no encontrada en tu organización.' });
      return;
    }
    const roomRow = roomRows[0];
    if (!['owner', 'admin', 'host'].includes(auth.role) && roomRow.createdBy !== auth.userId) {
      res.status(403).json({ error: 'No tienes permisos para eliminar esta sala.' });
      return;
    }

    await forceCloseLiveRoom(roomRow.code, auth.name);
    await db.delete(rooms).where(and(eq(rooms.id, roomRow.id), eq(rooms.orgId, auth.orgId)));
    await recordAuditLog(auth.orgId, auth.name, 'room.deleted', `${roomRow.code} (${roomRow.title})`, req.ip || '127.0.0.1');
    res.json({ ok: true, deletedCode: roomRow.code });
  } catch (error) {
    handleDbRouteError(res, 'Failed deleting room', error);
  }
});

app.post('/api/rooms/:code/direct-invite', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db
      .select()
      .from(rooms)
      .where(sql`UPPER(${rooms.code}) = ${code}`)
      .limit(1);
    if (roomRows.length === 0) {
      res.status(404).json({ error: 'Sala no encontrada.' });
      return;
    }
    const roomRow = roomRows[0];

    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const authUser = bearer ? await resolveBearerAuth(bearer) : null;
    const isOrgMember = Boolean(authUser && authUser.orgId === roomRow.orgId);

    const rawRoomToken = String(req.headers['x-room-token'] || '').trim();
    const roomPayload = rawRoomToken ? verifyHmacToken<RoomTokenPayload>(rawRoomToken) : null;
    const isRoomMember = Boolean(
      roomPayload &&
        roomPayload.roomCode === roomRow.code &&
        roomPayload.orgId === roomRow.orgId &&
        (!roomRow.isLocked || roomPayload.roomRole === 'host' || roomPayload.roomRole === 'cohost'),
    );

    if (!isOrgMember && !isRoomMember) {
      res.status(401).json({ error: 'Autorización requerida o sala bloqueada por el anfitrión.' });
      return;
    }

    const inviteToken = issueDirectInviteToken(roomRow);
    const inviteUrl = buildDirectInviteUrl(getBaseUrl(req), roomRow.code, inviteToken);
    res.json({ inviteToken, inviteUrl });
  } catch (error) {
    handleDbRouteError(res, 'Failed creating direct invite link', error);
  }
});

app.get('/api/public/rooms/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db.select().from(rooms).where(sql`UPPER(${rooms.code}) = ${code}`).limit(1);
    if (roomRows.length === 0) {
      res.status(404).json({ error: 'No se encontró ninguna sala con ese código.' });
      return;
    }
    const orgRows = await db.select().from(organizations).where(eq(organizations.id, roomRows[0].orgId)).limit(1);
    res.json({
      room: mapRoom(roomRows[0]),
      organization: mapOrgRow(orgRows[0]),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching public room', error);
  }
});

app.get('/api/public/rooms/:code/ics', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db.select().from(rooms).where(sql`UPPER(${rooms.code}) = ${code}`).limit(1);
    if (roomRows.length === 0) {
      res.status(404).send('Sala no encontrada');
      return;
    }
    const ics = generateIcsCalendarInvite(mapRoom(roomRows[0]), getBaseUrl(req));
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="odisea-${roomRows[0].code}.ics"`);
    res.send(ics);
  } catch (error) {
    handleDbRouteError(res, 'Failed generating ICS', error);
  }
});

app.post('/api/public/rooms/:code/register-webinar', rateLimit(20, 60_000), async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db.select().from(rooms).where(sql`UPPER(${rooms.code}) = ${code}`).limit(1);
    if (roomRows.length === 0) {
      res.status(404).json({ error: 'Webinar no encontrado.' });
      return;
    }
    const row = roomRows[0];
    const schema = z.object({
      fullName: z.string().min(2).max(100),
      email: z.string().email(),
      organizationName: z.string().max(100).optional(),
      roleTitle: z.string().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Completa tu nombre y correo electrónico.' });
      return;
    }

    const id = `wreg_${crypto.randomUUID().slice(0, 10)}`;
    await db.insert(webinarRegistrations).values({
      id,
      roomId: row.id,
      orgId: row.orgId,
      fullName: parsed.data.fullName.trim(),
      email: parsed.data.email.trim().toLowerCase(),
      organizationName: parsed.data.organizationName?.trim() || null,
      roleTitle: parsed.data.roleTitle?.trim() || null,
      status: 'approved',
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      ok: true,
      registrationId: id,
      message: 'Registro aprobado. Guarda tu enlace o agrégalo a tu calendario.',
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed webinar registration', error);
  }
});

// Verify room passcode or signed direct invite token before allowing guests into pre-join lobby
app.post('/api/public/rooms/:code/verify-passcode', rateLimit(30, 60_000), async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const passcode = String(req.body?.passcode || '').trim();
    const inviteToken = req.body?.inviteToken;
    const roomRows = await db.select().from(rooms).where(sql`UPPER(${rooms.code}) = ${code}`).limit(1);
    if (roomRows.length === 0) {
      res.status(404).json({ error: 'No se encontró ninguna sala con ese código.' });
      return;
    }
    const roomRow = roomRows[0];
    if (roomRow.status === 'ended' && !roomRow.isPermanent) {
      res.status(410).json({ error: 'Esta reunión ya fue finalizada por el anfitrión.' });
      return;
    }
    const hasValidDirectInvite = verifyDirectInviteToken(inviteToken, roomRow);
    if (!hasValidDirectInvite && (!passcode || !roomRow.passcodeHash || !verifyPassword(passcode, roomRow.passcodeHash))) {
      res.status(403).json({ error: 'Clave de sala incorrecta o faltante. Solicita la clave al anfitrión.' });
      return;
    }
    res.json({ ok: true, directInviteVerified: hasValidDirectInvite });
  } catch (error) {
    handleDbRouteError(res, 'Failed verifying room passcode', error);
  }
});

// Mint short-lived Join Token for a room (authenticated org host OR guest with mandatory room passcode)
app.post('/api/rooms/:code/join-token', rateLimit(30, 60_000), async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db.select().from(rooms).where(sql`UPPER(${rooms.code}) = ${code}`).limit(1);
    if (roomRows.length === 0) {
      res.status(404).json({ error: 'Sala no encontrada.' });
      return;
    }
    const roomRow = roomRows[0];
    const orgRows = await db.select().from(organizations).where(eq(organizations.id, roomRow.orgId)).limit(1);
    const org = orgRows[0];

    const embedOrigin = typeof req.body?.embedOrigin === 'string' ? req.body.embedOrigin : null;
    if (embedOrigin) {
      const allowedDomains = JSON.parse(org.allowedDomainsJson || '[]') as string[];
      if (!isOriginAllowed(embedOrigin, allowedDomains)) {
        res.status(403).json({ error: `El dominio ${embedOrigin} no está autorizado para embeber salas de ${org.name}.` });
        return;
      }
    }

    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const authUser = bearer ? await resolveBearerAuth(bearer) : null;

    const isOrgHost =
      Boolean(authUser) && authUser!.orgId === roomRow.orgId && ['owner', 'admin', 'host'].includes(authUser!.role);

    if (!isOrgHost) {
      if (roomRow.status === 'ended' && !roomRow.isPermanent) {
        res.status(410).json({ error: 'Esta reunión ya fue finalizada por el anfitrión.' });
        return;
      }
      const passcode = String(req.body?.passcode || '').trim();
      const hasValidDirectInvite = verifyDirectInviteToken(req.body?.inviteToken, roomRow);
      if (!hasValidDirectInvite && (!passcode || !roomRow.passcodeHash || !verifyPassword(passcode, roomRow.passcodeHash))) {
        res.status(403).json({ error: 'Clave de sala incorrecta o faltante. Solicita la clave al anfitrión.' });
        return;
      }
    } else if (roomRow.status === 'ended') {
      await db.update(rooms).set({ status: 'live' }).where(eq(rooms.id, roomRow.id));
      roomRow.status = 'live';
    }

    const guestName = String(req.body?.name || '').trim();
    const displayName = authUser?.name || guestName;
    if (!displayName || displayName.length < 2) {
      res.status(400).json({ error: 'Ingresa tu nombre (mínimo 2 caracteres) para entrar a la sala.' });
      return;
    }

    let roomRole: RoomRole = 'participant';
    if (isOrgHost) {
      roomRole = 'host';
    } else if (roomRow.mode === 'webinar') {
      roomRole = req.body?.requestedRole === 'panelist' && isOrgHost ? 'panelist' : 'viewer';
    } else if (req.body?.requestedRole === 'interpreter' && authUser?.orgId === roomRow.orgId) {
      roomRole = 'interpreter';
    }

    const payload: Omit<RoomTokenPayload, 'exp'> = {
      sub: authUser?.userId || `gst_${crypto.randomUUID().slice(0, 10)}`,
      name: displayName.slice(0, 80),
      orgId: roomRow.orgId,
      roomCode: roomRow.code,
      roomRole,
      avatarUrl: authUser?.avatarUrl || null,
    };

    const joinToken = signHmacToken(payload, 3600 * 4);
    res.json({
      joinToken,
      room: mapRoom(roomRow),
      organization: mapOrgRow(org),
      assignedRole: roomRole,
      iceServers: buildIceServersConfig(process.env),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed generating join token', error);
  }
});

// Room materials upload (metadata/link)
app.post('/api/rooms/:code/materials', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const roomRows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, req.auth!.orgId)))
      .limit(1);

    if (roomRows.length === 0) {
      res.status(404).json({ error: 'Sala no encontrada.' });
      return;
    }
    const title = String(req.body?.title || '').trim().slice(0, 120);
    const fileType = String(req.body?.fileType || 'PDF').trim().slice(0, 20);
    const url = String(req.body?.url || '').trim().slice(0, 400);
    if (!title || !url || (!url.startsWith('https://') && !url.startsWith('http://'))) {
      res.status(400).json({ error: 'Título y URL http/https válidos requeridos.' });
      return;
    }
    const id = `mat_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    await db.insert(roomMaterials).values({
      id,
      roomId: roomRows[0].id,
      title,
      fileType,
      url,
      uploadedBy: req.auth!.name,
      createdAt: now,
    });

    res.status(201).json({
      material: { id, title, file_type: fileType, url, uploaded_by: req.auth!.name, created_at: now },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed adding material', error);
  }
});

// ==========================================
// RECORDINGS, MEDIA STREAMING, ATTENDANCE & AI (GEMINI)
// ==========================================
app.post(
  '/api/rooms/:code/recording-upload',
  express.raw({
    type: ['video/webm', 'video/mp4', 'audio/webm', 'application/octet-stream'],
    limit: '100mb',
  }),
  async (req, res) => {
    try {
      const code = String(req.params.code || '').trim().toUpperCase();
      const roomRows = await db.select().from(rooms).where(sql`UPPER(${rooms.code}) = ${code}`).limit(1);
      if (roomRows.length === 0) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }
      const roomRow = roomRows[0];

      const roomTokenHeader = String(req.headers['x-room-token'] || '').trim();
      const roomPayload = roomTokenHeader ? verifyHmacToken<RoomTokenPayload>(roomTokenHeader) : null;

      let actorName = '';
      let authorized = false;

      if (
        roomPayload &&
        roomPayload.roomCode.toUpperCase() === roomRow.code.toUpperCase() &&
        canPerformRoomAction(roomPayload.roomRole, 'start_recording')
      ) {
        authorized = true;
        actorName = roomPayload.name;
      } else {
        const authHeader = req.headers.authorization || '';
        const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
        const authUser = bearer ? await resolveBearerAuth(bearer) : null;
        if (authUser && authUser.orgId === roomRow.orgId && ['owner', 'admin', 'host'].includes(authUser.role)) {
          authorized = true;
          actorName = authUser.name;
        }
      }

      if (!authorized) {
        res.status(403).json({ error: 'No tienes permiso para guardar grabaciones en esta sala.' });
        return;
      }

      const mediaBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (mediaBuffer.length === 0) {
        res.status(400).json({ error: 'El archivo de grabación está vacío.' });
        return;
      }

      const recId = `rec_${crypto.randomUUID().slice(0, 10)}`;
      const { mimeType, extension } = resolveRecordingExtension(String(req.headers['content-type'] || 'video/webm'));
      const filePath = resolveRecordingFilePath(recId, extension);
      if (!filePath) {
        res.status(400).json({ error: 'Identificador de grabación inválido.' });
        return;
      }

      fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
      fs.writeFileSync(filePath, mediaBuffer);

      const rawDuration = Number(req.headers['x-recording-duration']);
      const durationSec = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(28800, Math.round(rawDuration)) : 15;
      const sizeMb = Math.max(1, Math.ceil(mediaBuffer.length / (1024 * 1024)));

      const msgs = await db
        .select({ senderName: roomMessages.senderName, text: roomMessages.text })
        .from(roomMessages)
        .where(eq(roomMessages.roomId, roomRow.id))
        .orderBy(asc(roomMessages.createdAt))
        .limit(25);

      const transcript =
        msgs.length > 0
          ? msgs.map((m, i) => ({ speaker: m.senderName, timeSec: Math.min(durationSec, (i + 1) * 8), text: m.text }))
          : [{ speaker: actorName, timeSec: 2, text: `Grabación multimedia en vivo de ${roomRow.title}` }];

      const mediaUrl = `/api/recordings/${recId}/media`;
      const createdAt = new Date().toISOString();

      await db.insert(recordings).values({
        id: recId,
        roomId: roomRow.id,
        orgId: roomRow.orgId,
        title: `${roomRow.title} — Grabación en vivo`,
        courseCode: roomRow.courseCode,
        durationSec,
        sizeMb,
        mediaUrl,
        mimeType,
        hasPassword: 0,
        transcriptJson: JSON.stringify(transcript),
        summaryJson: null,
        createdAt,
      });

      await db
        .update(organizations)
        .set({ usedStorageMb: sql`${organizations.usedStorageMb} + ${sizeMb}` })
        .where(eq(organizations.id, roomRow.orgId));

      await recordAuditLog(roomRow.orgId, actorName, 'recording.saved', `${roomRow.code} (${sizeMb} MB)`, req.ip || '127.0.0.1');
      void dispatchOrgWebhooks(roomRow.orgId, 'recording.ready', {
        recordingId: recId,
        roomCode: roomRow.code,
        mediaUrl,
      });

      res.status(201).json({
        recording: {
          id: recId,
          roomId: roomRow.id,
          orgId: roomRow.orgId,
          title: `${roomRow.title} — Grabación en vivo`,
          courseCode: roomRow.courseCode,
          durationSec,
          sizeMb,
          mediaUrl,
          mimeType,
          hasPassword: false,
          expiresAt: null,
          transcript,
          summary: null,
          createdAt,
        },
      });
    } catch (error) {
      handleDbRouteError(res, 'Failed saving recording media', error);
    }
  },
);

app.get('/api/recordings', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(recordings)
      .where(eq(recordings.orgId, req.auth!.orgId))
      .orderBy(desc(recordings.createdAt));

    res.json({
      recordings: rows.map((r) => ({
        id: r.id,
        roomId: r.roomId,
        orgId: r.orgId,
        title: r.title,
        courseCode: r.courseCode,
        durationSec: r.durationSec,
        sizeMb: r.sizeMb,
        mediaUrl: r.mediaUrl,
        mimeType: r.mimeType,
        hasPassword: Boolean(r.hasPassword),
        expiresAt: r.expiresAt,
        transcript: JSON.parse(r.transcriptJson || '[]'),
        summary: r.summaryJson ? JSON.parse(r.summaryJson) : null,
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching recordings', error);
  }
});

app.get('/api/recordings/:id/media', async (req, res) => {
  try {
    const safeId = sanitizeRecordingId(String(req.params.id || ''));
    if (!safeId) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : String(req.query.token || '').trim();
    const authUser = bearer ? await resolveBearerAuth(bearer) : null;
    const roomPayload = !authUser && bearer ? verifyHmacToken<RoomTokenPayload>(bearer) : null;
    const orgId = authUser?.orgId || roomPayload?.orgId || null;

    if (!orgId) {
      res.status(401).json({ error: 'Autenticación requerida para reproducir la grabación.' });
      return;
    }

    const rows = await db
      .select({ id: recordings.id, orgId: recordings.orgId, mimeType: recordings.mimeType })
      .from(recordings)
      .where(and(eq(recordings.id, safeId), eq(recordings.orgId, orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Grabación no encontrada.' });
      return;
    }

    const fileInfo = findExistingRecordingFile(safeId, rows[0].mimeType);
    if (!fileInfo) {
      res.status(404).json({ error: 'Archivo multimedia no disponible en el servidor.' });
      return;
    }

    const stat = fs.statSync(fileInfo.path);
    const total = stat.size;
    const asDownload = req.query.download === '1';

    res.setHeader('Content-Type', fileInfo.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    if (asDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="odisea-${safeId}.${fileInfo.ext}"`);
    }

    const range = req.headers.range;
    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= total) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(fileInfo.path, { start, end }).pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', String(total));
    fs.createReadStream(fileInfo.path).pipe(res);
  } catch (error) {
    handleDbRouteError(res, 'Failed streaming recording media', error);
  }
});

app.delete('/api/recordings/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const recordingId = String(req.params.id || '');
    const rows = await db
      .select({ id: recordings.id, title: recordings.title, mimeType: recordings.mimeType })
      .from(recordings)
      .where(and(eq(recordings.id, recordingId), eq(recordings.orgId, auth.orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Grabación no encontrada.' });
      return;
    }

    const existingFile = findExistingRecordingFile(rows[0].id, rows[0].mimeType);
    if (existingFile && fs.existsSync(existingFile.path)) {
      fs.unlinkSync(existingFile.path);
    }

    await db.delete(recordings).where(eq(recordings.id, rows[0].id));
    await recordAuditLog(auth.orgId, auth.name, 'recording.deleted', rows[0].title, req.ip || '127.0.0.1');
    res.json({ ok: true });
  } catch (error) {
    handleDbRouteError(res, 'Failed deleting recording', error);
  }
});

app.post('/api/ai/summarize/:recordingId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const recordingId = String(req.params.recordingId || '');
    const rows = await db
      .select()
      .from(recordings)
      .where(and(eq(recordings.id, recordingId), eq(recordings.orgId, auth.orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Grabación no encontrada.' });
      return;
    }
    const rec = rows[0];
    const transcript = JSON.parse(rec.transcriptJson || '[]');
    const summary = await summarizeMeetingWithGemini(rec.title, transcript);
    await db.update(recordings).set({ summaryJson: JSON.stringify(summary) }).where(eq(recordings.id, rec.id));
    await recordAuditLog(auth.orgId, auth.name, 'ai.summary_generated', rec.title, req.ip || '127.0.0.1');
    res.json({ summary });
  } catch (err: any) {
    res.status(502).json({
      error: err?.message || 'No se pudo generar el resumen con Gemini en este momento.',
    });
  }
});

app.post('/api/ai/translate', rateLimit(40, 60_000), async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 600);
  const targetLang = String(req.body?.targetLang || 'English').trim().slice(0, 40);
  if (!text) {
    res.status(400).json({ error: 'Texto requerido para traducir.' });
    return;
  }
  try {
    const translated = await translateTextWithGemini(text, targetLang);
    res.json({ translated });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Error al traducir con Gemini.' });
  }
});

app.post('/api/ai/quiz', requireAuth, async (req: AuthedRequest, res) => {
  const topic = String(req.body?.topic || 'Redes y Sistemas Distribuidos').trim().slice(0, 150);
  const context = String(req.body?.context || 'Clase universitaria en tiempo real').trim().slice(0, 800);
  try {
    const questions = await generateClassQuizWithGemini(topic, context);
    res.json({ questions });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'No se pudo generar la evaluación rápida.' });
  }
});

app.get('/api/attendance', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(attendanceLogs)
      .where(eq(attendanceLogs.orgId, req.auth!.orgId))
      .orderBy(desc(attendanceLogs.joinedAt))
      .limit(200);

    res.json({
      attendance: rows.map((a) => ({
        id: a.id,
        roomId: a.roomId,
        roomTitle: a.roomTitle,
        participantName: a.participantName,
        participantEmail: a.participantEmail,
        role: a.role,
        joinedAt: a.joinedAt,
        leftAt: a.leftAt,
        durationSec: a.durationSec,
        attentionScorePct: a.attentionScorePct,
      })),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching attendance', error);
  }
});

// ==========================================
// ADMIN, ANALYTICS, AUDIT & BILLING
// ==========================================
app.get('/api/admin/overview', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const orgId = req.auth!.orgId;
    const orgRows = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    const org = orgRows[0];
    const activeRooms = getActiveLiveRoomsSnapshot(orgId);

    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.orgId, orgId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(60);

    const [attCountRow] = await db
      .select({
        totalSessions: count(),
        uniqueParticipants: countDistinct(attendanceLogs.participantName),
      })
      .from(attendanceLogs)
      .where(eq(attendanceLogs.orgId, orgId));

    const [recCountRow] = await db
      .select({ recordingsCount: count() })
      .from(recordings)
      .where(eq(recordings.orgId, orgId));

    const totalSessions = Number(attCountRow?.totalSessions || 0);
    const uniqueParticipants = Number(attCountRow?.uniqueParticipants || 0);
    const recordingsCount = Number(recCountRow?.recordingsCount || 0);

    const usage = calculateUsageMetrics(
      org.usedMinutes,
      Math.round((org.usedStorageMb / 1024) * 10) / 10,
      org.plan as PlanTier,
    );

    res.json({
      activeRooms,
      auditLogs: logs.map((l) => ({
        id: l.id,
        orgId: l.orgId,
        actorName: l.actorName,
        action: l.action,
        target: l.target,
        ipAddress: l.ipAddress,
        createdAt: l.createdAt,
      })),
      metrics: {
        totalSessions,
        uniqueParticipants,
        recordingsCount,
        avgConnectionQuality: totalSessions > 0 || activeRooms.length > 0 ? 'Óptima' : 'Sin sesiones',
        issueRatePct: '0%',
        peakHours: totalSessions > 0 ? 'Tiempo real' : 'Sin datos',
        devices: totalSessions > 0 || activeRooms.length > 0 ? [{ label: 'Web / Embebido', pct: 100 }] : [],
        countries: [],
      },
      usage,
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching admin overview', error);
  }
});

app.post('/api/admin/rooms/:code/close', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageOrg(auth.role)) {
    res.status(403).json({ error: 'Solo administradores pueden cerrar salas activas.' });
    return;
  }

  try {
    const code = String(req.params.code || '').toUpperCase();
    const roomRows = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, auth.orgId)))
      .limit(1);

    if (roomRows.length === 0) {
      res.status(404).json({ error: 'Sala no encontrada en tu organización.' });
      return;
    }

    await forceCloseLiveRoom(code, auth.name);
    await recordAuditLog(auth.orgId, auth.name, 'room.force_closed', code, req.ip || '127.0.0.1');
    res.json({ ok: true });
  } catch (error) {
    handleDbRouteError(res, 'Failed closing room', error);
  }
});

app.get('/api/billing', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const orgId = req.auth!.orgId;
    const orgRows = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
    const org = orgRows[0];
    const invRows = await db
      .select()
      .from(invoices)
      .where(eq(invoices.orgId, orgId))
      .orderBy(desc(invoices.createdAt));

    res.json({
      plans: Object.values(PLAN_CATALOG),
      currentPlan: org.plan,
      usage: calculateUsageMetrics(
        org.usedMinutes,
        Math.round((org.usedStorageMb / 1024) * 10) / 10,
        org.plan as PlanTier,
      ),
      invoices: invRows.map((i) => ({
        id: i.id,
        orgId: i.orgId,
        number: i.number,
        plan: i.plan,
        amountPen: i.amountPen,
        paymentMethod: i.paymentMethod,
        status: i.status,
        documentType: i.documentType,
        rucOrDni: i.rucOrDni,
        createdAt: i.createdAt,
      })),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching billing', error);
  }
});

app.post('/api/billing/checkout', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageOrg(auth.role)) {
    res.status(403).json({ error: 'Solo administradores pueden gestionar la suscripción.' });
    return;
  }
  const schema = z.object({
    plan: z.enum(['free', 'pro', 'institutional', 'custom']),
    paymentMethod: z.enum(['tarjeta', 'yape', 'plin', 'transferencia']),
    documentType: z.enum(['Boleta', 'Factura']),
    rucOrDni: z.string().max(11).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Verifica el RUC/DNI y método de pago.' });
    return;
  }

  try {
    const d = parsed.data;
    const cleanDoc = d.rucOrDni.replace(/\D/g, '');
    if (d.plan !== 'free') {
      if (d.documentType === 'Factura' && !/^(10|20)\d{9}$/.test(cleanDoc)) {
        res.status(400).json({ error: 'Ingresa un RUC válido de 11 dígitos (inicia con 10 o 20).' });
        return;
      }
      if (d.documentType === 'Boleta' && !/^\d{8}$/.test(cleanDoc)) {
        res.status(400).json({ error: 'Ingresa un DNI válido de 8 dígitos.' });
        return;
      }
    }
    const effectiveDoc = cleanDoc || '00000000';
    const planInfo = PLAN_CATALOG[d.plan];
    const invId = `inv_${crypto.randomUUID().slice(0, 10)}`;
    const prefix = d.documentType === 'Factura' ? 'F001' : 'B001';
    const invNum = `${prefix}-${String(Math.floor(100000 + Math.random() * 899999))}`;
    const now = new Date().toISOString();

    await db.update(organizations).set({ plan: d.plan }).where(eq(organizations.id, auth.orgId));
    await db.insert(invoices).values({
      id: invId,
      orgId: auth.orgId,
      number: invNum,
      plan: d.plan,
      amountPen: planInfo.pricePenMonthly,
      paymentMethod: d.paymentMethod,
      status: 'paid',
      documentType: d.documentType,
      rucOrDni: effectiveDoc,
      createdAt: now,
    });

    await recordAuditLog(auth.orgId, auth.name, 'billing.upgraded', `${d.plan} (${d.paymentMethod})`, req.ip || '127.0.0.1');
    res.status(201).json({
      ok: true,
      invoice: {
        id: invId,
        orgId: auth.orgId,
        number: invNum,
        plan: d.plan,
        amountPen: planInfo.pricePenMonthly,
        paymentMethod: d.paymentMethod,
        status: 'paid',
        documentType: d.documentType,
        rucOrDni: effectiveDoc,
        createdAt: now,
      },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed billing checkout', error);
  }
});

// ==========================================
// DEVELOPER CONSOLE: API KEYS, WEBHOOKS & LTI 1.3
// ==========================================
app.get('/api/developers/keys', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rows = await db
      .select({
        id: apiKeys.id,
        label: apiKeys.label,
        prefix: apiKeys.prefix,
        created_by: apiKeys.createdBy,
        last_used_at: apiKeys.lastUsedAt,
        created_at: apiKeys.createdAt,
      })
      .from(apiKeys)
      .where(eq(apiKeys.orgId, req.auth!.orgId))
      .orderBy(desc(apiKeys.createdAt));

    res.json({ keys: rows });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching API keys', error);
  }
});

app.post('/api/developers/keys', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageOrg(auth.role)) {
    res.status(403).json({ error: 'Solo administradores pueden emitir claves de API.' });
    return;
  }
  const label = String(req.body?.label || '').trim().slice(0, 80);
  if (!label) {
    res.status(400).json({ error: 'Nombre descriptivo requerido.' });
    return;
  }

  try {
    const rawSecret = `odl_live_${crypto.randomBytes(24).toString('hex')}`;
    const prefix = rawSecret.slice(0, 16) + '...';
    const id = `key_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

    await db.insert(apiKeys).values({
      id,
      orgId: auth.orgId,
      label,
      prefix,
      keyHash: hashApiKey(rawSecret),
      createdBy: auth.name,
      createdAt: now,
    });

    await recordAuditLog(auth.orgId, auth.name, 'apikey.created', label, req.ip || '127.0.0.1');
    res.status(201).json({
      id,
      label,
      prefix,
      secretKey: rawSecret,
      createdAt: now,
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed creating API key', error);
  }
});

app.delete('/api/developers/keys/:id', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageOrg(auth.role)) {
    res.status(403).json({ error: 'Permisos insuficientes.' });
    return;
  }

  try {
    const keyId = String(req.params.id || '');
    await db.delete(apiKeys).where(and(eq(apiKeys.id, keyId), eq(apiKeys.orgId, auth.orgId)));
    await recordAuditLog(auth.orgId, auth.name, 'apikey.revoked', keyId, req.ip || '127.0.0.1');
    res.json({ ok: true });
  } catch (error) {
    handleDbRouteError(res, 'Failed revoking API key', error);
  }
});

app.get('/api/developers/webhooks', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const orgId = req.auth!.orgId;
    const hooks = await db
      .select()
      .from(webhooks)
      .where(eq(webhooks.orgId, orgId))
      .orderBy(desc(webhooks.createdAt));
    const deliveries = await db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.orgId, orgId))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(30);

    res.json({
      webhooks: hooks.map((h) => ({
        id: h.id,
        orgId: h.orgId,
        url: h.url,
        events: JSON.parse(h.eventsJson),
        active: Boolean(h.active),
        createdAt: h.createdAt,
      })),
      deliveries: deliveries.map((d) => ({
        id: d.id,
        webhookId: d.webhookId,
        event: d.event,
        statusCode: d.statusCode,
        success: Boolean(d.success),
        payloadPreview: d.payloadPreview,
        createdAt: d.createdAt,
      })),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed listing webhooks', error);
  }
});

app.post('/api/developers/webhooks', requireAuth, async (req: AuthedRequest, res) => {
  const auth = req.auth!;
  if (!canManageOrg(auth.role)) {
    res.status(403).json({ error: 'Permisos insuficientes.' });
    return;
  }
  const url = String(req.body?.url || '').trim();
  const check = validateSafeWebhookUrl(url);
  if (!check.valid) {
    res.status(400).json({ error: check.reason || 'URL de webhook inválida.' });
    return;
  }

  try {
    const events = Array.isArray(req.body?.events) && req.body.events.length > 0 ? req.body.events : ['room.started', 'room.ended'];
    const id = `wh_${crypto.randomUUID().slice(0, 10)}`;
    const secret = `whsec_${crypto.randomBytes(18).toString('hex')}`;
    const now = new Date().toISOString();

    await db.insert(webhooks).values({
      id,
      orgId: auth.orgId,
      url,
      eventsJson: JSON.stringify(events),
      secret,
      active: 1,
      createdAt: now,
    });

    await recordAuditLog(auth.orgId, auth.name, 'webhook.created', url, req.ip || '127.0.0.1');
    res.status(201).json({
      webhook: { id, orgId: auth.orgId, url, events, active: true, createdAt: now },
      signingSecret: secret,
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed creating webhook', error);
  }
});

app.post('/api/developers/webhooks/:deliveryId/retry', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const deliveryId = String(req.params.deliveryId || '');
    const rows = await db
      .select()
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.orgId, auth.orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Entrega de webhook no encontrada.' });
      return;
    }
    await dispatchOrgWebhooks(auth.orgId, rows[0].event, { retryOf: rows[0].id });
    res.json({ ok: true });
  } catch (error) {
    handleDbRouteError(res, 'Failed retrying webhook', error);
  }
});

// LTI 1.3 Endpoints (Canvas / Moodle)
app.get('/api/lti/configs', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const configs = await db.select().from(ltiConfigs).where(eq(ltiConfigs.orgId, req.auth!.orgId));
    res.json({ configs });
  } catch (error) {
    handleDbRouteError(res, 'Failed fetching LTI configs', error);
  }
});

app.post('/api/lti/1.3/simulate-launch', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const auth = req.auth!;
    const courseCode = String(req.body?.courseCode || 'CURSO-101').trim();
    const ltiRole = String(req.body?.ltiRole || 'Learner');
    const userName = String(req.body?.userName || auth.name).trim();

    let roomRows = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.orgId, auth.orgId), eq(rooms.courseCode, courseCode)))
      .limit(1);

    let room = roomRows[0];
    if (!room) {
      const id = `room_${crypto.randomUUID().slice(0, 10)}`;
      const code = `LTI-${courseCode.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`;
      const ltiPasscode = crypto.randomBytes(4).toString('hex').toUpperCase();
      const [inserted] = await db
        .insert(rooms)
        .values({
          id,
          orgId: auth.orgId,
          code,
          title: `Aula ${courseCode} (LTI 1.3)`,
          description: 'Sala lanzada automáticamente desde LMS',
          mode: 'education',
          status: 'live',
          recurrenceRule: 'weekly',
          waitingRoomEnabled: 0,
          passcodeHash: hashPassword(ltiPasscode),
          isLocked: 0,
          e2eeEnabled: 0,
          maxParticipants: 120,
          isPermanent: 1,
          courseCode,
          createdBy: auth.userId,
          createdAt: new Date().toISOString(),
        })
        .returning();
      room = inserted;
    }

    const assignedRole: RoomRole = ltiRole === 'Instructor' ? 'host' : 'participant';
    const joinToken = signHmacToken(
      {
        sub: `lti_${crypto.randomUUID().slice(0, 8)}`,
        name: userName,
        orgId: auth.orgId,
        roomCode: room.code,
        roomRole: assignedRole,
        avatarUrl: null,
      },
      3600,
    );

    await recordAuditLog(auth.orgId, userName, 'lti.launch', `${courseCode} -> ${room.code} (${assignedRole})`, req.ip || '127.0.0.1');
    res.json({
      room: mapRoom(room),
      assignedRole,
      joinToken,
      embedUrl: `/embed/${room.code}?lti=1&role=${assignedRole}`,
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed LTI launch simulation', error);
  }
});

// ==========================================
// PUBLIC VERSIONED DEVELOPER REST API (/api/v1/*)
// ==========================================
app.get('/api/v1/rooms', requireApiKeyOrAuth, rateLimit(100, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const rows = await db
      .select()
      .from(rooms)
      .where(eq(rooms.orgId, orgId))
      .orderBy(desc(rooms.createdAt))
      .limit(limit)
      .offset(offset);

    res.json({
      data: rows.map(mapRoom),
      pagination: { limit, offset, count: rows.length },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 listing rooms', error);
  }
});

app.post('/api/v1/rooms', requireApiKeyOrAuth, rateLimit(60, 60_000), async (req: AuthedRequest, res) => {
  const orgId = req.apiOrgId!;
  const title = String(req.body?.title || '').trim();
  if (!title) {
    res.status(400).json({ error: { code: 'invalid_input', message: 'El campo title es obligatorio.' } });
    return;
  }

  try {
    const mode = ['meeting', 'education', 'webinar'].includes(req.body?.mode) ? req.body.mode : 'meeting';
    const id = `room_${crypto.randomUUID().slice(0, 10)}`;
    const code = `API-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;
    const now = new Date().toISOString();
    const rawPasscode =
      typeof req.body?.passcode === 'string' && req.body.passcode.trim().length >= 4
        ? req.body.passcode.trim()
        : crypto.randomBytes(3).toString('hex').toUpperCase();

    const [created] = await db
      .insert(rooms)
      .values({
        id,
        orgId,
        code,
        title,
        description: String(req.body?.description || ''),
        mode,
        status: 'live',
        recurrenceRule: 'none',
        waitingRoomEnabled: 0,
        passcodeHash: hashPassword(rawPasscode),
        maxParticipants: Number(req.body?.maxParticipants) || 100,
        createdBy: 'api_key',
        createdAt: now,
      })
      .returning();

    res.status(201).json({ data: mapRoom(created), generatedPasscode: rawPasscode });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 creating room', error);
  }
});

app.get('/api/v1/rooms/:code', requireApiKeyOrAuth, rateLimit(120, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const code = String(req.params.code || '').trim().toUpperCase();
    const rows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: { code: 'room_not_found', message: 'Sala no encontrada en tu organización.' } });
      return;
    }
    const roomRow = rows[0];
    const live = getLiveRoomDetails(roomRow.code);
    res.json({
      data: {
        ...mapRoom(roomRow),
        live: {
          active: live.active,
          participantCount: live.participantCount,
          waitingCount: live.waitingCount,
          isRecording: live.isRecording,
        },
      },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 fetching room', error);
  }
});

app.patch('/api/v1/rooms/:code', requireApiKeyOrAuth, rateLimit(60, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const code = String(req.params.code || '').trim().toUpperCase();
    const rows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: { code: 'room_not_found', message: 'Sala no encontrada.' } });
      return;
    }
    const roomRow = rows[0];

    const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim() : roomRow.title;
    const description = typeof req.body?.description === 'string' ? req.body.description : roomRow.description;
    const waitingRoomEnabled =
      typeof req.body?.waitingRoomEnabled === 'boolean' ? (req.body.waitingRoomEnabled ? 1 : 0) : roomRow.waitingRoomEnabled;
    const isLocked = typeof req.body?.isLocked === 'boolean' ? (req.body.isLocked ? 1 : 0) : roomRow.isLocked;
    const allowChat = typeof req.body?.allowChat === 'boolean' ? (req.body.allowChat ? 1 : 0) : roomRow.allowChat;
    const allowScreenShare =
      typeof req.body?.allowScreenShare === 'boolean' ? (req.body.allowScreenShare ? 1 : 0) : roomRow.allowScreenShare;
    const maxParticipants =
      typeof req.body?.maxParticipants === 'number'
        ? Math.max(2, Math.min(2000, Math.round(req.body.maxParticipants)))
        : roomRow.maxParticipants;

    const [updated] = await db
      .update(rooms)
      .set({
        title,
        description,
        waitingRoomEnabled,
        isLocked,
        allowChat,
        allowScreenShare,
        maxParticipants,
      })
      .where(eq(rooms.id, roomRow.id))
      .returning();

    await recordAuditLog(orgId, 'API v1', 'room.updated', roomRow.code, req.ip || '127.0.0.1');
    res.json({ data: mapRoom(updated) });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 patching room', error);
  }
});

app.delete('/api/v1/rooms/:code', requireApiKeyOrAuth, rateLimit(40, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const code = String(req.params.code || '').trim().toUpperCase();
    const rows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: { code: 'room_not_found', message: 'Sala no encontrada.' } });
      return;
    }
    const roomRow = rows[0];
    await forceCloseLiveRoom(roomRow.code, 'API v1');
    await db.delete(rooms).where(and(eq(rooms.id, roomRow.id), eq(rooms.orgId, orgId)));
    await recordAuditLog(orgId, 'API v1', 'room.deleted', roomRow.code, req.ip || '127.0.0.1');
    res.json({ ok: true, deletedCode: roomRow.code });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 deleting room', error);
  }
});

app.get('/api/v1/rooms/:code/participants', requireApiKeyOrAuth, rateLimit(120, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const code = String(req.params.code || '').trim().toUpperCase();
    const rows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: { code: 'room_not_found', message: 'Sala no encontrada.' } });
      return;
    }
    const live = getLiveRoomDetails(rows[0].code);
    res.json({
      data: {
        roomCode: rows[0].code,
        active: live.active,
        participantCount: live.participantCount,
        waitingCount: live.waitingCount,
        participants: live.participants,
        waiting: live.waiting,
      },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 fetching participants', error);
  }
});

app.post('/api/v1/rooms/:code/tokens', requireApiKeyOrAuth, rateLimit(100, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const code = String(req.params.code || '').trim().toUpperCase();
    const rows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: { code: 'room_not_found', message: 'Sala no encontrada en tu organización.' } });
      return;
    }
    const roomRow = rows[0];
    const participantName = String(req.body?.participantName || 'Usuario App').trim().slice(0, 80);
    const role: RoomRole = ['host', 'cohost', 'panelist', 'participant', 'viewer', 'interpreter'].includes(req.body?.role)
      ? req.body.role
      : 'participant';
    const ttlSec = Math.min(86400, Math.max(300, Number(req.body?.ttlSec) || 7200));

    const joinToken = signHmacToken(
      {
        sub: `app_${crypto.randomUUID().slice(0, 10)}`,
        name: participantName,
        orgId,
        roomCode: roomRow.code,
        roomRole: role,
        avatarUrl: null,
      },
      ttlSec,
    );
    const baseUrl = getBaseUrl(req);
    const wsUrl = `${baseUrl.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(joinToken)}`;

    res.status(201).json({
      data: {
        roomCode: roomRow.code,
        role,
        joinToken,
        wsUrl,
        embedUrl: `${baseUrl}/embed/${roomRow.code}?token=${encodeURIComponent(joinToken)}`,
        iceServers: buildIceServersConfig(process.env),
        expiresInSec: ttlSec,
      },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 generating room token', error);
  }
});

app.get('/api/v1/recordings', requireApiKeyOrAuth, rateLimit(80, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const rows = await db
      .select()
      .from(recordings)
      .where(eq(recordings.orgId, orgId))
      .orderBy(desc(recordings.createdAt))
      .limit(limit)
      .offset(offset);

    res.json({
      data: rows.map((r) => ({
        id: r.id,
        roomId: r.roomId,
        title: r.title,
        courseCode: r.courseCode,
        durationSec: r.durationSec,
        sizeMb: r.sizeMb,
        mediaUrl: r.mediaUrl,
        mimeType: r.mimeType,
        summary: r.summaryJson ? JSON.parse(r.summaryJson) : null,
        transcript: JSON.parse(r.transcriptJson || '[]'),
        createdAt: r.createdAt,
      })),
      pagination: { limit, offset, count: rows.length },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 fetching recordings', error);
  }
});

app.get('/api/v1/attendance', requireApiKeyOrAuth, rateLimit(80, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const rows = await db
      .select()
      .from(attendanceLogs)
      .where(eq(attendanceLogs.orgId, orgId))
      .orderBy(desc(attendanceLogs.joinedAt))
      .limit(limit);

    res.json({
      data: rows.map((a) => ({
        id: a.id,
        roomId: a.roomId,
        roomTitle: a.roomTitle,
        participantName: a.participantName,
        participantEmail: a.participantEmail,
        role: a.role,
        joinedAt: a.joinedAt,
        leftAt: a.leftAt,
        durationSec: a.durationSec,
        attentionScorePct: a.attentionScorePct,
      })),
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 fetching attendance', error);
  }
});

// Límite alto a propósito: un WordPress o LMS pide los accesos de toda una clase desde una sola IP.
app.post('/api/v1/embed-sessions', requireApiKeyOrAuth, rateLimit(600, 60_000), async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const roomCode = String(req.body?.roomCode || '').trim().toUpperCase();
    const participantName = String(req.body?.participantName || 'Usuario Externo').trim();
    const role: RoomRole = ['host', 'cohost', 'panelist', 'participant', 'viewer', 'interpreter'].includes(req.body?.role)
      ? req.body.role
      : 'participant';
    const origin = String(req.body?.origin || '');

    const roomRows = await db
      .select()
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${roomCode}`, eq(rooms.orgId, orgId)))
      .limit(1);

    if (roomRows.length === 0) {
      res.status(404).json({ error: { code: 'room_not_found', message: 'La sala no pertenece a tu organización.' } });
      return;
    }
    const roomRow = roomRows[0];
    const orgRows = await db
      .select({ allowedDomainsJson: organizations.allowedDomainsJson })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);

    if (origin && !isOriginAllowed(origin, JSON.parse(orgRows[0]?.allowedDomainsJson || '[]'))) {
      res.status(403).json({ error: { code: 'origin_forbidden', message: 'Dominio no autorizado en la organización.' } });
      return;
    }

    const token = signHmacToken(
      {
        sub: `emb_${crypto.randomUUID().slice(0, 10)}`,
        name: participantName,
        orgId,
        roomCode: roomRow.code,
        roomRole: role,
        avatarUrl: null,
      },
      3600 * 2,
    );

    res.status(201).json({
      data: {
        roomCode: roomRow.code,
        token,
        embedUrl: `${getBaseUrl(req)}/embed/${roomRow.code}?token=${encodeURIComponent(token)}`,
        expiresInSec: 7200,
      },
    });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 embed session', error);
  }
});

app.post('/api/v1/rooms/:code/moderate', requireApiKeyOrAuth, async (req: AuthedRequest, res) => {
  try {
    const orgId = req.apiOrgId!;
    const code = String(req.params.code || '').toUpperCase();
    const rows = await db
      .select({ id: rooms.id })
      .from(rooms)
      .where(and(sql`UPPER(${rooms.code}) = ${code}`, eq(rooms.orgId, orgId)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: { code: 'room_not_found', message: 'Sala no encontrada.' } });
      return;
    }
    const ok = hostControlViaApi(code, req.body?.action, req.body?.targetId, req.body?.role);
    res.json({ ok });
  } catch (error) {
    handleDbRouteError(res, 'Failed v1 moderation', error);
  }
});

app.get('/api/v1/openapi.json', (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.json({
    openapi: '3.1.0',
    info: {
      title: 'Odisea Live REST API',
      version: '1.0.0',
      description:
        'API oficial de Odisea Live (OdiseaCloud) para gestión de salas, tokens WebRTC/WebSocket, moderación, grabaciones, asistencia y sesiones embebidas.',
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
        BearerAuth: { type: 'http', scheme: 'bearer' },
      },
    },
    security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
    paths: {
      '/api/v1/rooms': {
        get: { summary: 'Listar salas de la organización', parameters: [{ name: 'limit', in: 'query' }, { name: 'offset', in: 'query' }] },
        post: { summary: 'Crear sala (reunión, clase o webinar)' },
      },
      '/api/v1/rooms/{code}': {
        get: { summary: 'Obtener detalle de sala y participantes en vivo' },
        patch: { summary: 'Actualizar configuración o bloqueo de sala' },
        delete: { summary: 'Cerrar sesión activa y eliminar sala' },
      },
      '/api/v1/rooms/{code}/tokens': {
        post: { summary: 'Emitir joinToken, URL WebSocket (/ws) e ICE servers para app nativa o cliente externo' },
      },
      '/api/v1/rooms/{code}/participants': {
        get: { summary: 'Listar participantes conectados y sala de espera en tiempo real' },
      },
      '/api/v1/rooms/{code}/moderate': {
        post: { summary: 'Control remoto de anfitrión (muteAll, kick, setRole)' },
      },
      '/api/v1/embed-sessions': {
        post: { summary: 'Emitir token temporal y URL embebida validando origen padre' },
      },
      '/api/v1/recordings': {
        get: { summary: 'Listar grabaciones, transcripciones y resúmenes IA' },
      },
      '/api/v1/attendance': {
        get: { summary: 'Consultar registros de asistencia y permanencia' },
      },
    },
  });
});

// ==========================================
// EMBED SDK SCRIPT (/embed-sdk/odisea-embed.js)
// ==========================================
app.get('/embed-sdk/odisea-embed.js', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const sdkCode = `(function (global) {
  function OdiseaEmbed(options) {
    if (!options || !options.container || !options.roomCode) {
      throw new Error('OdiseaEmbed requiere container y roomCode.');
    }
    this.options = options;
    this.baseUrl = options.baseUrl || '${baseUrl}';
    this.handlers = {};
    var el = typeof options.container === 'string' ? document.querySelector(options.container) : options.container;
    if (!el) throw new Error('Contenedor no encontrado.');
    var iframe = document.createElement('iframe');
    var params = new URLSearchParams();
    if (options.token) params.set('token', options.token);
    if (options.layout) params.set('layout', options.layout);
    if (options.lang) params.set('lang', options.lang);
    if (options.accentColor) params.set('accent', options.accentColor);
    params.set('parentOrigin', window.location.origin);
    iframe.src = this.baseUrl + '/embed/' + encodeURIComponent(options.roomCode) + '?' + params.toString();
    iframe.allow = 'camera; microphone; display-capture; fullscreen; autoplay';
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';
    iframe.style.borderRadius = '12px';
    el.innerHTML = '';
    el.appendChild(iframe);
    this.iframe = iframe;
    var self = this;
    this._onMessage = function (ev) {
      if (ev.origin !== new URL(self.baseUrl).origin) return;
      if (!ev.data || ev.data.source !== 'odisea-live-embed') return;
      if (typeof options.onEvent === 'function') options.onEvent(ev.data.event, ev.data.payload);
      var list = self.handlers[ev.data.event] || [];
      list.forEach(function (fn) { fn(ev.data.payload); });
    };
    window.addEventListener('message', this._onMessage);
  }
  OdiseaEmbed.prototype.on = function (event, fn) {
    this.handlers[event] = this.handlers[event] || [];
    this.handlers[event].push(fn);
    return this;
  };
  OdiseaEmbed.prototype._send = function (command, payload) {
    if (!this.iframe || !this.iframe.contentWindow) return;
    this.iframe.contentWindow.postMessage({ source: 'odisea-host-app', command: command, payload: payload || {} }, new URL(this.baseUrl).origin);
  };
  OdiseaEmbed.prototype.mute = function (muted) { this._send('mute', { muted: muted !== false }); };
  OdiseaEmbed.prototype.toggleChat = function () { this._send('toggleChat'); };
  OdiseaEmbed.prototype.setLayout = function (layout) { this._send('setLayout', { layout: layout }); };
  OdiseaEmbed.prototype.leave = function () { this._send('leave'); };
  OdiseaEmbed.prototype.destroy = function () {
    window.removeEventListener('message', this._onMessage);
    if (this.iframe && this.iframe.parentNode) this.iframe.parentNode.removeChild(this.iframe);
  };
  global.OdiseaEmbed = OdiseaEmbed;
})(window);`;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.send(sdkCode);
});

// ==========================================
// SERVER BOOTSTRAP + VITE / STATIC + WS
// ==========================================
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const server = http.createServer(app);
  setupRealtimeWebSocket(server);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html') || filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith('.webmanifest')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (path.dirname(filePath) === path.join(distDir, 'assets')) {
            // Vite añade un hash al nombre, así que estos archivos nunca cambian.
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/assets/') ||
        req.path.startsWith('/src/') ||
        /\.(?:js|mjs|css|map|png|jpg|jpeg|webp|svg|ico|woff2?|json)$/i.test(req.path)
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Odisea Live server listening on http://0.0.0.0:${PORT}`);
    });
    return;
  }

  app.get('/manifest.webmanifest', (_req, res) => {
    res.type('application/manifest+json').json({
      id: '/',
      name: 'Odisea Live — Videoconferencia y Aulas',
      short_name: 'Odisea Live',
      description: 'Videoconferencia en tiempo real, aulas virtuales LTI 1.3 y salas protegidas por clave.',
      theme_color: '#04122b',
      background_color: '#04122b',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      icons: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    });
  });

  const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
    createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    }),
  );

  vitePromise.catch((err) => {
    console.error('Failed to initialize Vite dev middleware:', err);
  });

  app.use(async (req, res, next) => {
    if (req.originalUrl.startsWith('/api/') || req.originalUrl.startsWith('/embed-sdk/') || req.originalUrl === '/manifest.webmanifest') {
      next();
      return;
    }
    try {
      const vite = await vitePromise;
      vite.middlewares(req, res, next);
    } catch (e) {
      next(e);
    }
  });

  app.use('*', async (req, res, next) => {
    if (req.originalUrl.startsWith('/api/') || req.originalUrl.startsWith('/embed-sdk/') || req.originalUrl === '/manifest.webmanifest') {
      next();
      return;
    }
    try {
      const vite = await vitePromise;
      const htmlPath = path.resolve(process.cwd(), 'index.html');
      let template = fs.readFileSync(htmlPath, 'utf-8');
      template = await vite.transformIndexHtml(req.originalUrl, template);
      if (!template.includes('rel="manifest"')) {
        template = template.replace('</head>', '  <link rel="manifest" href="/manifest.webmanifest" />\n  </head>');
      }
      res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
    } catch (e) {
      next(e);
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Odisea Live server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
