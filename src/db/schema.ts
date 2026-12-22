import { relations } from 'drizzle-orm';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';

export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  plan: text('plan').notNull().default('free'),
  accentColor: text('accent_color').notNull().default('#0866f5'),
  logoUrl: text('logo_url'),
  customDomain: text('custom_domain'),
  hideOdiseaBrand: integer('hide_odisea_brand').notNull().default(0),
  retentionDays: integer('retention_days').notNull().default(90),
  ssoEnabled: integer('sso_enabled').notNull().default(0),
  allowedDomainsJson: text('allowed_domains_json').notNull().default('["localhost"]'),
  usedMinutes: integer('used_minutes').notNull().default(0),
  usedStorageMb: integer('used_storage_mb').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID (or local_<id> for email-only accounts)
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull().default('member'),
  passwordHash: text('password_hash'),
  avatarUrl: text('avatar_url'),
  twoFactorEnabled: integer('two_factor_enabled').notNull().default(0),
  isDemoSandbox: integer('is_demo_sandbox').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const apiKeys = pgTable('api_keys', {
  id: text('id').primaryKey(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  prefix: text('prefix').notNull(),
  keyHash: text('key_hash').notNull(),
  createdBy: text('created_by').notNull(),
  lastUsedAt: text('last_used_at'),
  createdAt: text('created_at').notNull(),
});

export const rooms = pgTable('rooms', {
  id: text('id').primaryKey(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  mode: text('mode').notNull().default('meeting'),
  status: text('status').notNull().default('scheduled'),
  scheduledAt: text('scheduled_at'),
  recurrenceRule: text('recurrence_rule').notNull().default('none'),
  waitingRoomEnabled: integer('waiting_room_enabled').notNull().default(0),
  passcodeHash: text('passcode_hash'),
  isLocked: integer('is_locked').notNull().default(0),
  e2eeEnabled: integer('e2ee_enabled').notNull().default(0),
  maxParticipants: integer('max_participants').notNull().default(150),
  allowChat: integer('allow_chat').notNull().default(1),
  allowScreenShare: integer('allow_screen_share').notNull().default(1),
  allowReactions: integer('allow_reactions').notNull().default(1),
  isPermanent: integer('is_permanent').notNull().default(0),
  courseCode: text('course_code'),
  rtmpStreamUrl: text('rtmp_stream_url'),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const roomMessages = pgTable('room_messages', {
  id: text('id').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => rooms.id, { onDelete: 'cascade' }),
  senderId: text('sender_id').notNull(),
  senderName: text('sender_name').notNull(),
  senderRole: text('sender_role').notNull(),
  text: text('text').notNull(),
  targetUserId: text('target_user_id'),
  attachmentName: text('attachment_name'),
  attachmentUrl: text('attachment_url'),
  createdAt: text('created_at').notNull(),
});

export const roomPolls = pgTable('room_polls', {
  id: text('id').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => rooms.id, { onDelete: 'cascade' }),
  question: text('question').notNull(),
  isQuickAudioCheck: integer('is_quick_audio_check').notNull().default(0),
  optionsJson: text('options_json').notNull(),
  closed: integer('closed').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const roomQna = pgTable('room_qna', {
  id: text('id').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => rooms.id, { onDelete: 'cascade' }),
  authorName: text('author_name').notNull(),
  question: text('question').notNull(),
  upvotes: integer('upvotes').notNull().default(0),
  answered: integer('answered').notNull().default(0),
  approved: integer('approved').notNull().default(1),
  answerText: text('answer_text'),
  createdAt: text('created_at').notNull(),
});

export const roomWhiteboards = pgTable('room_whiteboards', {
  roomId: text('room_id')
    .primaryKey()
    .references(() => rooms.id, { onDelete: 'cascade' }),
  strokesJson: text('strokes_json').notNull().default('[]'),
  updatedAt: text('updated_at').notNull(),
});

export const roomMaterials = pgTable('room_materials', {
  id: text('id').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => rooms.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  fileType: text('file_type').notNull(),
  url: text('url').notNull(),
  uploadedBy: text('uploaded_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const recordings = pgTable('recordings', {
  id: text('id').primaryKey(),
  roomId: text('room_id').notNull(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  courseCode: text('course_code'),
  durationSec: integer('duration_sec').notNull(),
  sizeMb: integer('size_mb').notNull(),
  mediaUrl: text('media_url'),
  mimeType: text('mime_type'),
  hasPassword: integer('has_password').notNull().default(0),
  passwordHash: text('password_hash'),
  expiresAt: text('expires_at'),
  transcriptJson: text('transcript_json').notNull(),
  summaryJson: text('summary_json'),
  createdAt: text('created_at').notNull(),
});

export const attendanceLogs = pgTable('attendance_logs', {
  id: text('id').primaryKey(),
  roomId: text('room_id').notNull(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  roomTitle: text('room_title').notNull(),
  participantName: text('participant_name').notNull(),
  participantEmail: text('participant_email'),
  role: text('role').notNull(),
  joinedAt: text('joined_at').notNull(),
  leftAt: text('left_at'),
  durationSec: integer('duration_sec').notNull().default(0),
  attentionScorePct: integer('attention_score_pct').notNull().default(96),
});

export const webinarRegistrations = pgTable('webinar_registrations', {
  id: text('id').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => rooms.id, { onDelete: 'cascade' }),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  organizationName: text('organization_name'),
  roleTitle: text('role_title'),
  status: text('status').notNull().default('approved'),
  createdAt: text('created_at').notNull(),
});

export const webhooks = pgTable('webhooks', {
  id: text('id').primaryKey(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  eventsJson: text('events_json').notNull(),
  secret: text('secret').notNull(),
  active: integer('active').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const webhookDeliveries = pgTable('webhook_deliveries', {
  id: text('id').primaryKey(),
  webhookId: text('webhook_id')
    .notNull()
    .references(() => webhooks.id, { onDelete: 'cascade' }),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  event: text('event').notNull(),
  statusCode: integer('status_code').notNull(),
  success: integer('success').notNull(),
  payloadPreview: text('payload_preview').notNull(),
  createdAt: text('created_at').notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  ipAddress: text('ip_address').notNull(),
  createdAt: text('created_at').notNull(),
});

export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  number: text('number').notNull(),
  plan: text('plan').notNull(),
  amountPen: integer('amount_pen').notNull(),
  paymentMethod: text('payment_method').notNull(),
  status: text('status').notNull(),
  documentType: text('document_type').notNull(),
  rucOrDni: text('ruc_or_dni').notNull(),
  createdAt: text('created_at').notNull(),
});

export const ltiConfigs = pgTable('lti_configs', {
  id: text('id').primaryKey(),
  orgId: text('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  platformName: text('platform_name').notNull(),
  issuer: text('issuer').notNull(),
  clientId: text('client_id').notNull(),
  deploymentId: text('deployment_id').notNull(),
  authLoginUrl: text('auth_login_url').notNull(),
  jwksUrl: text('jwks_url').notNull(),
  createdAt: text('created_at').notNull(),
});

export const organizationsRelations = relations(organizations, ({ many }) => ({
  users: many(users),
  rooms: many(rooms),
  apiKeys: many(apiKeys),
  recordings: many(recordings),
  attendanceLogs: many(attendanceLogs),
  webhooks: many(webhooks),
  auditLogs: many(auditLogs),
  invoices: many(invoices),
  ltiConfigs: many(ltiConfigs),
}));

export const usersRelations = relations(users, ({ one }) => ({
  organization: one(organizations, {
    fields: [users.orgId],
    references: [organizations.id],
  }),
}));

export const roomsRelations = relations(rooms, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [rooms.orgId],
    references: [organizations.id],
  }),
  messages: many(roomMessages),
  polls: many(roomPolls),
  qnaItems: many(roomQna),
  materials: many(roomMaterials),
  webinarRegistrations: many(webinarRegistrations),
}));
