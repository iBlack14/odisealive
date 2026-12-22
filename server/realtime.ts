import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { and, asc, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from '../src/db/index.ts';
import {
  attendanceLogs,
  organizations,
  recordings,
  roomMaterials,
  roomMessages,
  roomPolls,
  roomQna,
  roomWhiteboards,
  rooms,
} from '../src/db/schema.ts';
import { recordAuditLog } from '../src/db/users.ts';
import { verifyHmacToken, type RoomTokenPayload } from './auth.ts';
import { buildIceServersConfig, canPerformRoomAction } from '../src/shared/rules.ts';
import { dispatchOrgWebhooks } from './webhooks.ts';
import type {
  BreakoutRoom,
  ChatMessage,
  ParticipantState,
  Poll,
  QnaItem,
  RoomRole,
  WhiteboardStroke,
} from '../src/shared/types.ts';

interface ConnectedClient {
  ws: WebSocket;
  participant: ParticipantState;
  attendanceId: string;
  inWaitingRoom: boolean;
}

interface LiveRoomSession {
  roomId: string;
  orgId: string;
  code: string;
  title: string;
  isLocked: boolean;
  allowChat: boolean;
  allowScreenShare: boolean;
  allowReactions: boolean;
  isRecording: boolean;
  activeSpeakerId: string | null;
  syncedMedia: { url: string; playing: boolean; timeSec: number; title: string } | null;
  clients: Map<string, ConnectedClient>;
  breakoutRooms: BreakoutRoom[];
}

const liveRooms = new Map<string, LiveRoomSession>();

export function getActiveLiveRoomsSnapshot(orgId?: string) {
  const list: Array<{
    roomId: string;
    orgId: string;
    code: string;
    title: string;
    participantCount: number;
    waitingCount: number;
    isLocked: boolean;
    isRecording: boolean;
  }> = [];

  for (const session of liveRooms.values()) {
    if (orgId && session.orgId !== orgId) continue;
    let participantCount = 0;
    let waitingCount = 0;
    for (const c of session.clients.values()) {
      if (c.inWaitingRoom) waitingCount += 1;
      else participantCount += 1;
    }
    list.push({
      roomId: session.roomId,
      orgId: session.orgId,
      code: session.code,
      title: session.title,
      participantCount,
      waitingCount,
      isLocked: session.isLocked,
      isRecording: session.isRecording,
    });
  }
  return list;
}

export function getLiveRoomDetails(roomCode: string) {
  const session = liveRooms.get(roomCode.toUpperCase());
  if (!session) {
    return {
      active: false,
      participantCount: 0,
      waitingCount: 0,
      isRecording: false,
      participants: [] as ParticipantState[],
      waiting: [] as ParticipantState[],
    };
  }
  const participants: ParticipantState[] = [];
  const waiting: ParticipantState[] = [];
  for (const c of session.clients.values()) {
    if (c.inWaitingRoom) waiting.push(c.participant);
    else participants.push(c.participant);
  }
  return {
    active: true,
    participantCount: participants.length,
    waitingCount: waiting.length,
    isRecording: session.isRecording,
    participants,
    waiting,
  };
}

export async function forceCloseLiveRoom(roomCode: string, actorName: string) {
  const normalizedCode = roomCode.trim().toUpperCase();
  const session = liveRooms.get(normalizedCode);
  if (session) {
    for (const client of session.clients.values()) {
      sendJson(client.ws, {
        type: 'room:closed',
        reason: `La reunión fue finalizada por ${actorName}.`,
      });
      client.ws.close(1000, 'Room ended by host');
    }
    liveRooms.delete(normalizedCode);
  }
  try {
    await db.update(rooms).set({ status: 'ended' }).where(eq(rooms.code, normalizedCode));
  } catch (error) {
    console.error('Failed to mark room ended:', error);
  }
  return Boolean(session);
}

export function hostControlViaApi(roomCode: string, action: 'muteAll' | 'kick' | 'setRole', targetId?: string, role?: RoomRole) {
  const session = liveRooms.get(roomCode);
  if (!session) return false;
  if (action === 'muteAll') {
    for (const c of session.clients.values()) {
      if (c.participant.role !== 'host' && c.participant.role !== 'cohost') {
        c.participant.audioEnabled = false;
      }
    }
    broadcastRoom(session, { type: 'host:mutedAll', actorName: 'API' });
    broadcastParticipants(session);
    return true;
  }
  if (action === 'kick' && targetId) {
    const target = session.clients.get(targetId);
    if (!target) return false;
    sendJson(target.ws, { type: 'room:kicked', reason: 'Expulsado mediante API de moderación.' });
    target.ws.close(1008, 'Kicked');
    return true;
  }
  if (action === 'setRole' && targetId && role) {
    const target = session.clients.get(targetId);
    if (!target) return false;
    target.participant.role = role;
    broadcastParticipants(session);
    return true;
  }
  return false;
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(session: LiveRoomSession, payload: unknown, includeWaiting = false) {
  const raw = JSON.stringify(payload);
  for (const c of session.clients.values()) {
    if (!includeWaiting && c.inWaitingRoom) continue;
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(raw);
    }
  }
}

function broadcastParticipants(session: LiveRoomSession) {
  const participants: ParticipantState[] = [];
  const waiting: ParticipantState[] = [];
  for (const c of session.clients.values()) {
    if (c.inWaitingRoom) waiting.push(c.participant);
    else participants.push(c.participant);
  }
  broadcastRoom(
    session,
    {
      type: 'room:participants',
      participants,
      waiting,
      activeSpeakerId: session.activeSpeakerId,
    },
    true,
  );
}

async function loadOrCreateRoomSession(roomCode: string): Promise<LiveRoomSession | null> {
  const existing = liveRooms.get(roomCode);
  if (existing) return existing;

  const rows = await db
    .select({
      id: rooms.id,
      orgId: rooms.orgId,
      code: rooms.code,
      title: rooms.title,
      isLocked: rooms.isLocked,
      allowChat: rooms.allowChat,
      allowScreenShare: rooms.allowScreenShare,
      allowReactions: rooms.allowReactions,
    })
    .from(rooms)
    .where(eq(rooms.code, roomCode))
    .limit(1);

  if (rows.length === 0) return null;
  const row = rows[0];

  // Re-check map in case another async connection loaded it while querying
  const raceExisting = liveRooms.get(roomCode);
  if (raceExisting) return raceExisting;

  const session: LiveRoomSession = {
    roomId: row.id,
    orgId: row.orgId,
    code: row.code,
    title: row.title,
    isLocked: Boolean(row.isLocked),
    allowChat: Boolean(row.allowChat),
    allowScreenShare: Boolean(row.allowScreenShare),
    allowReactions: Boolean(row.allowReactions),
    isRecording: false,
    activeSpeakerId: null,
    syncedMedia: null,
    clients: new Map(),
    breakoutRooms: [],
  };
  liveRooms.set(roomCode, session);
  return session;
}

async function getRoomInitialData(session: LiveRoomSession, currentUserId: string) {
  const messages = await db
    .select({
      id: roomMessages.id,
      roomId: roomMessages.roomId,
      senderId: roomMessages.senderId,
      senderName: roomMessages.senderName,
      senderRole: roomMessages.senderRole,
      text: roomMessages.text,
      targetUserId: roomMessages.targetUserId,
      attachmentName: roomMessages.attachmentName,
      attachmentUrl: roomMessages.attachmentUrl,
      createdAt: roomMessages.createdAt,
    })
    .from(roomMessages)
    .where(
      and(
        eq(roomMessages.roomId, session.roomId),
        or(
          isNull(roomMessages.targetUserId),
          eq(roomMessages.targetUserId, currentUserId),
          eq(roomMessages.senderId, currentUserId),
        ),
      ),
    )
    .orderBy(asc(roomMessages.createdAt))
    .limit(200);

  const pollsRaw = await db
    .select({
      id: roomPolls.id,
      roomId: roomPolls.roomId,
      question: roomPolls.question,
      isQuickAudioCheck: roomPolls.isQuickAudioCheck,
      optionsJson: roomPolls.optionsJson,
      closed: roomPolls.closed,
      createdAt: roomPolls.createdAt,
    })
    .from(roomPolls)
    .where(eq(roomPolls.roomId, session.roomId))
    .orderBy(desc(roomPolls.createdAt));

  const polls: Poll[] = pollsRaw.map((p) => ({
    id: p.id,
    roomId: p.roomId,
    question: p.question,
    isQuickAudioCheck: Boolean(p.isQuickAudioCheck),
    options: JSON.parse(p.optionsJson),
    closed: Boolean(p.closed),
    createdAt: p.createdAt,
  }));

  const qnaRaw = await db
    .select({
      id: roomQna.id,
      roomId: roomQna.roomId,
      authorName: roomQna.authorName,
      question: roomQna.question,
      upvotes: roomQna.upvotes,
      answered: roomQna.answered,
      approved: roomQna.approved,
      answerText: roomQna.answerText,
      createdAt: roomQna.createdAt,
    })
    .from(roomQna)
    .where(eq(roomQna.roomId, session.roomId))
    .orderBy(desc(roomQna.upvotes), desc(roomQna.createdAt));

  const qna: QnaItem[] = qnaRaw.map((q) => ({
    id: q.id,
    roomId: q.roomId,
    authorName: q.authorName,
    question: q.question,
    upvotes: q.upvotes,
    answered: Boolean(q.answered),
    approved: Boolean(q.approved),
    answerText: q.answerText,
    createdAt: q.createdAt,
  }));

  const wbRows = await db
    .select({ strokesJson: roomWhiteboards.strokesJson })
    .from(roomWhiteboards)
    .where(eq(roomWhiteboards.roomId, session.roomId))
    .limit(1);
  const whiteboardStrokes: WhiteboardStroke[] = wbRows[0] ? JSON.parse(wbRows[0].strokesJson) : [];

  const materials = await db
    .select({
      id: roomMaterials.id,
      title: roomMaterials.title,
      file_type: roomMaterials.fileType,
      url: roomMaterials.url,
      uploaded_by: roomMaterials.uploadedBy,
      created_at: roomMaterials.createdAt,
    })
    .from(roomMaterials)
    .where(eq(roomMaterials.roomId, session.roomId))
    .orderBy(desc(roomMaterials.createdAt));

  return {
    messages: messages.map(
      (m): ChatMessage => ({
        id: m.id,
        roomId: m.roomId,
        senderId: m.senderId,
        senderName: m.senderName,
        senderRole: m.senderRole as RoomRole,
        text: m.text,
        targetUserId: m.targetUserId,
        attachmentName: m.attachmentName,
        attachmentUrl: m.attachmentUrl,
        createdAt: m.createdAt,
      }),
    ),
    polls,
    qna,
    whiteboardStrokes,
    materials,
  };
}

export function setupRealtimeWebSocket(server: {
  on: (event: string, listener: (req: IncomingMessage, socket: any, head: Buffer) => void) => void;
}) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    if (reqUrl.pathname !== '/ws') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      const roomToken = reqUrl.searchParams.get('token') || '';
      const tokenPayload = verifyHmacToken<RoomTokenPayload>(roomToken);

      if (!tokenPayload) {
        sendJson(ws, { type: 'error', message: 'Token de sala inválido o expirado.' });
        ws.close(1008, 'Unauthorized');
        return;
      }

      const session = await loadOrCreateRoomSession(tokenPayload.roomCode);
      if (!session) {
        sendJson(ws, { type: 'error', message: 'La sala solicitada no existe.' });
        ws.close(1008, 'Room not found');
        return;
      }

      const roomMetaRows = await db
        .select({
          mode: rooms.mode,
          waitingRoomEnabled: rooms.waitingRoomEnabled,
          maxParticipants: rooms.maxParticipants,
        })
        .from(rooms)
        .where(eq(rooms.id, session.roomId))
        .limit(1);

      const roomMeta = roomMetaRows[0];
      if (!roomMeta) {
        sendJson(ws, { type: 'error', message: 'La sala solicitada no existe.' });
        ws.close(1008, 'Room not found');
        return;
      }

      if (session.isLocked && tokenPayload.roomRole !== 'host' && tokenPayload.roomRole !== 'cohost') {
        sendJson(ws, { type: 'error', message: 'La sala está bloqueada por el anfitrión.' });
        ws.close(1008, 'Room locked');
        return;
      }

      if (session.clients.size >= roomMeta.maxParticipants) {
        sendJson(ws, { type: 'error', message: 'La sala alcanzó su límite máximo de participantes.' });
        ws.close(1008, 'Room full');
        return;
      }

      const wasEmpty = session.clients.size === 0;
      if (wasEmpty) {
        await db.update(rooms).set({ status: 'live' }).where(eq(rooms.id, session.roomId));
        void dispatchOrgWebhooks(session.orgId, 'room.started', {
          roomId: session.roomId,
          roomCode: session.code,
          title: session.title,
        });
      }

      const inWaitingRoom =
        Boolean(roomMeta.waitingRoomEnabled) &&
        tokenPayload.roomRole !== 'host' &&
        tokenPayload.roomRole !== 'cohost';

      const clientId = tokenPayload.sub;
      const isEducationMode = roomMeta.mode === 'education';
      const isWebinarMode = roomMeta.mode === 'webinar';

      const participant: ParticipantState = {
        id: clientId,
        name: tokenPayload.name,
        role: tokenPayload.roomRole,
        avatarUrl: tokenPayload.avatarUrl,
        audioEnabled:
          tokenPayload.roomRole === 'host' ||
          tokenPayload.roomRole === 'cohost' ||
          tokenPayload.roomRole === 'panelist' ||
          (!isEducationMode && !isWebinarMode),
        videoEnabled: tokenPayload.roomRole !== 'viewer',
        screenSharing: false,
        handRaised: false,
        statusFlag: 'active',
        connectionQuality: 'excellent',
        audioChannel: 'main',
        dataSaver: false,
        breakoutRoomId: null,
        joinedAt: new Date().toISOString(),
      };

      const attendanceId = `att_${crypto.randomUUID().slice(0, 12)}`;
      await db.insert(attendanceLogs).values({
        id: attendanceId,
        roomId: session.roomId,
        orgId: session.orgId,
        roomTitle: session.title,
        participantName: participant.name,
        participantEmail: null,
        role: participant.role,
        joinedAt: participant.joinedAt,
        durationSec: 0,
      });

      const clientObj: ConnectedClient = {
        ws,
        participant,
        attendanceId,
        inWaitingRoom,
      };
      session.clients.set(clientId, clientObj);

      const initialData = await getRoomInitialData(session, clientId);
      const participants: ParticipantState[] = [];
      const waiting: ParticipantState[] = [];
      for (const c of session.clients.values()) {
        if (c.inWaitingRoom) waiting.push(c.participant);
        else participants.push(c.participant);
      }

      sendJson(ws, {
        type: 'room:init',
        self: participant,
        inWaitingRoom,
        iceServers: buildIceServersConfig(process.env),
        roomFlags: {
          isLocked: session.isLocked,
          allowChat: session.allowChat,
          allowScreenShare: session.allowScreenShare,
          allowReactions: session.allowReactions,
          isRecording: session.isRecording,
          syncedMedia: session.syncedMedia,
        },
        participants,
        waiting,
        breakoutRooms: session.breakoutRooms,
        ...initialData,
      });

      broadcastParticipants(session);

      void dispatchOrgWebhooks(session.orgId, 'participant.joined', {
        roomCode: session.code,
        participantName: participant.name,
        role: participant.role,
      });

      ws.on('message', async (rawData) => {
        try {
          let msg: Record<string, any>;
          try {
            msg = JSON.parse(rawData.toString());
          } catch {
            return;
          }

          const sender = session.clients.get(clientId);
          if (!sender) return;

          if (sender.inWaitingRoom && msg.type !== 'ping') {
            return;
          }

          switch (msg.type) {
            case 'ping': {
              sendJson(ws, { type: 'pong', ts: Date.now() });
              break;
            }
            case 'rtc:offer':
            case 'rtc:answer':
            case 'rtc:ice': {
              const target = session.clients.get(String(msg.targetId || ''));
              if (target && !target.inWaitingRoom) {
                sendJson(target.ws, {
                  type: msg.type,
                  fromId: clientId,
                  payload: msg.payload,
                });
              }
              break;
            }
            case 'media:update': {
              const p = sender.participant;
              if (typeof msg.audioEnabled === 'boolean') {
                if (!msg.audioEnabled || canPerformRoomAction(p.role, 'speak')) {
                  p.audioEnabled = msg.audioEnabled;
                }
              }
              if (typeof msg.videoEnabled === 'boolean') p.videoEnabled = msg.videoEnabled;
              if (typeof msg.screenSharing === 'boolean') {
                if (!msg.screenSharing || (session.allowScreenShare && canPerformRoomAction(p.role, 'share_screen'))) {
                  p.screenSharing = msg.screenSharing;
                }
              }
              if (typeof msg.handRaised === 'boolean') {
                p.handRaised = msg.handRaised;
                if (msg.handRaised) {
                  void dispatchOrgWebhooks(session.orgId, 'hand.raised', {
                    roomCode: session.code,
                    participantName: p.name,
                  });
                }
              }
              if (msg.statusFlag === 'active' || msg.statusFlag === 'away' || msg.statusFlag === 'busy') {
                p.statusFlag = msg.statusFlag;
              }
              if (msg.connectionQuality === 'excellent' || msg.connectionQuality === 'good' || msg.connectionQuality === 'poor') {
                p.connectionQuality = msg.connectionQuality;
              }
              if (typeof msg.audioChannel === 'string') p.audioChannel = msg.audioChannel;
              if (typeof msg.dataSaver === 'boolean') p.dataSaver = msg.dataSaver;
              if (msg.speaking === true) session.activeSpeakerId = clientId;
              broadcastParticipants(session);
              break;
            }
            case 'reaction:send': {
              if (!session.allowReactions && sender.participant.role !== 'host') return;
              broadcastRoom(session, {
                type: 'reaction:burst',
                id: crypto.randomUUID().slice(0, 8),
                senderId: clientId,
                senderName: sender.participant.name,
                emoji: String(msg.emoji || '👏').slice(0, 8),
              });
              break;
            }
            case 'chat:send': {
              if (!session.allowChat && sender.participant.role !== 'host' && sender.participant.role !== 'cohost') {
                sendJson(ws, { type: 'error', message: 'El chat está deshabilitado por el anfitrión.' });
                return;
              }
              const text = String(msg.text || '').trim().slice(0, 2000);
              if (!text && !msg.attachmentName) return;

              const chatMsg: ChatMessage = {
                id: `msg_${crypto.randomUUID().slice(0, 12)}`,
                roomId: session.roomId,
                senderId: clientId,
                senderName: sender.participant.name,
                senderRole: sender.participant.role,
                text,
                targetUserId: msg.targetUserId ? String(msg.targetUserId) : null,
                attachmentName: msg.attachmentName ? String(msg.attachmentName).slice(0, 120) : null,
                attachmentUrl: msg.attachmentUrl ? String(msg.attachmentUrl).slice(0, 500) : null,
                createdAt: new Date().toISOString(),
              };

              await db.insert(roomMessages).values({
                id: chatMsg.id,
                roomId: chatMsg.roomId,
                senderId: chatMsg.senderId,
                senderName: chatMsg.senderName,
                senderRole: chatMsg.senderRole,
                text: chatMsg.text,
                targetUserId: chatMsg.targetUserId,
                attachmentName: chatMsg.attachmentName,
                attachmentUrl: chatMsg.attachmentUrl,
                createdAt: chatMsg.createdAt,
              });

              if (chatMsg.targetUserId) {
                sendJson(ws, { type: 'chat:message', message: chatMsg });
                const targetClient = session.clients.get(chatMsg.targetUserId);
                if (targetClient) sendJson(targetClient.ws, { type: 'chat:message', message: chatMsg });
              } else {
                broadcastRoom(session, { type: 'chat:message', message: chatMsg });
              }
              break;
            }
            case 'poll:create': {
              if (!canPerformRoomAction(sender.participant.role, 'mute_all')) return;
              const question = String(msg.question || '').trim().slice(0, 300);
              const rawOpts = Array.isArray(msg.options) ? msg.options : [];
              if (!question || rawOpts.length < 2) return;
              const options = rawOpts.slice(0, 6).map((label: unknown, idx: number) => ({
                id: `opt_${idx}_${crypto.randomUUID().slice(0, 4)}`,
                label: String(label).trim().slice(0, 120),
                votes: 0,
              }));
              const poll: Poll = {
                id: `poll_${crypto.randomUUID().slice(0, 10)}`,
                roomId: session.roomId,
                question,
                isQuickAudioCheck: Boolean(msg.isQuickAudioCheck),
                options,
                closed: false,
                createdAt: new Date().toISOString(),
              };
              await db.insert(roomPolls).values({
                id: poll.id,
                roomId: poll.roomId,
                question: poll.question,
                isQuickAudioCheck: poll.isQuickAudioCheck ? 1 : 0,
                optionsJson: JSON.stringify(poll.options),
                closed: 0,
                createdAt: poll.createdAt,
              });
              broadcastRoom(session, { type: 'poll:created', poll });
              break;
            }
            case 'poll:vote': {
              const pollId = String(msg.pollId || '');
              const optionId = String(msg.optionId || '');
              const rows = await db
                .select({
                  id: roomPolls.id,
                  optionsJson: roomPolls.optionsJson,
                  closed: roomPolls.closed,
                })
                .from(roomPolls)
                .where(and(eq(roomPolls.id, pollId), eq(roomPolls.roomId, session.roomId)))
                .limit(1);
              const row = rows[0];
              if (!row || row.closed) return;
              const options = JSON.parse(row.optionsJson) as Array<{ id: string; label: string; votes: number }>;
              const updated = options.map((o) => (o.id === optionId ? { ...o, votes: o.votes + 1 } : o));
              await db.update(roomPolls).set({ optionsJson: JSON.stringify(updated) }).where(eq(roomPolls.id, pollId));
              broadcastRoom(session, { type: 'poll:updated', pollId, options: updated });
              break;
            }
            case 'poll:close': {
              if (!canPerformRoomAction(sender.participant.role, 'mute_all')) return;
              const pollId = String(msg.pollId || '');
              await db
                .update(roomPolls)
                .set({ closed: 1 })
                .where(and(eq(roomPolls.id, pollId), eq(roomPolls.roomId, session.roomId)));
              broadcastRoom(session, { type: 'poll:closed', pollId });
              void dispatchOrgWebhooks(session.orgId, 'poll.ended', { roomCode: session.code, pollId });
              break;
            }
            case 'qna:ask': {
              const question = String(msg.question || '').trim().slice(0, 400);
              if (!question) return;
              const item: QnaItem = {
                id: `qna_${crypto.randomUUID().slice(0, 10)}`,
                roomId: session.roomId,
                authorName: sender.participant.name,
                question,
                upvotes: 1,
                answered: false,
                approved: true,
                answerText: null,
                createdAt: new Date().toISOString(),
              };
              await db.insert(roomQna).values({
                id: item.id,
                roomId: item.roomId,
                authorName: item.authorName,
                question: item.question,
                upvotes: 1,
                answered: 0,
                approved: 1,
                answerText: null,
                createdAt: item.createdAt,
              });
              broadcastRoom(session, { type: 'qna:created', item });
              break;
            }
            case 'qna:upvote': {
              const qnaId = String(msg.qnaId || '');
              const updatedRows = await db
                .update(roomQna)
                .set({ upvotes: sql`${roomQna.upvotes} + 1` })
                .where(and(eq(roomQna.id, qnaId), eq(roomQna.roomId, session.roomId)))
                .returning({ upvotes: roomQna.upvotes });
              if (updatedRows[0]) {
                broadcastRoom(session, { type: 'qna:upvoted', qnaId, upvotes: updatedRows[0].upvotes });
              }
              break;
            }
            case 'qna:answer': {
              if (!canPerformRoomAction(sender.participant.role, 'mute_all')) return;
              const qnaId = String(msg.qnaId || '');
              const answerText = String(msg.answerText || '').trim().slice(0, 600);
              await db
                .update(roomQna)
                .set({ answered: 1, answerText })
                .where(and(eq(roomQna.id, qnaId), eq(roomQna.roomId, session.roomId)));
              broadcastRoom(session, { type: 'qna:answered', qnaId, answerText });
              break;
            }
            case 'wb:stroke': {
              const stroke = msg.stroke as WhiteboardStroke | undefined;
              if (!stroke || !stroke.id) return;
              const wbRows = await db
                .select({ strokesJson: roomWhiteboards.strokesJson })
                .from(roomWhiteboards)
                .where(eq(roomWhiteboards.roomId, session.roomId))
                .limit(1);
              const current: WhiteboardStroke[] = wbRows[0] ? JSON.parse(wbRows[0].strokesJson) : [];
              if (!current.some((s) => s.id === stroke.id)) {
                current.push({ ...stroke, authorId: clientId });
                const serialized = JSON.stringify(current.slice(-500));
                const now = new Date().toISOString();
                await db
                  .insert(roomWhiteboards)
                  .values({ roomId: session.roomId, strokesJson: serialized, updatedAt: now })
                  .onConflictDoUpdate({
                    target: roomWhiteboards.roomId,
                    set: { strokesJson: serialized, updatedAt: now },
                  });
                broadcastRoom(session, { type: 'wb:stroke', stroke: { ...stroke, authorId: clientId } });
              }
              break;
            }
            case 'wb:clear': {
              if (!canPerformRoomAction(sender.participant.role, 'mute_all') && sender.participant.role !== 'panelist') return;
              const now = new Date().toISOString();
              await db
                .insert(roomWhiteboards)
                .values({ roomId: session.roomId, strokesJson: '[]', updatedAt: now })
                .onConflictDoUpdate({
                  target: roomWhiteboards.roomId,
                  set: { strokesJson: '[]', updatedAt: now },
                });
              broadcastRoom(session, { type: 'wb:cleared' });
              break;
            }
            case 'breakout:create': {
              if (!canPerformRoomAction(sender.participant.role, 'manage_breakouts')) return;
              const count = Math.min(8, Math.max(2, Number(msg.count) || 2));
              const durationMin = Math.min(60, Math.max(2, Number(msg.durationMin) || 10));
              const endsAt = new Date(Date.now() + durationMin * 60000).toISOString();
              const brkRooms: BreakoutRoom[] = Array.from({ length: count }, (_, i) => ({
                id: `brk_${i + 1}`,
                name: `Sala de grupo ${i + 1}`,
                participantIds: [],
                endsAt,
              }));
              const eligible = Array.from(session.clients.values()).filter(
                (c) => !c.inWaitingRoom && c.participant.role !== 'host',
              );
              eligible.forEach((c, idx) => {
                const targetBrk = brkRooms[idx % brkRooms.length];
                targetBrk.participantIds.push(c.participant.id);
                c.participant.breakoutRoomId = targetBrk.id;
              });
              session.breakoutRooms = brkRooms;
              broadcastRoom(session, { type: 'breakout:updated', breakoutRooms: brkRooms });
              broadcastParticipants(session);
              break;
            }
            case 'breakout:broadcast': {
              if (!canPerformRoomAction(sender.participant.role, 'manage_breakouts')) return;
              const text = String(msg.text || '').trim().slice(0, 300);
              if (!text) return;
              broadcastRoom(session, { type: 'breakout:announcement', text, from: sender.participant.name });
              break;
            }
            case 'breakout:close': {
              if (!canPerformRoomAction(sender.participant.role, 'manage_breakouts')) return;
              session.breakoutRooms = [];
              for (const c of session.clients.values()) {
                c.participant.breakoutRoomId = null;
              }
              broadcastRoom(session, { type: 'breakout:updated', breakoutRooms: [] });
              broadcastParticipants(session);
              break;
            }
            case 'caption:emit': {
              const text = String(msg.text || '').trim().slice(0, 400);
              if (!text) return;
              broadcastRoom(session, {
                type: 'caption:live',
                id: crypto.randomUUID().slice(0, 8),
                speakerName: sender.participant.name,
                sourceLang: String(msg.sourceLang || 'es'),
                text,
                createdAt: new Date().toISOString(),
              });
              break;
            }
            case 'mediaSync:update': {
              if (!canPerformRoomAction(sender.participant.role, 'mute_all')) return;
              session.syncedMedia = msg.media || null;
              broadcastRoom(session, { type: 'mediaSync:state', syncedMedia: session.syncedMedia });
              break;
            }
            case 'host:control': {
              const action = String(msg.action || '');
              const role = sender.participant.role;

              if (action === 'muteAll' && canPerformRoomAction(role, 'mute_all')) {
                for (const c of session.clients.values()) {
                  if (c.participant.id !== clientId && c.participant.role !== 'host') {
                    c.participant.audioEnabled = false;
                  }
                }
                broadcastRoom(session, { type: 'host:mutedAll', actorName: sender.participant.name });
                broadcastParticipants(session);
              } else if (action === 'muteOne' && canPerformRoomAction(role, 'mute_one')) {
                const target = session.clients.get(String(msg.targetId || ''));
                if (target) {
                  target.participant.audioEnabled = false;
                  sendJson(target.ws, { type: 'host:mutedYou', actorName: sender.participant.name });
                  broadcastParticipants(session);
                }
              } else if (action === 'disableCam' && canPerformRoomAction(role, 'mute_one')) {
                const target = session.clients.get(String(msg.targetId || ''));
                if (target) {
                  target.participant.videoEnabled = false;
                  broadcastParticipants(session);
                }
              } else if (action === 'kick' && canPerformRoomAction(role, 'kick')) {
                const target = session.clients.get(String(msg.targetId || ''));
                if (target && target.participant.role !== 'host') {
                  void recordAuditLog(session.orgId, sender.participant.name, 'participant.kicked', `${target.participant.name} en ${session.code}`);
                  sendJson(target.ws, { type: 'room:kicked', reason: `Retirado de la sala por ${sender.participant.name}.` });
                  target.ws.close(1008, 'Kicked by host');
                }
              } else if (action === 'lockRoom' && canPerformRoomAction(role, 'lock_room')) {
                session.isLocked = Boolean(msg.value);
                await db.update(rooms).set({ isLocked: session.isLocked ? 1 : 0 }).where(eq(rooms.id, session.roomId));
                broadcastRoom(session, { type: 'room:flags', isLocked: session.isLocked });
              } else if (action === 'togglePermissions' && canPerformRoomAction(role, 'lock_room')) {
                if (typeof msg.allowChat === 'boolean') session.allowChat = msg.allowChat;
                if (typeof msg.allowScreenShare === 'boolean') session.allowScreenShare = msg.allowScreenShare;
                if (typeof msg.allowReactions === 'boolean') session.allowReactions = msg.allowReactions;
                await db
                  .update(rooms)
                  .set({
                    allowChat: session.allowChat ? 1 : 0,
                    allowScreenShare: session.allowScreenShare ? 1 : 0,
                    allowReactions: session.allowReactions ? 1 : 0,
                  })
                  .where(eq(rooms.id, session.roomId));
                broadcastRoom(session, {
                  type: 'room:flags',
                  allowChat: session.allowChat,
                  allowScreenShare: session.allowScreenShare,
                  allowReactions: session.allowReactions,
                });
              } else if (action === 'admit' && canPerformRoomAction(role, 'admit_waiting')) {
                const targetId = String(msg.targetId || '');
                const admitAll = targetId === 'ALL';
                for (const c of session.clients.values()) {
                  if (c.inWaitingRoom && (admitAll || c.participant.id === targetId)) {
                    c.inWaitingRoom = false;
                    sendJson(c.ws, { type: 'waiting:admitted' });
                  }
                }
                broadcastParticipants(session);
              } else if (action === 'deny' && canPerformRoomAction(role, 'admit_waiting')) {
                const target = session.clients.get(String(msg.targetId || ''));
                if (target && target.inWaitingRoom) {
                  sendJson(target.ws, { type: 'room:kicked', reason: 'El anfitrión denegó el ingreso desde la sala de espera.' });
                  target.ws.close(1008, 'Denied from waiting room');
                }
              } else if (action === 'setRole' && (canPerformRoomAction(role, 'transfer_host') || canPerformRoomAction(role, 'mute_all'))) {
                const target = session.clients.get(String(msg.targetId || ''));
                const nextRole = msg.role as RoomRole;
                if (target && ['host', 'cohost', 'panelist', 'participant', 'viewer', 'interpreter'].includes(nextRole)) {
                  if (nextRole === 'host' && role === 'host') {
                    sender.participant.role = 'cohost';
                  }
                  target.participant.role = nextRole;
                  if (nextRole === 'panelist' || nextRole === 'cohost' || nextRole === 'host') {
                    target.participant.audioEnabled = true;
                  }
                  broadcastParticipants(session);
                }
              } else if (action === 'toggleRecording' && canPerformRoomAction(role, 'start_recording')) {
                session.isRecording = Boolean(msg.value);
                broadcastRoom(session, {
                  type: 'room:flags',
                  isRecording: session.isRecording,
                  recordingActor: sender.participant.name,
                });
                if (!session.isRecording && !Boolean(msg.hasClientMedia)) {
                  const recId = `rec_${crypto.randomUUID().slice(0, 10)}`;
                  const msgs = await db
                    .select({ senderName: roomMessages.senderName, text: roomMessages.text })
                    .from(roomMessages)
                    .where(eq(roomMessages.roomId, session.roomId))
                    .orderBy(asc(roomMessages.createdAt))
                    .limit(25);
                  const transcript =
                    msgs.length > 0
                      ? msgs.map((m, i) => ({ speaker: m.senderName, timeSec: (i + 1) * 20, text: m.text }))
                      : [{ speaker: sender.participant.name, timeSec: 5, text: `Sesión grabada: ${session.title}` }];
                  await db.insert(recordings).values({
                    id: recId,
                    roomId: session.roomId,
                    orgId: session.orgId,
                    title: `${session.title} — Grabación en vivo`,
                    durationSec: Math.max(120, msgs.length * 45),
                    sizeMb: Math.max(24, msgs.length * 8),
                    mediaUrl: null,
                    mimeType: null,
                    hasPassword: 0,
                    transcriptJson: JSON.stringify(transcript),
                    summaryJson: null,
                    createdAt: new Date().toISOString(),
                  });
                  void recordAuditLog(session.orgId, sender.participant.name, 'recording.saved', session.code);
                  void dispatchOrgWebhooks(session.orgId, 'recording.ready', {
                    recordingId: recId,
                    roomCode: session.code,
                  });
                }
              } else if (action === 'endRoom' && canPerformRoomAction(role, 'end_room')) {
                await recordAuditLog(session.orgId, sender.participant.name, 'room.ended', session.code);
                void dispatchOrgWebhooks(session.orgId, 'room.ended', { roomCode: session.code });
                await forceCloseLiveRoom(session.code, sender.participant.name);
              }
              break;
            }
          }
        } catch (err) {
          console.error('WebSocket message handling failed:', err);
        }
      });

      ws.on('close', async () => {
        try {
          // Si la persona ya se reconectó, este cierre es del socket viejo y no debe sacarla.
          if (session.clients.get(clientId)?.ws === ws) session.clients.delete(clientId);
          const leftAt = new Date();
          const joinedMs = new Date(participant.joinedAt).getTime();
          const durationSec = Math.max(1, Math.round((leftAt.getTime() - joinedMs) / 1000));
          await db
            .update(attendanceLogs)
            .set({ leftAt: leftAt.toISOString(), durationSec })
            .where(eq(attendanceLogs.id, attendanceId));
          const usedMins = Math.max(1, Math.ceil(durationSec / 60));
          await db
            .update(organizations)
            .set({ usedMinutes: sql`${organizations.usedMinutes} + ${usedMins}` })
            .where(eq(organizations.id, session.orgId));

          broadcastParticipants(session);
          void dispatchOrgWebhooks(session.orgId, 'participant.left', {
            roomCode: session.code,
            participantName: participant.name,
            durationSec,
          });

          if (session.clients.size === 0) {
            liveRooms.delete(session.code);
            void dispatchOrgWebhooks(session.orgId, 'room.ended', {
              roomId: session.roomId,
              roomCode: session.code,
            });
          }
        } catch (err) {
          console.error('WebSocket close cleanup failed:', err);
        }
      });
    } catch (error) {
      console.error('WebSocket connection error:', error);
      ws.close(1011, 'Server error');
    }
  });
}
