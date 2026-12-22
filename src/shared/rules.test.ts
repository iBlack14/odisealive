import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDirectInviteUrl,
  buildIceServersConfig,
  calculateUsageMetrics,
  canPerformRoomAction,
  computeAdaptiveMediaProfile,
  computePeruvianTaxBreakdown,
  detectCardBrand,
  formatCardNumberInput,
  generateIcsCalendarInvite,
  isOriginAllowed,
  paginateParticipants,
  parseDirectJoinLocation,
  resolveRecordingExtension,
  sanitizeRecordingId,
  signWebhookPayload,
  validatePeruTaxDocument,
  validateSafeWebhookUrl,
  verifyWebhookSignature,
} from './rules';
import type { ParticipantState, Room } from './types';

test('RBAC enforces host, cohost, viewer and interpreter permissions', () => {
  assert.equal(canPerformRoomAction('host', 'lock_room'), true);
  assert.equal(canPerformRoomAction('host', 'end_room'), true);
  assert.equal(canPerformRoomAction('cohost', 'end_room'), false);
  assert.equal(canPerformRoomAction('cohost', 'transfer_host'), false);
  assert.equal(canPerformRoomAction('viewer', 'speak'), false);
  assert.equal(canPerformRoomAction('viewer', 'send_chat'), true);
  assert.equal(canPerformRoomAction('interpreter', 'broadcast_interpretation'), true);
});

test('Embed origin validation supports exact and wildcard subdomains strictly', () => {
  const allowed = ['localhost', 'canvas.pucp.edu.pe', '*.moodlecloud.com'];
  assert.equal(isOriginAllowed('http://localhost:3000', allowed), true);
  assert.equal(isOriginAllowed('https://canvas.pucp.edu.pe/courses/1', allowed), true);
  assert.equal(isOriginAllowed('https://uni.moodlecloud.com', allowed), true);
  assert.equal(isOriginAllowed('https://moodlecloud.com', allowed), false);
  assert.equal(isOriginAllowed('https://evil-canvas.pucp.edu.pe', allowed), false);
  assert.equal(isOriginAllowed('javascript:alert(1)', allowed), false);
});

test('Webhook URL SSRF guard rejects loopback and private IP ranges', () => {
  assert.equal(validateSafeWebhookUrl('https://api.odiseacloud.pe/hooks').valid, true);
  assert.equal(validateSafeWebhookUrl('http://127.0.0.1:8080/hook').valid, false);
  assert.equal(validateSafeWebhookUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateSafeWebhookUrl('https://192.168.1.20/webhook').valid, false);
  assert.equal(validateSafeWebhookUrl('ftp://example.com/hook').valid, false);
});

test('Webhook HMAC signing verifies intact payloads and rejects tampering', () => {
  const secret = 'whsec_test_secret_123';
  const payload = JSON.stringify({ event: 'room.started', roomCode: 'ODI-101' });
  const ts = 1765000000;
  const sig = signWebhookPayload(payload, secret, ts);
  assert.equal(verifyWebhookSignature(payload, secret, ts, sig), true);
  assert.equal(verifyWebhookSignature(payload + ' ', secret, ts, sig), false);
});

test('Adaptive media degrades video resolution before cutting audio', () => {
  assert.equal(computeAdaptiveMediaProfile(1500, 0.5, false).tier, 'hd');
  assert.equal(computeAdaptiveMediaProfile(700, 1.0, false).tier, 'sd');
  assert.equal(computeAdaptiveMediaProfile(300, 4.0, false).tier, 'low');
  const audioOnly = computeAdaptiveMediaProfile(120, 2.0, false);
  assert.equal(audioOnly.tier, 'audio_only');
  assert.equal(audioOnly.videoEnabled, false);
  assert.equal(computeAdaptiveMediaProfile(2000, 0, true).tier, 'audio_only');
});

test('Participant pagination prioritizes pinned and active speakers', () => {
  const mk = (id: string, name: string): ParticipantState => ({
    id,
    name,
    role: 'participant',
    avatarUrl: null,
    audioEnabled: true,
    videoEnabled: true,
    screenSharing: false,
    handRaised: false,
    statusFlag: 'active',
    connectionQuality: 'good',
    audioChannel: 'main',
    dataSaver: false,
    breakoutRoomId: null,
    joinedAt: '2026-01-01T00:00:00Z',
  });
  const list = [mk('1', 'Ana'), mk('2', 'Beto'), mk('3', 'Carlos'), mk('4', 'Diana')];
  const res = paginateParticipants(list, 1, 2, ['4'], '3');
  assert.equal(res.totalPages, 2);
  assert.deepEqual(
    res.visible.map((p) => p.id),
    ['4', '3'],
  );
});

test('Billing quota calculation detects near-limit and exceeded states', () => {
  const ok = calculateUsageMetrics(1000, 1, 'free');
  assert.equal(ok.nearLimit, false);
  assert.equal(ok.exceeded, false);

  const warn = calculateUsageMetrics(2200, 1, 'free');
  assert.equal(warn.nearLimit, true);
  assert.equal(warn.exceeded, false);

  const over = calculateUsageMetrics(2500, 2, 'free');
  assert.equal(over.exceeded, true);
});

test('ICS calendar invite contains valid VCALENDAR structure and join link', () => {
  const room: Room = {
    id: 'r1',
    orgId: 'o1',
    code: 'ODI-2026',
    title: 'Clase de Redes',
    description: 'Sesión semanal',
    mode: 'education',
    status: 'scheduled',
    scheduledAt: '2026-12-20T15:00:00.000Z',
    recurrenceRule: 'weekly',
    waitingRoomEnabled: true,
    hasPasscode: false,
    isLocked: false,
    e2eeEnabled: false,
    maxParticipants: 100,
    allowChat: true,
    allowScreenShare: true,
    allowReactions: true,
    isPermanent: false,
    courseCode: 'SIS-401',
    rtmpStreamUrl: null,
    createdBy: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  const ics = generateIcsCalendarInvite(room, 'https://live.odiseacloud.pe');
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:Clase de Redes/);
  assert.match(ics, /https:\/\/live\.odiseacloud\.pe\/\?join=ODI-2026/);
});

test('ICE server builder returns STUN by default and includes TURN only when full credentials exist', () => {
  const stunOnly = buildIceServersConfig({});
  assert.equal(stunOnly.length, 1);
  assert.ok(Array.isArray(stunOnly[0].urls));

  const incompleteTurn = buildIceServersConfig({
    TURN_SERVER_URL: 'turn:turn.odiseacloud.pe:3478',
    TURN_USERNAME: 'odisea',
  });
  assert.equal(incompleteTurn.length, 1);

  const fullTurn = buildIceServersConfig({
    TURN_SERVER_URL: 'turn:turn.odiseacloud.pe:3478',
    TURN_USERNAME: 'odisea',
    TURN_CREDENTIAL: 'secret-turn-pass',
  });
  assert.equal(fullTurn.length, 2);
  assert.equal(fullTurn[1].urls, 'turn:turn.odiseacloud.pe:3478');
  assert.equal(fullTurn[1].username, 'odisea');
});

test('Recording ID sanitizer prevents path traversal and MIME resolver maps extensions safely', () => {
  assert.equal(sanitizeRecordingId('rec_abc12345'), 'rec_abc12345');
  assert.equal(sanitizeRecordingId('../etc/passwd'), null);
  assert.equal(sanitizeRecordingId('rec_bad/slash'), null);

  assert.deepEqual(resolveRecordingExtension('video/webm;codecs=vp8,opus'), {
    mimeType: 'video/webm',
    extension: 'webm',
  });
  assert.deepEqual(resolveRecordingExtension('video/mp4'), {
    mimeType: 'video/mp4',
    extension: 'mp4',
  });
  assert.deepEqual(resolveRecordingExtension('text/html'), {
    mimeType: 'video/webm',
    extension: 'webm',
  });
});

test('Direct invite URL builder and location parser handle direct tokens and invite routes cleanly', () => {
  const withToken = buildDirectInviteUrl('https://live.odiseacloud.pe/', 'odi-ab12-345', 'tok.sig');
  assert.equal(withToken, 'https://live.odiseacloud.pe/?join=ODI-AB12-345&t=tok.sig');

  const withoutToken = buildDirectInviteUrl('https://live.odiseacloud.pe', 'odi-ab12-345', null);
  assert.equal(withoutToken, 'https://live.odiseacloud.pe/?join=ODI-AB12-345');

  assert.deepEqual(parseDirectJoinLocation('/', '?join=odi-ab12-345&t=tok.sig'), {
    roomCode: 'ODI-AB12-345',
    directInviteToken: 'tok.sig',
  });
  assert.deepEqual(parseDirectJoinLocation('/invite/ODI-999', '?t=abc.xyz'), {
    roomCode: 'ODI-999',
    directInviteToken: 'abc.xyz',
  });
  assert.deepEqual(parseDirectJoinLocation('/', '?join=ODI-999'), {
    roomCode: 'ODI-999',
    directInviteToken: null,
  });
  assert.deepEqual(parseDirectJoinLocation('/', '?t=orphan'), {
    roomCode: null,
    directInviteToken: null,
  });
});

test('Peruvian billing helpers compute IGV breakdown, validate RUC/DNI, and detect card networks', () => {
  assert.deepEqual(computePeruvianTaxBreakdown(149), {
    subtotalPen: 126.27,
    igvPen: 22.73,
    totalPen: 149,
  });
  assert.equal(validatePeruTaxDocument('Factura', '20612849103').valid, true);
  assert.equal(validatePeruTaxDocument('Factura', '30612849103').valid, false);
  assert.equal(validatePeruTaxDocument('Factura', '206128').valid, false);
  assert.equal(validatePeruTaxDocument('Boleta', '71234567').valid, true);
  assert.equal(validatePeruTaxDocument('Boleta', '7123').valid, false);
  assert.equal(formatCardNumberInput('4532111122223333'), '4532 1111 2222 3333');
  assert.equal(detectCardBrand('4532 1111'), 'Visa');
  assert.equal(detectCardBrand('5412 7500'), 'Mastercard');
  assert.equal(detectCardBrand('3782 8224'), 'Amex');
});
