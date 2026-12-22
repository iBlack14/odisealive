import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { auditLogs, organizations, users } from './schema.ts';
import type { OrgRole, Organization, PlanTier, User } from '../shared/types.ts';

export function mapOrgRow(row: typeof organizations.$inferSelect): Organization {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    plan: row.plan as PlanTier,
    accentColor: row.accentColor,
    logoUrl: row.logoUrl,
    customDomain: row.customDomain,
    hideOdiseaBrand: Boolean(row.hideOdiseaBrand),
    retentionDays: row.retentionDays,
    ssoEnabled: Boolean(row.ssoEnabled),
    allowedDomains: JSON.parse(row.allowedDomainsJson || '["localhost"]'),
    createdAt: row.createdAt,
  };
}

export function mapUserRow(row: typeof users.$inferSelect): User {
  return {
    id: row.id,
    orgId: row.orgId,
    email: row.email,
    name: row.name,
    role: row.role as OrgRole,
    avatarUrl: row.avatarUrl,
    twoFactorEnabled: Boolean(row.twoFactorEnabled),
    createdAt: row.createdAt,
  };
}

export async function recordAuditLog(
  orgId: string,
  actorName: string,
  action: string,
  target: string,
  ipAddress = '127.0.0.1',
) {
  try {
    const id = `aud_${crypto.randomUUID().slice(0, 12)}`;
    await db.insert(auditLogs).values({
      id,
      orgId,
      actorName,
      action,
      target,
      ipAddress,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Database audit log insert failed:', error);
  }
}

export async function getUserAndOrgByUid(uid: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .innerJoin(organizations, eq(users.orgId, organizations.id))
      .where(eq(users.uid, uid))
      .limit(1);

    if (rows.length === 0) return null;
    return {
      user: rows[0].users,
      organization: rows[0].organizations,
    };
  } catch (error) {
    console.error('Database user lookup by uid failed:', error);
    throw new Error('Error al consultar la cuenta en la base de datos.', { cause: error });
  }
}

export async function getUserAndOrgById(userId: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .innerJoin(organizations, eq(users.orgId, organizations.id))
      .where(eq(users.id, userId))
      .limit(1);

    if (rows.length === 0) return null;
    return {
      user: rows[0].users,
      organization: rows[0].organizations,
    };
  } catch (error) {
    console.error('Database user lookup by id failed:', error);
    throw new Error('Error al consultar la cuenta en la base de datos.', { cause: error });
  }
}

export async function upsertGoogleUser(params: {
  uid: string;
  email: string;
  name?: string | null;
  avatarUrl?: string | null;
  orgName?: string | null;
}) {
  const cleanEmail = params.email.trim().toLowerCase();
  const displayName = (params.name || cleanEmail.split('@')[0] || 'Usuario').trim().slice(0, 80);

  try {
    // 1. Check if Firebase UID already exists
    const existingByUid = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);
    if (existingByUid.length > 0) {
      const updatedUsers = await db
        .insert(users)
        .values({
          id: existingByUid[0].id,
          uid: params.uid,
          orgId: existingByUid[0].orgId,
          email: cleanEmail,
          name: displayName,
          role: existingByUid[0].role,
          avatarUrl: params.avatarUrl ?? existingByUid[0].avatarUrl,
          createdAt: existingByUid[0].createdAt,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: cleanEmail,
            name: displayName,
            avatarUrl: params.avatarUrl ?? existingByUid[0].avatarUrl,
          },
        })
        .returning();

      const orgRows = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, updatedUsers[0].orgId))
        .limit(1);

      return {
        user: mapUserRow(updatedUsers[0]),
        organization: mapOrgRow(orgRows[0]),
        isNew: false,
      };
    }

    // 2. Check if an email/password account already exists with this email -> link Firebase UID
    const existingByEmail = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
    if (existingByEmail.length > 0) {
      const linkedUsers = await db
        .update(users)
        .set({
          uid: params.uid,
          name: existingByEmail[0].name || displayName,
          avatarUrl: params.avatarUrl ?? existingByEmail[0].avatarUrl,
        })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();

      const orgRows = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, linkedUsers[0].orgId))
        .limit(1);

      return {
        user: mapUserRow(linkedUsers[0]),
        organization: mapOrgRow(orgRows[0]),
        isNew: false,
      };
    }

    // 3. Brand new user -> provision default organization + atomic user insert
    const now = new Date().toISOString();
    const orgId = `org_${crypto.randomUUID().slice(0, 10)}`;
    const resolvedOrgName = (params.orgName || `Espacio de ${displayName}`).trim().slice(0, 80);
    const slugBase = resolvedOrgName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'org';
    const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;

    const [createdOrg] = await db
      .insert(organizations)
      .values({
        id: orgId,
        slug,
        name: resolvedOrgName,
        plan: 'free',
        accentColor: '#0866f5',
        allowedDomainsJson: '["localhost","127.0.0.1"]',
        createdAt: now,
      })
      .returning();

    const userId = `usr_${crypto.randomUUID().slice(0, 10)}`;
    const [createdUser] = await db
      .insert(users)
      .values({
        id: userId,
        uid: params.uid,
        orgId: createdOrg.id,
        email: cleanEmail,
        name: displayName,
        role: 'owner',
        passwordHash: null,
        avatarUrl: params.avatarUrl ?? null,
        twoFactorEnabled: 0,
        isDemoSandbox: 0,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          name: displayName,
          avatarUrl: params.avatarUrl ?? null,
        },
      })
      .returning();

    return {
      user: mapUserRow(createdUser),
      organization: mapOrgRow(createdOrg),
      isNew: true,
    };
  } catch (error) {
    console.error('Database Google user upsert failed:', error);
    throw new Error('No se pudo sincronizar tu cuenta con la base de datos.', { cause: error });
  }
}
