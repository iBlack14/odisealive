import crypto from 'node:crypto';
import type {
  IceServerConfig,
  OrgRole,
  ParticipantState,
  PlanQuota,
  PlanTier,
  Room,
  RoomRole,
} from './types';

export const PLAN_CATALOG: Record<PlanTier, PlanQuota> = {
  free: {
    tier: 'free',
    label: 'Gratuito',
    pricePenMonthly: 0,
    maxParticipantsPerRoom: 25,
    maxDurationMinutes: 60,
    monthlyParticipantMinutes: 2500,
    storageGb: 2,
    allowWhiteLabel: false,
    allowLti: false,
  },
  pro: {
    tier: 'pro',
    label: 'Profesional',
    pricePenMonthly: 149,
    maxParticipantsPerRoom: 150,
    maxDurationMinutes: 480,
    monthlyParticipantMinutes: 25000,
    storageGb: 50,
    allowWhiteLabel: true,
    allowLti: true,
  },
  institutional: {
    tier: 'institutional',
    label: 'Institucional',
    pricePenMonthly: 499,
    maxParticipantsPerRoom: 500,
    maxDurationMinutes: 720,
    monthlyParticipantMinutes: 120000,
    storageGb: 250,
    allowWhiteLabel: true,
    allowLti: true,
  },
  custom: {
    tier: 'custom',
    label: 'A medida',
    pricePenMonthly: 1290,
    maxParticipantsPerRoom: 2000,
    maxDurationMinutes: 1440,
    monthlyParticipantMinutes: 500000,
    storageGb: 1000,
    allowWhiteLabel: true,
    allowLti: true,
  },
};

export type RoomAction =
  | 'mute_all'
  | 'mute_one'
  | 'kick'
  | 'lock_room'
  | 'admit_waiting'
  | 'manage_breakouts'
  | 'start_recording'
  | 'send_chat'
  | 'share_screen'
  | 'speak'
  | 'broadcast_interpretation'
  | 'transfer_host'
  | 'end_room';

const ROOM_ROLE_PERMISSIONS: Record<RoomRole, Set<RoomAction>> = {
  host: new Set([
    'mute_all',
    'mute_one',
    'kick',
    'lock_room',
    'admit_waiting',
    'manage_breakouts',
    'start_recording',
    'send_chat',
    'share_screen',
    'speak',
    'transfer_host',
    'end_room',
  ]),
  cohost: new Set([
    'mute_all',
    'mute_one',
    'kick',
    'lock_room',
    'admit_waiting',
    'manage_breakouts',
    'start_recording',
    'send_chat',
    'share_screen',
    'speak',
  ]),
  panelist: new Set(['send_chat', 'share_screen', 'speak']),
  participant: new Set(['send_chat', 'share_screen', 'speak']),
  viewer: new Set(['send_chat']),
  interpreter: new Set(['send_chat', 'speak', 'broadcast_interpretation']),
};

export function canPerformRoomAction(role: RoomRole, action: RoomAction): boolean {
  return ROOM_ROLE_PERMISSIONS[role]?.has(action) ?? false;
}

export function canManageOrg(role: OrgRole): boolean {
  return role === 'owner' || role === 'admin';
}

export function isOriginAllowed(origin: string | null | undefined, allowedDomains: string[]): boolean {
  if (!origin) return false;
  let hostname = '';
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    hostname = parsed.hostname.toLowerCase();
  } catch {
    return false;
  }

  return allowedDomains.some((raw) => {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) return false;
    if (pattern === hostname) return true;
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(1); // '.example.com'
      return hostname.endsWith(suffix) && hostname.length > suffix.length;
    }
    return false;
  });
}

export function validateSafeWebhookUrl(rawUrl: string): { valid: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { valid: false, reason: 'URL inválida' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Solo se permiten esquemas http o https' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host === '169.254.169.254'
  ) {
    return { valid: false, reason: 'No se permiten direcciones internas o de loopback' };
  }

  const ipv4Match = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ipv4Match) {
    const [, aStr, bStr] = ipv4Match;
    const a = Number(aStr);
    const b = Number(bStr);
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { valid: false, reason: 'Dirección IP privada bloqueada por seguridad' };
    }
  }

  return { valid: true };
}

export function signWebhookPayload(payloadJson: string, secret: string, timestampSec: number): string {
  const signedContent = `${timestampSec}.${payloadJson}`;
  return crypto.createHmac('sha256', secret).update(signedContent).digest('hex');
}

export function verifyWebhookSignature(
  payloadJson: string,
  secret: string,
  timestampSec: number,
  signatureHex: string,
): boolean {
  const expected = signWebhookPayload(payloadJson, secret, timestampSec);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signatureHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface AdaptiveMediaProfile {
  tier: 'hd' | 'sd' | 'low' | 'audio_only';
  videoWidth: number;
  videoHeight: number;
  frameRate: number;
  videoEnabled: boolean;
  label: string;
}

export function computeAdaptiveMediaProfile(
  bandwidthKbps: number,
  packetLossPct: number,
  dataSaver: boolean,
): AdaptiveMediaProfile {
  if (dataSaver || bandwidthKbps < 180 || packetLossPct >= 14) {
    return {
      tier: 'audio_only',
      videoWidth: 0,
      videoHeight: 0,
      frameRate: 0,
      videoEnabled: false,
      label: 'Solo audio (ahorro de datos)',
    };
  }
  if (bandwidthKbps < 450 || packetLossPct >= 7) {
    return {
      tier: 'low',
      videoWidth: 426,
      videoHeight: 240,
      frameRate: 15,
      videoEnabled: true,
      label: '240p · Red inestable',
    };
  }
  if (bandwidthKbps < 1100 || packetLossPct >= 3) {
    return {
      tier: 'sd',
      videoWidth: 854,
      videoHeight: 480,
      frameRate: 24,
      videoEnabled: true,
      label: '480p · Estándar',
    };
  }
  return {
    tier: 'hd',
    videoWidth: 1280,
    videoHeight: 720,
    frameRate: 30,
    videoEnabled: true,
    label: '720p HD · Óptima',
  };
}

export function paginateParticipants(
  participants: ParticipantState[],
  page: number,
  pageSize: number,
  pinnedIds: string[],
  activeSpeakerId: string | null,
): { visible: ParticipantState[]; totalPages: number; currentPage: number } {
  const safeSize = Math.max(1, pageSize);
  const sorted = [...participants].sort((a, b) => {
    const aPinned = pinnedIds.includes(a.id) ? 2 : a.id === activeSpeakerId ? 1 : 0;
    const bPinned = pinnedIds.includes(b.id) ? 2 : b.id === activeSpeakerId ? 1 : 0;
    if (aPinned !== bPinned) return bPinned - aPinned;
    if (a.screenSharing !== b.screenSharing) return a.screenSharing ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / safeSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * safeSize;
  return {
    visible: sorted.slice(start, start + safeSize),
    totalPages,
    currentPage,
  };
}

export function calculateUsageMetrics(usedMinutes: number, usedStorageGb: number, planTier: PlanTier) {
  const quota = PLAN_CATALOG[planTier];
  const minutesPct = Math.min(100, Math.round((usedMinutes / quota.monthlyParticipantMinutes) * 100));
  const storagePct = Math.min(100, Math.round((usedStorageGb / quota.storageGb) * 100));
  const nearLimit = minutesPct >= 85 || storagePct >= 85;
  const exceeded = usedMinutes >= quota.monthlyParticipantMinutes || usedStorageGb >= quota.storageGb;
  return {
    quota,
    usedMinutes,
    usedStorageGb,
    minutesPct,
    storagePct,
    nearLimit,
    exceeded,
  };
}

export function generateIcsCalendarInvite(room: Room, baseUrl: string): string {
  const startDate = room.scheduledAt ? new Date(room.scheduledAt) : new Date();
  const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
  const fmt = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const joinUrl = `${baseUrl.replace(/\/$/, '')}/?join=${encodeURIComponent(room.code)}`;
  const safeTitle = room.title.replace(/[\r\n]/g, ' ');
  const safeDesc = `${room.description || 'Reunión en Odisea Live'} — Enlace: ${joinUrl}`.replace(/[\r\n]/g, ' ');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OdiseaCloud//Odisea Live//ES',
    'BEGIN:VEVENT',
    `UID:${room.id}@odisealive.pe`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(startDate)}`,
    `DTEND:${fmt(endDate)}`,
    `SUMMARY:${safeTitle}`,
    `DESCRIPTION:${safeDesc}`,
    `LOCATION:${joinUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function buildIceServersConfig(env: {
  TURN_SERVER_URL?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}): IceServerConfig[] {
  const servers: IceServerConfig[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  const turnUrl = env.TURN_SERVER_URL?.trim();
  const username = env.TURN_USERNAME?.trim();
  const credential = env.TURN_CREDENTIAL?.trim();
  if (
    turnUrl &&
    (turnUrl.startsWith('turn:') || turnUrl.startsWith('turns:')) &&
    username &&
    credential
  ) {
    servers.push({
      urls: turnUrl,
      username,
      credential,
    });
  }
  return servers;
}

export function sanitizeRecordingId(rawId: string): string | null {
  const trimmed = rawId.trim();
  if (!/^rec_[a-zA-Z0-9_-]{6,40}$/.test(trimmed)) return null;
  return trimmed;
}

export function resolveRecordingExtension(rawMime: string | undefined | null): {
  mimeType: string;
  extension: 'webm' | 'mp4';
} {
  const normalized = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (normalized === 'video/mp4') {
    return { mimeType: 'video/mp4', extension: 'mp4' };
  }
  if (normalized === 'audio/webm') {
    return { mimeType: 'audio/webm', extension: 'webm' };
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

export function buildDirectInviteUrl(origin: string, roomCode: string, directInviteToken?: string | null): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanCode = encodeURIComponent(roomCode.trim().toUpperCase());
  const cleanToken = typeof directInviteToken === 'string' ? directInviteToken.trim() : '';
  if (cleanToken) {
    return `${cleanOrigin}/?join=${cleanCode}&t=${encodeURIComponent(cleanToken)}`;
  }
  return `${cleanOrigin}/?join=${cleanCode}`;
}

export function parseDirectJoinLocation(
  pathname: string,
  search: string,
): { roomCode: string | null; directInviteToken: string | null } {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const tokenParam = params.get('t')?.trim() || null;

  if (pathname.startsWith('/invite/')) {
    const rawSegment = pathname.replace('/invite/', '').split('/')[0] || '';
    const decoded = decodeURIComponent(rawSegment).trim().toUpperCase();
    return {
      roomCode: decoded || null,
      directInviteToken: tokenParam,
    };
  }

  const joinParam = params.get('join')?.trim().toUpperCase() || '';
  return {
    roomCode: joinParam || null,
    directInviteToken: joinParam ? tokenParam : null,
  };
}

export function computePeruvianTaxBreakdown(totalPen: number): {
  subtotalPen: number;
  igvPen: number;
  totalPen: number;
} {
  const safeTotal = Math.max(0, Math.round(totalPen * 100) / 100);
  const subtotalPen = Math.round((safeTotal / 1.18) * 100) / 100;
  const igvPen = Math.round((safeTotal - subtotalPen) * 100) / 100;
  return { subtotalPen, igvPen, totalPen: safeTotal };
}

export function validatePeruTaxDocument(
  documentType: 'Boleta' | 'Factura',
  rawValue: string,
): { valid: boolean; digits: string; reason?: string } {
  const digits = rawValue.replace(/\D/g, '');
  if (documentType === 'Factura') {
    if (digits.length !== 11) {
      return { valid: false, digits, reason: 'El RUC debe tener 11 dígitos.' };
    }
    if (!digits.startsWith('10') && !digits.startsWith('20')) {
      return { valid: false, digits, reason: 'El RUC peruano debe iniciar con 10 o 20.' };
    }
    return { valid: true, digits };
  }
  if (digits.length !== 8) {
    return { valid: false, digits, reason: 'El DNI debe tener 8 dígitos.' };
  }
  return { valid: true, digits };
}

export function formatCardNumberInput(rawValue: string): string {
  const digits = rawValue.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function detectCardBrand(rawValue: string): 'Visa' | 'Mastercard' | 'Amex' | 'Tarjeta' {
  const digits = rawValue.replace(/\D/g, '');
  if (digits.startsWith('4')) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Tarjeta';
}
