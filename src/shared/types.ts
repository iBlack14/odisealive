export type OrgRole = 'owner' | 'admin' | 'host' | 'member';
export type RoomRole = 'host' | 'cohost' | 'panelist' | 'participant' | 'viewer' | 'interpreter';
export type RoomMode = 'meeting' | 'education' | 'webinar';
export type PlanTier = 'free' | 'pro' | 'institutional' | 'custom';
export type RoomStatus = 'scheduled' | 'live' | 'ended';
export type EmbedLayout = 'full' | 'video' | 'chat' | 'sidebar';

export interface Organization {
  id: string;
  slug: string;
  name: string;
  plan: PlanTier;
  accentColor: string;
  logoUrl: string | null;
  customDomain: string | null;
  hideOdiseaBrand: boolean;
  retentionDays: number;
  ssoEnabled: boolean;
  allowedDomains: string[];
  createdAt: string;
}

export interface User {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role: OrgRole;
  avatarUrl: string | null;
  twoFactorEnabled: boolean;
  createdAt: string;
}

export interface Room {
  id: string;
  orgId: string;
  code: string;
  title: string;
  description: string;
  mode: RoomMode;
  status: RoomStatus;
  scheduledAt: string | null;
  recurrenceRule: 'none' | 'daily' | 'weekly' | 'monthly';
  waitingRoomEnabled: boolean;
  hasPasscode: boolean;
  isLocked: boolean;
  e2eeEnabled: boolean;
  maxParticipants: number;
  allowChat: boolean;
  allowScreenShare: boolean;
  allowReactions: boolean;
  isPermanent: boolean;
  courseCode: string | null;
  rtmpStreamUrl: string | null;
  createdBy: string;
  createdAt: string;
}

export interface ParticipantState {
  id: string;
  name: string;
  role: RoomRole;
  avatarUrl: string | null;
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  statusFlag: 'active' | 'away' | 'busy';
  connectionQuality: 'excellent' | 'good' | 'poor';
  audioChannel: string; // 'main' | 'es' | 'en' | 'pt'
  dataSaver: boolean;
  breakoutRoomId: string | null;
  joinedAt: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: RoomRole;
  text: string;
  targetUserId: string | null; // null = public
  attachmentName: string | null;
  attachmentUrl: string | null;
  createdAt: string;
}

export interface PollOption {
  id: string;
  label: string;
  votes: number;
}

export interface Poll {
  id: string;
  roomId: string;
  question: string;
  isQuickAudioCheck?: boolean;
  options: PollOption[];
  closed: boolean;
  createdAt: string;
}

export interface QnaItem {
  id: string;
  roomId: string;
  authorName: string;
  question: string;
  upvotes: number;
  answered: boolean;
  approved: boolean;
  answerText: string | null;
  createdAt: string;
}

export interface WhiteboardStroke {
  id: string;
  tool: 'pen' | 'rect' | 'circle' | 'text' | 'eraser';
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
  text?: string;
  authorId: string;
}

export interface BreakoutRoom {
  id: string;
  name: string;
  participantIds: string[];
  endsAt: string | null;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface RecordingItem {
  id: string;
  roomId: string;
  orgId: string;
  title: string;
  courseCode: string | null;
  durationSec: number;
  sizeMb: number;
  mediaUrl?: string | null;
  mimeType?: string | null;
  createdAt: string;
  hasPassword: boolean;
  expiresAt: string | null;
  transcript: Array<{
    speaker: string;
    timeSec: number;
    text: string;
  }>;
  summary: {
    keyPoints: string[];
    agreements: string[];
    actionItems: string[];
    unansweredQuestions: string[];
    chapters: Array<{ title: string; timeSec: number }>;
  } | null;
}

export interface AttendanceRecord {
  id: string;
  roomId: string;
  roomTitle: string;
  participantName: string;
  participantEmail: string | null;
  role: RoomRole;
  joinedAt: string;
  leftAt: string | null;
  durationSec: number;
  attentionScorePct: number;
}

export interface WebhookConfig {
  id: string;
  orgId: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: string;
}

export interface WebhookDelivery {
  id: string;
  webhookId: string;
  event: string;
  statusCode: number;
  success: boolean;
  payloadPreview: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  orgId: string;
  actorName: string;
  action: string;
  target: string;
  ipAddress: string;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  orgId: string;
  number: string;
  plan: PlanTier;
  amountPen: number;
  paymentMethod: 'tarjeta' | 'yape' | 'plin' | 'transferencia';
  status: 'paid' | 'pending';
  documentType: 'Boleta' | 'Factura';
  rucOrDni: string;
  createdAt: string;
}

export interface PlanQuota {
  tier: PlanTier;
  label: string;
  pricePenMonthly: number;
  maxParticipantsPerRoom: number;
  maxDurationMinutes: number;
  monthlyParticipantMinutes: number;
  storageGb: number;
  allowWhiteLabel: boolean;
  allowLti: boolean;
}
