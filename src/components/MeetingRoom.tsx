import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellOff,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  Globe,
  Hand,
  HelpCircle,
  Keyboard,
  LayoutGrid,
  Link2,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Palette,
  PhoneOff,
  Pin,
  Power,
  Radio,
  Send,
  Shield,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Unlock,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import { copyTextToClipboard } from '../lib/clipboard';
import { buildDirectInviteUrl, canPerformRoomAction, computeAdaptiveMediaProfile, paginateParticipants } from '../shared/rules';
import type {
  BreakoutRoom,
  ChatMessage,
  EmbedLayout,
  IceServerConfig,
  Organization,
  ParticipantState,
  Poll,
  QnaItem,
  Room,
  RoomRole,
  WhiteboardStroke,
} from '../shared/types';
import type { PreJoinConfig } from './PreJoinLobby';
import { OdiseaLogo } from './OdiseaLogo';
import { WhiteboardCanvas } from './WhiteboardCanvas';
import { Confetti, ReactionsLayer, VoiceActivity, type FloatingReaction } from './RoomEffects';
import { getSoundPrefs, playSound, setSoundOutput, setSoundPrefs } from '../lib/sounds';

interface MeetingRoomProps {
  room: Room;
  org: Organization;
  joinToken: string;
  preJoin: PreJoinConfig;
  initialStream: MediaStream | null;
  directInviteToken?: string | null;
  embedMode?: boolean;
  embedLayout?: EmbedLayout;
  parentOrigin?: string | null;
  onLeave: () => void;
}

const REACTIONS = [
  { emoji: '👏', label: 'Aplaudir' },
  { emoji: '👍', label: 'Me gusta' },
  { emoji: '❤️', label: 'Me encanta' },
  { emoji: '😂', label: 'Me divierte' },
  { emoji: '😮', label: 'Me sorprende' },
  { emoji: '💡', label: 'Buena idea' },
  { emoji: '🎉', label: 'Celebrar con confeti' },
];

/** Con más personas, las entradas y salidas dejan de avisar para no interrumpir la clase. */
const MAX_PEOPLE_FOR_PRESENCE_ALERTS = 15;

interface CaptionLine {
  id: string;
  speakerName: string;
  text: string;
  translated?: string;
}

export function MeetingRoom({
  room,
  org,
  joinToken,
  preJoin,
  initialStream,
  directInviteToken = null,
  embedMode = false,
  embedLayout = 'full',
  parentOrigin = null,
  onLeave,
}: MeetingRoomProps) {
  const wsRef = useRef<WebSocket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(initialStream);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  /** Momento de entrada de cada participante: si cambia, se reconectó y hay que rehacer la llamada. */
  const peerSessionsRef = useRef<Map<string, string>>(new Map());
  const selfIdRef = useRef<string | null>(null);
  /** Último estado real de medios; se reenvía al reconectar en lugar del elegido en la sala previa. */
  const mediaRef = useRef({ audio: preJoin.audioEnabled, video: preJoin.videoEnabled, dataSaver: preJoin.dataSaver, sharing: false });
  const iceServersRef = useRef<IceServerConfig[]>([
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ]);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef<number>(0);
  const recordingCanvasTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevWaitingIdsRef = useRef<Set<string>>(new Set());
  const prevHandIdsRef = useRef<Set<string>>(new Set());
  const participantsInitializedRef = useRef(false);
  const prevPeopleRef = useRef<Map<string, ParticipantState>>(new Map());
  const enteredRef = useRef(false);
  const chatVisibleRef = useRef(false);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [connected, setConnected] = useState(false);
  const [wsNotice, setWsNotice] = useState<string | null>(null);
  const [terminatedReason, setTerminatedReason] = useState<string | null>(null);
  const [confirmEndRoom, setConfirmEndRoom] = useState(false);
  const [self, setSelf] = useState<ParticipantState | null>(null);
  const [inWaitingRoom, setInWaitingRoom] = useState(false);
  const [participants, setParticipants] = useState<ParticipantState[]>([]);
  const [waitingList, setWaitingList] = useState<ParticipantState[]>([]);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [netStats, setNetStats] = useState<{ bandwidthKbps: number; packetLossPct: number }>({
    bandwidthKbps: preJoin.dataSaver ? 120 : 1600,
    packetLossPct: 0.5,
  });

  // Room flags
  const [isLocked, setIsLocked] = useState(room.isLocked);
  const [allowChat, setAllowChat] = useState(room.allowChat);
  const [allowScreenShare, setAllowScreenShare] = useState(room.allowScreenShare);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingUploading, setRecordingUploading] = useState(false);
  const [recordingConsentAccepted, setRecordingConsentAccepted] = useState(false);

  // Collaboration states
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [qna, setQna] = useState<QnaItem[]>([]);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);
  const [breakoutRooms, setBreakoutRooms] = useState<BreakoutRoom[]>([]);
  const [materials, setMaterials] = useState<Array<{ id: string; title: string; file_type: string; url: string }>>([]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [confettiBurst, setConfettiBurst] = useState(0);
  const [unreadChat, setUnreadChat] = useState(0);
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [syncedMedia, setSyncedMedia] = useState<{ url: string; playing: boolean; timeSec: number; title: string } | null>(null);

  // UI View state
  const [layoutMode, setLayoutMode] = useState<'grid' | 'speaker' | 'cinema'>('grid');
  const [currentEmbedLayout, setCurrentEmbedLayout] = useState<EmbedLayout>(embedLayout);
  const [drawerOpen, setDrawerOpen] = useState(() => {
    if (embedLayout === 'video') return false;
    if (embedLayout === 'chat') return true;
    return typeof window === 'undefined' ? true : window.innerWidth >= 768;
  });
  const [activeTab, setActiveTab] = useState<'chat' | 'people' | 'engage' | 'whiteboard' | 'breakouts' | 'pro'>(
    embedLayout === 'chat' ? 'chat' : 'chat',
  );
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [gridPage, setGridPage] = useState(1);
  const [dataSaver, setDataSaver] = useState(preJoin.dataSaver);
  const [showReactionsBar, setShowReactionsBar] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showDevicesModal, setShowDevicesModal] = useState(false);
  const [availableDevices, setAvailableDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioInput, setSelectedAudioInput] = useState(preJoin.selectedAudioDeviceId || '');
  const [selectedVideoInput, setSelectedVideoInput] = useState(preJoin.selectedVideoDeviceId || '');
  const [selectedAudioOutput, setSelectedAudioOutput] = useState('');
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState(() => getSoundPrefs().enabled);
  const [soundVolume, setSoundVolume] = useState(() => getSoundPrefs().volume);
  const [copiedDirectLink, setCopiedDirectLink] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [cachedDirectToken, setCachedDirectToken] = useState<string | null>(directInviteToken);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [peopleSearch, setPeopleSearch] = useState('');

  // Inputs
  const [chatText, setChatText] = useState('');
  const [dmTargetId, setDmTargetId] = useState<string>('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsInput, setPollOptionsInput] = useState('Sí, perfecto\nNo, con cortes');
  const [qnaInput, setQnaInput] = useState('');
  const [breakoutCount, setBreakoutCount] = useState(2);
  const [breakoutBroadcast, setBreakoutBroadcast] = useState('');
  const [captionInput, setCaptionInput] = useState('');
  const [captionLang, setCaptionLang] = useState<'es' | 'en'>('es');
  const [autoTranslateEn, setAutoTranslateEn] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<Array<{ question: string; options: string[]; correctIndex: number }>>([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [materialTitle, setMaterialTitle] = useState('');
  const [materialUrl, setMaterialUrl] = useState('');

  const emitToHostApp = useCallback(
    (event: string, payload: Record<string, unknown> = {}) => {
      if (!embedMode || !window.parent || window.parent === window) return;
      const targetOrigin = parentOrigin || window.location.origin;
      window.parent.postMessage({ source: 'odisea-live-embed', event, payload }, targetOrigin);
    },
    [embedMode, parentOrigin],
  );

  const sendWs = useCallback((payload: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // Meeting elapsed timer
  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleCopyDirectInvite = useCallback(async () => {
    let token = cachedDirectToken;
    if (!token) {
      try {
        const headers: Record<string, string> = {};
        if (joinToken) headers['X-Room-Token'] = joinToken;
        if (getAuthToken()) headers.Authorization = `Bearer ${getAuthToken()}`;
        const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}/direct-invite`, {
          method: 'POST',
          headers,
        });
        if (res.ok) {
          const data = (await res.json()) as { inviteToken?: string };
          if (data.inviteToken) {
            token = data.inviteToken;
            setCachedDirectToken(token);
          }
        }
      } catch {
        // Fallback to code-only URL if offline
      }
    }
    const url = buildDirectInviteUrl(window.location.origin, room.code, token);
    await copyTextToClipboard(url);
    setCopiedDirectLink(true);
    setWsNotice('Enlace directo copiado: el invitado entra sin código ni clave.');
    setTimeout(() => setCopiedDirectLink(false), 2400);
    setTimeout(() => setWsNotice((prev) => (prev?.startsWith('Enlace directo copiado') ? null : prev)), 3200);
  }, [cachedDirectToken, joinToken, room.code]);

  const handleCopyRoomCode = useCallback(async () => {
    await copyTextToClipboard(room.code);
    setCopiedRoomCode(true);
    setTimeout(() => setCopiedRoomCode(false), 1800);
  }, [room.code]);

  // Attach local camera stream
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [self?.videoEnabled, layoutMode, gridPage]);

  /** Aviso flotante breve. Uno nuevo reemplaza al anterior y reinicia la cuenta. */
  const showNotice = useCallback((text: string, ms = 3000) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setWsNotice(text);
    noticeTimerRef.current = setTimeout(() => setWsNotice((prev) => (prev === text ? null : prev)), ms);
  }, []);

  // El chat a la vista no necesita contador ni sonido de mensajes.
  useEffect(() => {
    chatVisibleRef.current = currentEmbedLayout === 'chat' || (drawerOpen && currentEmbedLayout !== 'video' && activeTab === 'chat');
    if (chatVisibleRef.current) setUnreadChat(0);
  }, [drawerOpen, activeTab, currentEmbedLayout]);

  // Suena también cuando el anfitrión cambia tu micrófono, no solo al pulsar el botón.
  const prevAudioRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!self || inWaitingRoom) return;
    if (prevAudioRef.current !== null && prevAudioRef.current !== self.audioEnabled) {
      playSound(self.audioEnabled ? 'micOn' : 'micOff');
    }
    prevAudioRef.current = self.audioEnabled;
  }, [self?.audioEnabled, inWaitingRoom]);

  const outgoingTrack = useCallback((kind: 'audio' | 'video'): MediaStreamTrack | null => {
    const screen = kind === 'video' && mediaRef.current.sharing ? screenStreamRef.current?.getVideoTracks()[0] : null;
    return screen ?? localStreamRef.current?.getTracks().find((t) => t.kind === kind) ?? null;
  }, []);

  /** Pone en cada conexión abierta las pistas que toca enviar ahora. */
  const refreshOutgoing = useCallback(() => {
    peersRef.current.forEach((pc) => {
      pc.getTransceivers().forEach((t) => {
        const track = outgoingTrack(t.receiver.track.kind as 'audio' | 'video');
        if (t.sender.track !== track) t.sender.replaceTrack(track).catch(() => {});
      });
    });
  }, [outgoingTrack]);

  // El servidor decide quién puede hablar y compartir: las pistas siguen siempre ese estado.
  useEffect(() => {
    if (!self) return;
    mediaRef.current = {
      audio: self.audioEnabled,
      video: self.videoEnabled,
      dataSaver: self.dataSaver,
      sharing: self.screenSharing,
    };
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = self.audioEnabled;
    });
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = self.videoEnabled;
    });
    if (self.screenSharing && screenVideoRef.current) screenVideoRef.current.srcObject = screenStreamRef.current;
    refreshOutgoing();
  }, [self?.audioEnabled, self?.videoEnabled, self?.dataSaver, self?.screenSharing, refreshOutgoing]);

  // WebRTC Peer helper with TURN support + ICE Restart
  const createPeer = useCallback(
    (peerId: string, initiator: boolean) => {
      if (peersRef.current.has(peerId)) return peersRef.current.get(peerId)!;
      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current as RTCIceServer[],
      });
      if (initiator) {
        // Siempre se negocian audio y vídeo en ambos sentidos: así se puede activar la cámara
        // o compartir pantalla más tarde sin volver a negociar.
        for (const kind of ['audio', 'video'] as const) {
          pc.addTransceiver(outgoingTrack(kind) ?? kind, { direction: 'sendrecv' });
        }
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({ type: 'rtc:ice', targetId: peerId, payload: ev.candidate });
        }
      };
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          pc.restartIce?.();
          if (initiator) {
            pc.createOffer({ iceRestart: true })
              .then((offer) =>
                pc.setLocalDescription(offer).then(() => sendWs({ type: 'rtc:offer', targetId: peerId, payload: offer })),
              )
              .catch(() => {});
          }
        }
      };
      pc.ontrack = (ev) => {
        setRemoteStreams((prev) => {
          const others = (prev[peerId]?.getTracks() ?? []).filter((t) => t.kind !== ev.track.kind);
          return { ...prev, [peerId]: new MediaStream([...others, ev.track]) };
        });
      };
      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => sendWs({ type: 'rtc:offer', targetId: peerId, payload: offer })))
          .catch(() => {});
      }
      peersRef.current.set(peerId, pc);
      return pc;
    },
    [sendWs, outgoingTrack],
  );

  const closePeer = useCallback((peerId: string) => {
    peersRef.current.get(peerId)?.close();
    peersRef.current.delete(peerId);
    setRemoteStreams((prev) => {
      const { [peerId]: _closed, ...rest } = prev;
      return rest;
    });
  }, []);

  /** Mantiene una conexión con cada participante de la sala. En cada pareja llama el de id menor. */
  const syncPeers = useCallback(
    (list: ParticipantState[]) => {
      const me = list.find((p) => p.id === selfIdRef.current);
      const active = new Map((me ? list : []).filter((p) => p.id !== me?.id).map((p) => [p.id, p]));

      for (const [id, joinedAt] of [...peerSessionsRef.current]) {
        if (active.get(id)?.joinedAt !== joinedAt) {
          peerSessionsRef.current.delete(id);
          closePeer(id);
        }
      }
      for (const [id, p] of active) {
        peerSessionsRef.current.set(id, p.joinedAt);
        const nothingToSend = me!.role === 'viewer' && p.role === 'viewer';
        if (me!.id < id && !nothingToSend) createPeer(id, true);
      }
    },
    [closePeer, createPeer],
  );

  // Sample WebRTC peer stats every 8s when active peers exist
  useEffect(() => {
    const timer = setInterval(async () => {
      if (dataSaver) {
        setNetStats({ bandwidthKbps: 120, packetLossPct: 0.5 });
        return;
      }
      const firstPeer = peersRef.current.values().next().value as RTCPeerConnection | undefined;
      if (!firstPeer) return;
      try {
        const stats = await firstPeer.getStats();
        let packetsLost = 0;
        let packetsReceived = 0;
        let rttMs = 40;
        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && report.kind === 'video') {
            packetsLost += Number(report.packetsLost || 0);
            packetsReceived += Number(report.packetsReceived || 0);
          }
          if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime) {
            rttMs = Math.round(Number(report.currentRoundTripTime) * 1000);
          }
        });
        const totalPkts = packetsLost + packetsReceived;
        const lossPct = totalPkts > 0 ? Math.min(25, Math.round((packetsLost / totalPkts) * 1000) / 10) : 0.4;
        const estKbps = rttMs > 250 || lossPct > 6 ? 380 : rttMs > 120 ? 900 : 1650;
        setNetStats({ bandwidthKbps: estKbps, packetLossPct: lossPct });
        const quality = lossPct >= 7 || rttMs > 280 ? 'poor' : lossPct >= 2.5 || rttMs > 130 ? 'good' : 'excellent';
        sendWs({ type: 'media:update', connectionQuality: quality });
      } catch {
        // Ignore stats error if peer closes mid-sample
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [dataSaver, sendWs]);

  // Connect WebSocket with automatic reconnect
  useEffect(() => {
    let closedByUser = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(joinToken)}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setWsNotice(null);
      };

      ws.onmessage = async (event) => {
        let msg: any;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        switch (msg.type) {
          case 'room:init': {
            if (Array.isArray(msg.iceServers) && msg.iceServers.length > 0) {
              iceServersRef.current = msg.iceServers;
            }
            // Sala nueva o reconexión: las llamadas anteriores ya no sirven.
            [...peersRef.current.keys()].forEach(closePeer);
            peerSessionsRef.current.clear();
            selfIdRef.current = msg.self.id;
            // Se envía aquí y no al abrir el socket: antes de room:init el servidor aún no escucha.
            // En clases y webinars los asistentes empiezan silenciados aunque traigan el micrófono activo.
            const media = {
              audioEnabled: msg.self.audioEnabled && mediaRef.current.audio,
              videoEnabled: msg.self.videoEnabled && mediaRef.current.video,
              dataSaver: mediaRef.current.dataSaver,
              screenSharing: mediaRef.current.sharing,
            };
            ws.send(JSON.stringify({ type: 'media:update', ...media }));
            setSelf({ ...msg.self, ...media });
            setInWaitingRoom(Boolean(msg.inWaitingRoom));
            const initParticipants: ParticipantState[] = msg.participants || [];
            const initWaiting: ParticipantState[] = msg.waiting || [];
            prevWaitingIdsRef.current = new Set(initWaiting.map((w) => w.id));
            prevHandIdsRef.current = new Set(initParticipants.filter((p) => p.handRaised).map((p) => p.id));
            participantsInitializedRef.current = true;
            prevPeopleRef.current = new Map(initParticipants.map((p) => [p.id, p]));
            if (!msg.inWaitingRoom && !enteredRef.current) {
              enteredRef.current = true;
              playSound('enter');
            }
            setParticipants(initParticipants);
            setWaitingList(initWaiting);
            setMessages(msg.messages || []);
            setPolls(msg.polls || []);
            setQna(msg.qna || []);
            setStrokes(msg.whiteboardStrokes || []);
            setBreakoutRooms(msg.breakoutRooms || []);
            setMaterials(msg.materials || []);
            if (msg.roomFlags) {
              setIsLocked(Boolean(msg.roomFlags.isLocked));
              setAllowChat(Boolean(msg.roomFlags.allowChat));
              setAllowScreenShare(Boolean(msg.roomFlags.allowScreenShare));
              setIsRecording(Boolean(msg.roomFlags.isRecording));
              setSyncedMedia(msg.roomFlags.syncedMedia || null);
            }
            emitToHostApp('ready', { roomCode: room.code, role: msg.self?.role });
            break;
          }
          case 'room:participants': {
            const nextParticipants: ParticipantState[] = msg.participants || [];
            const nextWaiting: ParticipantState[] = msg.waiting || [];

            if (participantsInitializedRef.current) {
              const newWaiters = nextWaiting.filter((w) => !prevWaitingIdsRef.current.has(w.id));
              if (newWaiters.length > 0) {
                playSound('waiting');
                showNotice(`Sala de espera: ${newWaiters.map((w) => w.name).join(', ')} solicita ingresar.`, 4000);
                if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                  new Notification('Odisea Live — Sala de espera', {
                    body: `${newWaiters.map((w) => w.name).join(', ')} espera aprobación para entrar.`,
                  });
                }
              }

              const before = prevPeopleRef.current;
              const others = nextParticipants.filter((p) => p.id !== selfIdRef.current);
              const joined = others.filter((p) => !before.has(p.id));
              const gone = [...before.values()].filter(
                (p) => p.id !== selfIdRef.current && !nextParticipants.some((n) => n.id === p.id),
              );
              // Al salir de la sala de espera, los demás no "acaban de entrar": ya estaban.
              if (before.has(selfIdRef.current ?? '') && nextParticipants.length <= MAX_PEOPLE_FOR_PRESENCE_ALERTS) {
                if (joined.length > 0) {
                  playSound('join');
                  showNotice(`${joined.map((p) => p.name).join(', ')} se unió a la sala.`);
                } else if (gone.length > 0) {
                  playSound('leave');
                  showNotice(`${gone.map((p) => p.name).join(', ')} salió de la sala.`);
                }
              }
              const sharing = nextParticipants.find((p) => p.screenSharing && !before.get(p.id)?.screenSharing);
              if (sharing) {
                playSound('share');
                if (sharing.id !== selfIdRef.current) showNotice(`${sharing.name} está compartiendo pantalla.`);
              }

              const newHands = nextParticipants.filter((p) => p.handRaised && !prevHandIdsRef.current.has(p.id));
              if (newHands.length > 0) {
                playSound('hand');
                showNotice(`${newHands.map((p) => p.name).join(', ')} levantó la mano.`, 3500);
              }
            }

            prevWaitingIdsRef.current = new Set(nextWaiting.map((w) => w.id));
            prevHandIdsRef.current = new Set(nextParticipants.filter((p) => p.handRaised).map((p) => p.id));

            prevPeopleRef.current = new Map(nextParticipants.map((p) => [p.id, p]));
            setParticipants(nextParticipants);
            syncPeers(nextParticipants);
            setWaitingList(nextWaiting);
            setActiveSpeakerId(msg.activeSpeakerId || null);
            setSelf((prev) => {
              if (!prev) return prev;
              const mine = nextParticipants.find((p: ParticipantState) => p.id === prev.id);
              return mine || prev;
            });
            break;
          }
          case 'waiting:admitted': {
            setInWaitingRoom(false);
            enteredRef.current = true;
            playSound('enter');
            showNotice('Has sido admitido a la sala.', 3500);
            break;
          }
          case 'room:flags': {
            if (typeof msg.isLocked === 'boolean') setIsLocked(msg.isLocked);
            if (typeof msg.allowChat === 'boolean') setAllowChat(msg.allowChat);
            if (typeof msg.allowScreenShare === 'boolean') setAllowScreenShare(msg.allowScreenShare);
            if (typeof msg.isRecording === 'boolean') {
              setIsRecording(msg.isRecording);
              if (msg.isRecording) playSound('record');
              if (msg.isRecording) emitToHostApp('recording_started', { actor: msg.recordingActor });
            }
            break;
          }
          case 'host:mutedAll':
          case 'host:mutedYou': {
            if (localStreamRef.current) {
              localStreamRef.current.getAudioTracks().forEach((t) => {
                t.enabled = false;
              });
            }
            showNotice(`Micrófono silenciado por ${msg.actorName}.`, 3500);
            break;
          }
          case 'chat:message': {
            setMessages((prev) => (prev.some((m) => m.id === msg.message.id) ? prev : [...prev, msg.message]));
            if (msg.message.senderId !== selfIdRef.current && (!chatVisibleRef.current || document.hidden)) {
              playSound('message');
              if (!chatVisibleRef.current) setUnreadChat((n) => n + 1);
            }
            break;
          }
          case 'poll:created': {
            setPolls((prev) => (prev.some((p) => p.id === msg.poll.id) ? prev : [msg.poll, ...prev]));
            playSound('poll');
            showNotice(`Nueva encuesta: ${msg.poll.question}`, 4500);
            break;
          }
          case 'poll:updated': {
            setPolls((prev) => prev.map((p) => (p.id === msg.pollId ? { ...p, options: msg.options } : p)));
            break;
          }
          case 'poll:closed': {
            setPolls((prev) => prev.map((p) => (p.id === msg.pollId ? { ...p, closed: true } : p)));
            break;
          }
          case 'qna:created': {
            setQna((prev) => (prev.some((q) => q.id === msg.item.id) ? prev : [msg.item, ...prev]));
            break;
          }
          case 'qna:upvoted': {
            setQna((prev) => prev.map((q) => (q.id === msg.qnaId ? { ...q, upvotes: msg.upvotes } : q)));
            break;
          }
          case 'qna:answered': {
            setQna((prev) =>
              prev.map((q) => (q.id === msg.qnaId ? { ...q, answered: true, answerText: msg.answerText } : q)),
            );
            break;
          }
          case 'wb:stroke': {
            setStrokes((prev) => (prev.some((s) => s.id === msg.stroke.id) ? prev : [...prev, msg.stroke]));
            break;
          }
          case 'wb:cleared': {
            setStrokes([]);
            break;
          }
          case 'breakout:updated': {
            setBreakoutRooms(msg.breakoutRooms || []);
            break;
          }
          case 'breakout:announcement': {
            showNotice(`Aviso de ${msg.from}: ${msg.text}`, 5000);
            break;
          }
          case 'reaction:burst': {
            const item: FloatingReaction = {
              id: msg.id,
              senderName: msg.senderName,
              emoji: msg.emoji,
              x: 8 + Math.random() * 76,
            };
            playSound(msg.emoji === '👏' ? 'applause' : msg.emoji === '🎉' ? 'celebrate' : 'pop');
            if (msg.emoji === '🎉') setConfettiBurst((n) => n + 1);
            setReactions((prev) => [...prev.slice(-19), item]);
            setTimeout(() => {
              setReactions((prev) => prev.filter((r) => r.id !== item.id));
            }, 3400);
            break;
          }
          case 'caption:live': {
            let translated: string | undefined;
            if (autoTranslateEn && msg.text) {
              try {
                const tr = await apiFetch<{ translated: string }>('/api/ai/translate', {
                  method: 'POST',
                  body: JSON.stringify({ text: msg.text, targetLang: 'English' }),
                });
                translated = tr.translated;
              } catch {
                // Ignore if Gemini key is unconfigured
              }
            }
            setCaptions((prev) => [
              ...prev.slice(-3),
              { id: msg.id, speakerName: msg.speakerName, text: msg.text, translated },
            ]);
            break;
          }
          case 'mediaSync:state': {
            setSyncedMedia(msg.syncedMedia);
            break;
          }
          case 'rtc:offer': {
            const pc = createPeer(msg.fromId, false);
            await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
            for (const t of pc.getTransceivers()) {
              t.direction = 'sendrecv';
              await t.sender.replaceTrack(outgoingTrack(t.receiver.track.kind as 'audio' | 'video'));
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({ type: 'rtc:answer', targetId: msg.fromId, payload: answer });
            break;
          }
          case 'rtc:answer': {
            const pc = peersRef.current.get(msg.fromId);
            if (pc) await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
            break;
          }
          case 'rtc:ice': {
            const pc = peersRef.current.get(msg.fromId);
            if (pc && msg.payload) await pc.addIceCandidate(new RTCIceCandidate(msg.payload)).catch(() => {});
            break;
          }
          case 'room:kicked':
          case 'room:closed': {
            closedByUser = true;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            localStreamRef.current?.getTracks().forEach((t) => t.stop());
            screenStreamRef.current?.getTracks().forEach((t) => t.stop());
            peersRef.current.forEach((pc) => pc.close());
            peersRef.current.clear();
            playSound('exit');
            setTerminatedReason(msg.reason || 'La reunión ha finalizado.');
            break;
          }
          case 'error': {
            setWsNotice(msg.reason || msg.message || 'Desconectado de la sala.');
            break;
          }
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!closedByUser) {
          setWsNotice('Conexión inestable — reconectando automáticamente sin perder tu chat ni rol...');
          reconnectTimer = setTimeout(connect, 1800);
        }
      };
    }

    connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
    };
  }, [joinToken, room.code, autoTranslateEn, closePeer, createPeer, emitToHostApp, outgoingTrack, sendWs, showNotice, syncPeers]);

  // Listen to Embed host postMessage commands (strict origin validation)
  useEffect(() => {
    if (!embedMode) return;
    function onHostMessage(ev: MessageEvent) {
      const expectedOrigin = parentOrigin || window.location.origin;
      if (ev.origin !== expectedOrigin) return;
      if (!ev.data || ev.data.source !== 'odisea-host-app') return;
      if (ev.data.command === 'mute') {
        const nextMuted = Boolean(ev.data.payload?.muted);
        // Misma ruta que el botón: corta la pista de audio y respeta los permisos del rol.
        if (self && self.audioEnabled === nextMuted) toggleAudio();
      } else if (ev.data.command === 'toggleChat') {
        setDrawerOpen((o) => !o);
        setActiveTab('chat');
      } else if (ev.data.command === 'setLayout' && ev.data.payload?.layout) {
        setCurrentEmbedLayout(ev.data.payload.layout);
        if (ev.data.payload.layout === 'video') setDrawerOpen(false);
        if (ev.data.payload.layout === 'chat' || ev.data.payload.layout === 'sidebar') setDrawerOpen(true);
      } else if (ev.data.command === 'leave') {
        handleLeave();
      }
    }
    window.addEventListener('message', onHostMessage);
    return () => window.removeEventListener('message', onHostMessage);
  });

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'm' || e.key === 'M') toggleAudio();
      else if (e.key === 'v' || e.key === 'V') toggleVideo();
      else if (e.key === 'h' || e.key === 'H') toggleHand();
      else if (e.key === 'c' || e.key === 'C') {
        setDrawerOpen((o) => !o);
        setActiveTab('chat');
      } else if (e.key === '?') {
        setShowShortcuts((s) => !s);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** Pide el micrófono o la cámara si al entrar no se concedió. */
  async function ensureLocalTrack(kind: 'audio' | 'video'): Promise<boolean> {
    const current = localStreamRef.current?.getTracks() ?? [];
    if (current.some((t) => t.kind === kind && t.readyState === 'live')) return true;
    try {
      const extra = await navigator.mediaDevices.getUserMedia({ [kind]: true });
      localStreamRef.current = new MediaStream([...current.filter((t) => t.kind !== kind), ...extra.getTracks()]);
      if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      refreshOutgoing();
      return true;
    } catch {
      showNotice(`No hay acceso ${kind === 'audio' ? 'al micrófono' : 'a la cámara'}. Revisa los permisos del navegador.`, 4000);
      return false;
    }
  }

  async function toggleAudio() {
    if (!self) return;
    const next = !self.audioEnabled;
    if (next && !canPerformRoomAction(self.role, 'speak')) {
      showNotice('En modo clase/webinar, levanta la mano para que el anfitrión te conceda el micrófono.', 3000);
      return;
    }
    if (next && !(await ensureLocalTrack('audio'))) return;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    sendWs({ type: 'media:update', audioEnabled: next, speaking: next });
  }

  async function toggleVideo() {
    if (!self) return;
    const next = !self.videoEnabled;
    if (next && !(await ensureLocalTrack('video'))) return;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    sendWs({ type: 'media:update', videoEnabled: next });
  }

  function toggleHand() {
    if (!self) return;
    sendWs({ type: 'media:update', handRaised: !self.handRaised });
  }

  async function toggleScreenShare() {
    if (!self) return;
    if (self.screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      sendWs({ type: 'media:update', screenSharing: false });
      return;
    }
    if (!allowScreenShare && self.role !== 'host' && self.role !== 'cohost') {
      showNotice('Compartir pantalla está deshabilitado por el anfitrión.', 3000);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screenStreamRef.current = stream;
      stream.getVideoTracks()[0].contentHint = 'detail';
      stream.getVideoTracks()[0].onended = () => {
        screenStreamRef.current = null;
        sendWs({ type: 'media:update', screenSharing: false });
      };
      sendWs({ type: 'media:update', screenSharing: true });
    } catch {
      showNotice('No se pudo iniciar la captura de pantalla (permiso cancelado o no soportado).', 3000);
    }
  }

  function toggleDataSaver() {
    const next = !dataSaver;
    setDataSaver(next);
    if (next && self?.videoEnabled) {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
    }
    sendWs({ type: 'media:update', dataSaver: next, videoEnabled: !next });
  }

  function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatText.trim()) return;
    sendWs({
      type: 'chat:send',
      text: chatText.trim(),
      targetUserId: dmTargetId || null,
    });
    setChatText('');
  }

  function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    const opts = pollOptionsInput
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pollQuestion.trim() || opts.length < 2) return;
    sendWs({ type: 'poll:create', question: pollQuestion.trim(), options: opts });
    setPollQuestion('');
  }

  function handleQuickAudioPoll() {
    sendWs({
      type: 'poll:create',
      question: '¿Me escuchan con claridad?',
      isQuickAudioCheck: true,
      options: ['Sí, audio perfecto', 'Con eco o entrecortado', 'No escucho'],
    });
  }

  function handleAskQna(e: React.FormEvent) {
    e.preventDefault();
    if (!qnaInput.trim()) return;
    sendWs({ type: 'qna:ask', question: qnaInput.trim() });
    setQnaInput('');
  }

  function handleAddMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!materialTitle.trim() || !materialUrl.trim()) return;
    apiFetch(`/api/rooms/${encodeURIComponent(room.code)}/materials`, {
      method: 'POST',
      body: JSON.stringify({ title: materialTitle.trim(), fileType: 'Enlace', url: materialUrl.trim() }),
    })
      .then((res) => {
        setMaterials((prev) => [res.material, ...prev]);
        setMaterialTitle('');
        setMaterialUrl('');
      })
      .catch((err) => setWsNotice(err.message));
  }

  async function handleGenerateAiQuiz() {
    setQuizLoading(true);
    try {
      const res = await apiFetch<{ questions: Array<{ question: string; options: string[]; correctIndex: number }> }>(
        '/api/ai/quiz',
        {
          method: 'POST',
          body: JSON.stringify({
            topic: room.title,
            context: messages
              .slice(-8)
              .map((m) => m.text)
              .join(' '),
          }),
        },
      );
      setQuizQuestions(res.questions);
    } catch (err: any) {
      setWsNotice(err.message);
    } finally {
      setQuizLoading(false);
    }
  }

  async function openDevicesPanel() {
    setShowDevicesModal(true);
    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const list = await navigator.mediaDevices.enumerateDevices();
        setAvailableDevices(list);
      }
    } catch {
      // Ignore if enumerateDevices is blocked
    }
  }

  async function applyDeviceSelection(audioDeviceId: string, videoDeviceId: string, speakerDeviceId: string) {
    setSelectedAudioInput(audioDeviceId);
    setSelectedVideoInput(videoDeviceId);
    setSelectedAudioOutput(speakerDeviceId);
    setSoundOutput(speakerDeviceId);

    try {
      if (navigator.mediaDevices?.getUserMedia && (audioDeviceId || videoDeviceId)) {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            noiseSuppression: preJoin.noiseSuppression,
            echoCancellation: preJoin.echoCancellation,
            autoGainControl: preJoin.autoGainControl,
            deviceId: audioDeviceId ? { exact: audioDeviceId } : undefined,
          },
          video:
            self?.videoEnabled && !dataSaver
              ? {
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  deviceId: videoDeviceId ? { exact: videoDeviceId } : undefined,
                }
              : false,
        });

        const prevStream = localStreamRef.current;
        const newAudioTrack = nextStream.getAudioTracks()[0];
        const newVideoTrack = nextStream.getVideoTracks()[0];
        if (newAudioTrack) newAudioTrack.enabled = Boolean(self?.audioEnabled);
        if (newVideoTrack) newVideoTrack.enabled = Boolean(self?.videoEnabled && !dataSaver);

        // Si no se pidió un dispositivo (p. ej. cámara apagada), se conserva la pista anterior.
        const kept = (prevStream?.getTracks() ?? []).filter((t) => !nextStream.getTracks().some((n) => n.kind === t.kind));
        prevStream?.getTracks().filter((t) => !kept.includes(t)).forEach((t) => t.stop());
        localStreamRef.current = new MediaStream([...nextStream.getTracks(), ...kept]);
        refreshOutgoing();
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      }
      showNotice('Dispositivos de audio y video actualizados en vivo.', 2500);
      setShowDevicesModal(false);
    } catch {
      showNotice('No se pudo cambiar al dispositivo seleccionado.', 3000);
    }
  }

  function handleToggleSoundAlerts() {
    const next = !soundAlertsEnabled;
    setSoundAlertsEnabled(next);
    setSoundPrefs({ enabled: next });
    if (next) playSound('join');
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }

  async function handleToggleRecording() {
    if (!self || !canPerformRoomAction(self.role, 'start_recording')) return;

    if (!isRecording) {
      try {
        recordedChunksRef.current = [];
        recordingStartedAtRef.current = Date.now();

        const combined = new MediaStream();
        const activeVideo =
          screenStreamRef.current?.getVideoTracks()[0] || localStreamRef.current?.getVideoTracks()[0];
        const activeAudio =
          localStreamRef.current?.getAudioTracks()[0] || screenStreamRef.current?.getAudioTracks()[0];

        if (activeVideo) {
          combined.addTrack(activeVideo);
        } else if (typeof HTMLCanvasElement !== 'undefined') {
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 360;
          const ctx = canvas.getContext('2d');
          const drawFrame = () => {
            if (!ctx) return;
            ctx.fillStyle = '#04122b';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#0866f5';
            ctx.fillRect(0, 0, canvas.width, 6);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 22px sans-serif';
            ctx.fillText(room.title.slice(0, 38), 32, 140);
            ctx.fillStyle = '#38bdf8';
            ctx.font = '15px monospace';
            const elapsedSec = Math.max(0, Math.round((Date.now() - recordingStartedAtRef.current) / 1000));
            ctx.fillText(`Odisea Live · ${room.code} · ${elapsedSec}s`, 32, 178);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '14px sans-serif';
            ctx.fillText(`Participantes en sala: ${participants.length}`, 32, 214);
          };
          drawFrame();
          recordingCanvasTimerRef.current = setInterval(drawFrame, 500);
          const canvasStream = canvas.captureStream(5);
          canvasStream.getVideoTracks().forEach((t) => combined.addTrack(t));
        }

        if (activeAudio) {
          combined.addTrack(activeAudio);
        }

        const supportedMime =
          typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
            ? 'video/webm;codecs=vp8,opus'
            : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm')
              ? 'video/webm'
              : '';

        if (typeof MediaRecorder !== 'undefined' && combined.getTracks().length > 0) {
          const recorder = supportedMime
            ? new MediaRecorder(combined, { mimeType: supportedMime })
            : new MediaRecorder(combined);
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              recordedChunksRef.current.push(ev.data);
            }
          };
          recorder.start(500);
          mediaRecorderRef.current = recorder;
        }
      } catch {
        // Fallback smoothly to metadata recording if MediaRecorder cannot start
      }

      sendWs({ type: 'host:control', action: 'toggleRecording', value: true });
      return;
    }

    // Stop active MediaRecorder and upload captured WebM video
    if (recordingCanvasTimerRef.current) {
      clearInterval(recordingCanvasTimerRef.current);
      recordingCanvasTimerRef.current = null;
    }

    const activeRecorder = mediaRecorderRef.current;
    if (activeRecorder && activeRecorder.state !== 'inactive') {
      setRecordingUploading(true);
      const durationSec = Math.max(1, Math.round((Date.now() - recordingStartedAtRef.current) / 1000));
      const mime = activeRecorder.mimeType || 'video/webm';

      const finalizedBlob = await new Promise<Blob>((resolve) => {
        activeRecorder.onstop = () => {
          resolve(new Blob(recordedChunksRef.current, { type: mime }));
        };
        activeRecorder.stop();
      });
      mediaRecorderRef.current = null;

      if (finalizedBlob.size > 0) {
        sendWs({ type: 'host:control', action: 'toggleRecording', value: false, hasClientMedia: true });
        try {
          const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}/recording-upload`, {
            method: 'POST',
            headers: {
              'Content-Type': mime.split(';')[0] || 'video/webm',
              'X-Room-Token': joinToken,
              'X-Recording-Duration': String(durationSec),
            },
            body: finalizedBlob,
          });
          if (!res.ok) {
            throw new Error('Error subiendo grabación.');
          }
          showNotice('Grabación de video guardada y lista en la sección Grabaciones.', 4000);
        } catch {
          showNotice('No se pudo subir el video al servidor.', 3500);
        } finally {
          setRecordingUploading(false);
        }
        return;
      }
      setRecordingUploading(false);
    }

    sendWs({ type: 'host:control', action: 'toggleRecording', value: false, hasClientMedia: false });
  }

  function handleLeave() {
    if (!inWaitingRoom && !terminatedReason) playSound('exit');
    if (recordingCanvasTimerRef.current) {
      clearInterval(recordingCanvasTimerRef.current);
      recordingCanvasTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors on unmount
      }
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    wsRef.current?.close();
    emitToHostApp('left', { roomCode: room.code });
    onLeave();
  }

  const isHostOrCohost = self?.role === 'host' || self?.role === 'cohost';
  const myBreakout = breakoutRooms.find((b) => self?.breakoutRoomId && b.id === self.breakoutRoomId);
  const visiblePool = myBreakout
    ? participants.filter((p) => p.breakoutRoomId === myBreakout.id)
    : participants;

  const adaptiveMedia = computeAdaptiveMediaProfile(netStats.bandwidthKbps, netStats.packetLossPct, dataSaver);
  const pageSize = layoutMode === 'speaker' ? 4 : 6;
  const { visible: pagedParticipants, totalPages, currentPage } = paginateParticipants(
    visiblePool,
    gridPage,
    pageSize,
    [...participants.filter((p) => p.screenSharing).map((p) => p.id), ...pinnedIds],
    activeSpeakerId,
  );

  const brandName = org.hideOdiseaBrand ? org.name : 'Odisea Live';
  const roleLabels: Record<string, string> = {
    host: 'Anfitrión',
    cohost: 'Co-anfitrión',
    participant: 'Participante',
    panelist: 'Panelista',
    interpreter: 'Intérprete',
    viewer: 'Espectador',
  };

  if (terminatedReason) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
        <div className="animate-rise max-w-md w-full border border-line bg-white rounded-xl p-8 text-center space-y-4 shadow-[0_18px_42px_-24px_rgba(15,23,42,0.2)]">
          <div className="flex justify-center">
            {org.hideOdiseaBrand ? (
              <div className="w-12 h-12 rounded-full bg-brand-soft text-brand flex items-center justify-center border border-brand-line">
                <Power className="w-6 h-6" />
              </div>
            ) : (
              <OdiseaLogo size="sm" surface="light" />
            )}
          </div>
          <h1 className="font-display text-xl font-bold text-ink">Sesión finalizada</h1>
          <p className="text-sm text-body">{terminatedReason}</p>
          <button
            type="button"
            onClick={handleLeave}
            className="w-full py-2.5 px-4 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Volver al inicio
          </button>
        </div>
      </div>
    );
  }

  if (inWaitingRoom) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
        <div className="animate-rise max-w-md w-full border border-line bg-white rounded-xl p-8 text-center space-y-4 shadow-[0_18px_42px_-24px_rgba(15,23,42,0.2)]">
          <div className="relative w-12 h-12 mx-auto">
            <span aria-hidden="true" className="absolute inset-0 rounded-full bg-brand animate-halo" />
            <div className="relative w-12 h-12 rounded-full bg-brand-soft text-brand flex items-center justify-center border border-brand-line">
              <Lock className="w-6 h-6" />
            </div>
          </div>
          <h1 className="font-display text-xl font-bold text-ink">Sala de espera</h1>
          <p className="text-sm text-body">
            Estás conectado como <strong className="text-ink">{self?.name}</strong>. El anfitrión de{' '}
            <strong className="text-ink">{room.title}</strong> te dará acceso en breve.
          </p>
          <button
            type="button"
            onClick={handleLeave}
            className="px-4 py-2 rounded-lg border border-line bg-canvas text-xs font-semibold text-body hover:bg-brand-soft hover:text-ink cursor-pointer"
          >
            Salir de la espera
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="meeting-room"
      className="relative h-screen bg-canvas text-ink flex flex-col overflow-hidden select-none"
    >
      {/* Top Studio Bar */}
      {currentEmbedLayout !== 'chat' && (
        <header className="h-14 px-3 sm:px-4 border-b border-line bg-white/95 backdrop-blur-md flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {org.hideOdiseaBrand ? (
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-sky to-brand flex items-center justify-center shadow-sm">
                  <Video className="w-3.5 h-3.5 text-white" />
                </span>
                <span className="font-display font-bold text-sm text-ink whitespace-nowrap">{brandName}</span>
              </div>
            ) : (
              <OdiseaLogo size="sm" surface="light" className="shrink-0" />
            )}
            <span aria-hidden="true" className="text-line">/</span>
            <span className="text-sm font-medium text-body truncate">{room.title}</span>

            <button
              type="button"
              onClick={() => void handleCopyRoomCode()}
              aria-label="Copiar código de sala"
              title="Copiar código de sala"
              className={`hidden ${embedMode ? 'xl:inline-flex' : 'md:inline-flex'} items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-soft border border-brand-line hover:border-brand font-mono text-[12px] font-semibold text-brand whitespace-nowrap cursor-pointer transition-colors`}
            >
              <span>{room.code}</span>
              {copiedRoomCode ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 opacity-80" />}
            </button>

            {!embedMode && (!isLocked || isHostOrCohost) && (
              <button
                type="button"
                data-testid="header-copy-direct-link-btn"
                onClick={() => void handleCopyDirectInvite()}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-soft border border-brand-line hover:bg-brand-soft text-brand text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                {copiedDirectLink ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <UserPlus className="w-3.5 h-3.5" />
                )}
                <span>{copiedDirectLink ? '¡Enlace copiado!' : 'Invitar directo'}</span>
              </button>
            )}

            <span className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-canvas border border-line font-mono text-[12px] text-body tabular-nums whitespace-nowrap">
              <Clock className="w-3 h-3 text-brand" />
              <span>
                {String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:{String(elapsedSec % 60).padStart(2, '0')}
              </span>
            </span>

            {room.e2eeEnabled && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-emerald-600 whitespace-nowrap">
                <Shield className="w-3.5 h-3.5" /> E2EE
              </span>
            )}
            {isLocked && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 whitespace-nowrap">
                <Lock className="w-3.5 h-3.5" /> Bloqueada
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isRecording && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs font-semibold">
                <Radio className="w-3.5 h-3.5 animate-pulse" /> Grabando
              </span>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-canvas border border-line text-xs font-medium text-body tabular-nums">
              <Wifi className={`w-3.5 h-3.5 ${connected ? 'text-emerald-600' : 'text-amber-500'}`} />
              <span>{adaptiveMedia.label}</span>
            </span>
            <div className="hidden sm:flex items-center gap-0.5 p-0.5 bg-canvas border border-line rounded-lg">
              {(['grid', 'speaker', 'cinema'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLayoutMode(m)}
                  className={`px-2.5 py-1 text-[12px] font-semibold rounded-lg transition-colors cursor-pointer ${
                    layoutMode === m ? 'bg-brand text-white shadow-sm' : 'text-body hover:text-ink'
                  }`}
                >
                  {m === 'grid' ? 'Cuadrícula' : m === 'speaker' ? 'Orador' : 'Cine'}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label={soundAlertsEnabled ? 'Silenciar sonidos de la sala' : 'Activar sonidos de la sala'}
              title={soundAlertsEnabled ? 'Sonidos activos (volumen en Dispositivos)' : 'Sonidos desactivados'}
              onClick={handleToggleSoundAlerts}
              className={`p-2 rounded-lg border border-line bg-canvas cursor-pointer transition-colors ${
                soundAlertsEnabled
                  ? 'text-brand hover:border-brand-line'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {soundAlertsEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              aria-label="Atajos de teclado"
              onClick={() => setShowShortcuts((s) => !s)}
              className="p-2 rounded-lg border border-line bg-canvas text-body hover:text-ink hover:border-brand-line cursor-pointer transition-colors"
            >
              <Keyboard className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* Recording Consent Banner */}
      {isRecording && !recordingConsentAccepted && (
        <div
          role="status"
          className="animate-fade px-3 sm:px-4 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 sm:gap-4 text-xs text-amber-900"
        >
          <span>
            Esta sesión está siendo grabada y transcrita en la nube para fines del curso u organización. Al permanecer en la sala aceptas el aviso de privacidad.
          </span>
          <button
            type="button"
            onClick={() => setRecordingConsentAccepted(true)}
            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-semibold whitespace-nowrap cursor-pointer"
          >
            Entendido
          </button>
        </div>
      )}

      {/* Waiting Room Host Alert */}
      {isHostOrCohost && waitingList.length > 0 && (
        <div className="animate-fade px-3 sm:px-4 py-2 bg-brand-soft border-b border-brand-line flex flex-wrap items-center justify-between gap-2 sm:gap-4 text-xs">
          <span className="text-ink font-medium">
            {waitingList.length} persona(s) en sala de espera: {waitingList.map((w) => w.name).join(', ')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => sendWs({ type: 'host:control', action: 'admit', targetId: 'ALL' })}
              className="px-3 py-1 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
            >
              Admitir a todos
            </button>
          </div>
        </div>
      )}

      {/* Breakout room indicator */}
      {myBreakout && (
        <div className="px-4 py-2 bg-sky-50 border-b border-sky-200 text-xs text-sky-900 flex items-center justify-between">
          <span className="font-medium">Estás en {myBreakout.name}</span>
          <span>Regreso automático al finalizar el grupo</span>
        </div>
      )}

      {/* Toast / Notice */}
      {wsNotice && (
        <div
          role="status"
          className={`absolute inset-x-0 z-45 flex justify-start px-6 pointer-events-none ${currentEmbedLayout === 'chat' ? 'top-3' : 'top-20'}`}
        >
          <div key={wsNotice} className="animate-toast max-w-lg px-4 py-2.5 rounded-xl bg-night/95 text-white text-xs font-medium text-center shadow-xl">
            {wsNotice}
          </div>
        </div>
      )}

      {/* El audio va aparte del vídeo: se oye también a quien tiene la cámara apagada o está en otra página */}
      {participants
        .filter((p) => p.id !== self?.id && remoteStreams[p.id] && p.breakoutRoomId === (self?.breakoutRoomId ?? null))
        .map((p) => (
          <RemoteAudio key={p.id} stream={remoteStreams[p.id]} audioOutputId={selectedAudioOutput} />
        ))}

      {/* Main Stage + Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Video Stage */}
        {currentEmbedLayout !== 'chat' && (
          <main className="flex-1 relative p-3 sm:p-4 flex flex-col min-w-0 overflow-hidden bg-canvas">
            {/* Screen share preview if active */}
            {self?.screenSharing && (
              <div className="mb-3 rounded-lg border border-brand-line bg-white p-2.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3">
                  <video ref={screenVideoRef} autoPlay muted playsInline className="w-32 h-20 rounded-lg object-cover bg-slate-800" />
                  <div>
                    <p className="text-xs font-semibold text-brand">Estás compartiendo tu pantalla (vista previa anfitrión)</p>
                    <p className="text-[12px] text-body">El audio del sistema se incluye cuando el navegador lo permite.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleScreenShare}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Detener
                </button>
              </div>
            )}

            {/* Synced video player if active */}
            {syncedMedia && (
              <div className="mb-3 rounded-lg border border-line bg-white px-4 py-2.5 flex items-center justify-between text-xs text-ink shadow-sm">
                <span>Video sincronizado para la sala: {syncedMedia.title}</span>
                <a
                  href={syncedMedia.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand hover:underline font-semibold"
                >
                  Abrir recurso
                </a>
              </div>
            )}

            {/* Video Grid */}
            <div
              className={`flex-1 grid gap-3 min-h-0 ${
                layoutMode === 'cinema' || pagedParticipants.length === 1
                  ? 'grid-cols-1'
                  : pagedParticipants.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {pagedParticipants.map((p) => {
                const isSelf = p.id === self?.id;
                const isPinned = pinnedIds.includes(p.id);
                const stream = isSelf ? localStreamRef.current : remoteStreams[p.id];
                const showVideo = ((p.videoEnabled && !p.dataSaver) || (p.screenSharing && !isSelf)) && (isSelf ? Boolean(stream && stream.getVideoTracks().length > 0) : Boolean(stream));
                const audioTrack = stream?.getAudioTracks()[0] ?? null;

                return (
                  <div
                    key={p.id}
                    className={`relative rounded-xl overflow-hidden bg-gradient-to-br from-[#263345] via-[#2c3b50] to-[#1f2a3a] border border-line/80 animate-tile flex items-center justify-center shadow-[0_14px_34px_-18px_rgba(15,23,42,0.35)] ${p.screenSharing && !isSelf && pagedParticipants.length > 1 ? 'md:col-span-2 md:row-span-2' : ''}`}
                  >
                    {showVideo && isSelf ? (
                      <video
                        ref={localVideoRef}
                        autoPlay
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : showVideo && stream ? (
                      <RemoteVideo stream={stream} contain={p.screenSharing} />
                    ) : (
                      <div className="relative flex flex-col items-center justify-center space-y-2.5 p-6">
                        <div className="pointer-events-none absolute w-36 h-36 rounded-full bg-sky-400/10 blur-2xl" />
                        {p.avatarUrl ? (
                          <img
                            src={p.avatarUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="voice-avatar relative z-10 w-24 h-24 rounded-full object-cover border-2 border-slate-400/40 shadow-md"
                          />
                        ) : (
                          <div className="voice-avatar relative z-10 w-24 h-24 rounded-full bg-[#36475f] border-2 border-slate-400/40 flex items-center justify-center font-display text-2xl font-bold text-white shadow-md">
                            {p.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span className="relative z-10 text-xs text-slate-200 font-medium">
                          {p.dataSaver ? 'Modo solo audio' : 'Cámara desactivada'}
                        </span>
                      </div>
                    )}

                    <VoiceActivity track={audioTrack} enabled={p.audioEnabled} />

                    {/* Top-right pin & hand status */}
                    <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
                      {p.handRaised && (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1 shadow animate-toast">
                          <Hand className="w-3.5 h-3.5 animate-wave origin-bottom" /> Mano
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={isPinned ? `Desfijar a ${p.name}` : `Fijar a ${p.name}`}
                        onClick={() =>
                          setPinnedIds((prev) =>
                            prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id],
                          )
                        }
                        className={`p-2 rounded-lg border backdrop-blur-md transition-colors cursor-pointer ${
                          isPinned
                            ? 'bg-brand border-brand-sky/60 text-white'
                            : 'bg-slate-900/65 border-white/15 text-slate-100 hover:bg-slate-900/85'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Bottom measured glass nameplate */}
                    <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 pointer-events-none">
                      <div className="min-w-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/75 border border-white/15 backdrop-blur-md text-xs shadow-md">
                        <span className="flex items-end gap-0.5 h-3 shrink-0" aria-hidden="true">
                          {[0.45, 0.78, 0.6].map((peak) => (
                            <span
                              key={peak}
                              style={{ '--peak': peak } as React.CSSProperties}
                              className={`voice-bar w-0.5 rounded-sm ${p.audioEnabled ? 'bg-emerald-400' : 'bg-slate-400'}`}
                            />
                          ))}
                        </span>
                        <span className="font-semibold text-white truncate">
                          {p.name} {isSelf ? '(Tú)' : ''}
                        </span>
                        <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-white/15 text-sky-200 shrink-0">
                          {roleLabels[p.role] || p.role}
                        </span>
                        {p.statusFlag !== 'active' && (
                          <span className="text-amber-300 text-[12px] shrink-0">
                            · {p.statusFlag === 'away' ? 'Ausente' : 'Ocupado'}
                          </span>
                        )}
                      </div>

                      <span
                        className={`w-8 h-8 rounded-lg border backdrop-blur-md flex items-center justify-center shrink-0 shadow ${
                          p.audioEnabled
                            ? 'bg-slate-900/75 border-emerald-400/40 text-emerald-400'
                            : 'bg-red-600/90 border-red-400/50 text-white'
                        }`}
                      >
                        {p.audioEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Grid pagination for large calls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-3 text-xs text-body">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setGridPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg bg-white border border-line text-ink disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="tabular-nums font-medium">
                  Página {currentPage} de {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setGridPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg bg-white border border-line text-ink disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <ReactionsLayer reactions={reactions} />
            <Confetti burst={confettiBurst} />

            {/* Live Captions Overlay */}
            {captions.length > 0 && (
              <div className="mt-3 mx-auto max-w-2xl w-full bg-white/95 border border-line rounded-lg px-4 py-2.5 text-center space-y-1 shadow-md">
                {captions.slice(-2).map((c) => (
                  <div key={c.id} className="text-xs">
                    <span className="font-semibold text-brand">{c.speakerName}: </span>
                    <span className="text-ink">{c.text}</span>
                    {c.translated && <p className="text-body italic mt-0.5">{c.translated}</p>}
                  </div>
                ))}
              </div>
            )}
          </main>
        )}

        {/* Right Collaboration Drawer */}
        {drawerOpen && currentEmbedLayout !== 'video' && (
          <aside
            className={`animate-panel border-l border-line bg-white text-ink flex flex-col shrink-0 ${
              embedMode
                ? 'w-64 sm:w-72'
                : 'fixed inset-x-0 top-14 bottom-[70px] z-40 sm:static sm:inset-auto sm:z-auto w-full sm:w-96'
            }`}
          >
            <div className="p-2.5 border-b border-line-soft">
              <div className="p-1 rounded-lg bg-canvas border border-line grid grid-cols-6 gap-1">
                {(
                  [
                    { id: 'chat', icon: MessageSquare, label: 'Chat' },
                    { id: 'people', icon: Users, label: 'Personas' },
                    { id: 'engage', icon: BarChart3, label: 'Encuestas y Q&A' },
                    { id: 'whiteboard', icon: Palette, label: 'Pizarra' },
                    { id: 'breakouts', icon: LayoutGrid, label: 'Grupos' },
                    { id: 'pro', icon: Sparkles, label: 'Subtítulos e IA' },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-label={tab.label}
                      title={tab.label}
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative py-2 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
                        isActive
                          ? 'bg-brand text-white shadow-sm'
                          : 'text-body hover:bg-white hover:text-ink'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {tab.id === 'people' && (
                        <span
                          className={`absolute -top-1 -right-0.5 min-w-[16px] h-4 px-1 rounded-lg text-[11px] font-bold flex items-center justify-center border ${
                            isActive
                              ? 'bg-white text-brand border-brand'
                              : 'bg-brand text-white border-white'
                          }`}
                        >
                          {participants.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div key={activeTab} className="animate-fade flex-1 overflow-y-auto p-4 space-y-4">
              {/* CHAT TAB */}
              {activeTab === 'chat' && (
                <div className="flex flex-col h-full justify-between space-y-3">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-ink">Chat de la sala</span>
                      <select
                        aria-label="Destinatario del mensaje"
                        value={dmTargetId}
                        onChange={(e) => setDmTargetId(e.target.value)}
                        className="bg-canvas border border-line rounded-lg px-2 py-1 text-[12px] text-ink"
                      >
                        <option value="">Todos en la sala</option>
                        {participants
                          .filter((p) => p.id !== self?.id)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              Privado a: {p.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
                      {messages.map((m) => {
                        const isPrivate = Boolean(m.targetUserId);
                        const isFromMe = m.senderId === self?.id;
                        const recipientName = isPrivate
                          ? isFromMe
                            ? participants.find((p) => p.id === m.targetUserId)?.name || 'Participante'
                            : 'ti'
                          : null;
                        return (
                          <div
                            key={m.id}
                            className={`animate-rise p-2.5 rounded-lg border space-y-1 ${
                              isPrivate
                                ? 'bg-brand-soft border-brand-line'
                                : 'bg-canvas border-line-soft'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[12px] text-muted">
                              <span className="font-semibold text-brand">
                                {isPrivate
                                  ? isFromMe
                                    ? `Tú → ${recipientName} (Privado)`
                                    : `${m.senderName} → ti (Privado)`
                                  : m.senderName}
                              </span>
                              <span className="tabular-nums">
                                {new Date(m.createdAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-xs text-ink whitespace-pre-wrap break-words">{m.text}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-line-soft">
                    {dmTargetId && (
                      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-brand-soft border border-brand-line text-[12px] text-brand">
                        <span>
                          Privado para:{' '}
                          <strong>{participants.find((p) => p.id === dmTargetId)?.name || 'Participante'}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setDmTargetId('')}
                          className="font-semibold hover:underline cursor-pointer"
                        >
                          Cambiar a todos
                        </button>
                      </div>
                    )}
                    <form onSubmit={handleSendChat} className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="Escribir mensaje en el chat"
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder={
                          !allowChat && !isHostOrCohost
                            ? 'Chat deshabilitado'
                            : dmTargetId
                              ? 'Escribe un mensaje privado...'
                              : 'Escribe un mensaje o @mención...'
                        }
                        disabled={!allowChat && !isHostOrCohost}
                        className="flex-1 px-3 py-2 rounded-lg bg-canvas border border-line text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/30"
                      />
                      <button
                        type="submit"
                        aria-label="Enviar mensaje"
                        className="p-2 rounded-lg bg-brand hover:bg-brand-hover text-white cursor-pointer transition-colors"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* PARTICIPANTS & DIRECT INVITE TAB */}
              {activeTab === 'people' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-ink">
                      Participantes ({participants.length})
                    </h2>
                    {isHostOrCohost && (
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'host:control', action: 'muteAll' })}
                        className="px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 hover:bg-amber-100 text-xs font-semibold text-amber-800 cursor-pointer transition-colors"
                      >
                        Silenciar a todos
                      </button>
                    )}
                  </div>

                  {/* Direct Access Invite Card (available to both Host & Participants) */}
                  {(!isLocked || isHostOrCohost) && (
                    <div className="p-3.5 rounded-lg bg-brand-soft border border-brand-line space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-white border border-brand-line text-brand flex items-center justify-center shrink-0">
                            <UserPlus className="w-3.5 h-3.5" />
                          </span>
                          <p className="text-xs font-bold text-ink truncate">Invitar participantes</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyRoomCode()}
                          title="Copiar código de sala"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-brand-line hover:border-brand font-mono text-[12px] font-semibold text-brand shrink-0 cursor-pointer"
                        >
                          <span>{copiedRoomCode ? 'Copiado' : room.code}</span>
                          {copiedRoomCode ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      <p className="text-[12px] text-body leading-relaxed">
                        Comparte el enlace directo para que entren sin código ni clave.
                      </p>

                      <button
                        type="button"
                        data-testid="people-copy-direct-link-btn"
                        onClick={() => void handleCopyDirectInvite()}
                        className="w-full py-2 px-3 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {copiedDirectLink ? (
                          <Check className="w-3.5 h-3.5 text-emerald-200" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedDirectLink ? '¡Enlace directo copiado!' : 'Copiar enlace de acceso directo'}
                        </span>
                      </button>
                    </div>
                  )}

                  {isHostOrCohost && (
                    <div className="p-3.5 rounded-lg bg-canvas border border-line space-y-2.5 text-xs">
                      <p className="font-semibold text-ink">Controles del anfitrión</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'host:control', action: 'lockRoom', value: !isLocked })}
                          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border font-medium cursor-pointer transition-colors ${
                            isLocked
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-white border-line hover:border-brand/50 text-ink'
                          }`}
                        >
                          {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          <span>{isLocked ? 'Desbloquear' : 'Bloquear sala'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'host:control', action: 'togglePermissions', allowChat: !allowChat })}
                          className="inline-flex items-center justify-center px-2.5 py-2 rounded-lg bg-white border border-line hover:border-brand/50 text-ink font-medium cursor-pointer transition-colors"
                        >
                          {allowChat ? 'Desactivar chat' : 'Permitir chat'}
                        </button>
                        <button
                          type="button"
                          disabled={recordingUploading}
                          onClick={handleToggleRecording}
                          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border font-medium cursor-pointer transition-colors ${
                            isRecording
                              ? 'bg-red-600 border-red-600 text-white'
                              : 'bg-white border-line hover:border-brand/50 text-ink'
                          }`}
                        >
                          <Radio className="w-3.5 h-3.5" />
                          <span>
                            {recordingUploading
                              ? 'Guardando...'
                              : isRecording
                                ? 'Detener video'
                                : 'Grabar video'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyDirectInvite()}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-brand-soft border border-brand-line hover:bg-brand-soft text-brand font-semibold cursor-pointer transition-colors"
                        >
                          {copiedDirectLink ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedDirectLink ? 'Copiado' : 'Copiar enlace'}</span>
                        </button>
                      </div>

                      {self?.role === 'host' && (
                        confirmEndRoom ? (
                          <div className="pt-1 flex items-center justify-between gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200">
                            <span className="text-[12px] font-semibold text-red-700">¿Cerrar para todos?</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmEndRoom(false);
                                  sendWs({ type: 'host:control', action: 'endRoom' });
                                }}
                                className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-500 text-white text-[12px] font-semibold cursor-pointer"
                              >
                                Finalizar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmEndRoom(false)}
                                className="px-2 py-1 rounded-md bg-white border border-line text-body text-[12px] font-medium cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmEndRoom(true)}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 font-semibold cursor-pointer transition-colors"
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>Finalizar reunión para todos</span>
                          </button>
                        )
                      )}
                    </div>
                  )}

                  {/* Simultaneous Interpretation Channel */}
                  <div className="p-3.5 rounded-lg bg-canvas border border-line space-y-2">
                    <label htmlFor="interp-channel" className="text-xs font-semibold text-ink flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-brand" /> Canal de interpretación de audio
                    </label>
                    <select
                      id="interp-channel"
                      value={self?.audioChannel || 'main'}
                      onChange={(e) => sendWs({ type: 'media:update', audioChannel: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-line text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand/30"
                    >
                      <option value="main">Audio original de la sala</option>
                      <option value="es">Interpretación Español</option>
                      <option value="en">Interpretación English</option>
                      <option value="pt">Interpretación Português</option>
                    </select>
                  </div>

                  {waitingList.length > 0 && isHostOrCohost && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-amber-700">Sala de espera ({waitingList.length})</p>
                      {waitingList.map((w) => (
                        <div key={w.id} className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 flex items-center justify-between text-xs text-ink">
                          <span className="font-medium truncate">{w.name}</span>
                          <div className="flex gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => sendWs({ type: 'host:control', action: 'admit', targetId: w.id })}
                              className="px-2.5 py-1 rounded-lg bg-brand text-white font-semibold cursor-pointer"
                            >
                              Admitir
                            </button>
                            <button
                              type="button"
                              onClick={() => sendWs({ type: 'host:control', action: 'deny', targetId: w.id })}
                              className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-600 font-medium cursor-pointer"
                            >
                              Denegar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {participants.length > 3 && (
                    <input
                      type="search"
                      aria-label="Filtrar participantes"
                      value={peopleSearch}
                      onChange={(e) => setPeopleSearch(e.target.value)}
                      placeholder="Buscar participante..."
                      className="w-full px-3 py-2 rounded-lg bg-canvas border border-line text-xs text-ink placeholder:text-muted"
                    />
                  )}

                  <div className="space-y-2">
                    {participants
                      .filter((p) => !peopleSearch.trim() || p.name.toLowerCase().includes(peopleSearch.toLowerCase()))
                      .map((p) => (
                        <div
                          key={p.id}
                          data-testid={`participant-card-${p.id}`}
                          className="p-3 rounded-lg bg-canvas border border-line-soft space-y-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {p.avatarUrl ? (
                                <img
                                  src={p.avatarUrl}
                                  alt={p.name}
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-8 rounded-full object-cover border border-line shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand to-brand-sky text-white flex items-center justify-center font-bold text-[12px] shrink-0">
                                  {p.name.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-ink truncate">
                                  {p.name} {p.id === self?.id ? '(Tú)' : ''}
                                </p>
                                <p className="text-[12px] text-muted flex items-center gap-1.5 truncate">
                                  <span className="text-brand font-medium">
                                    {roleLabels[p.role] || p.role}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-600 font-medium">
                                    {p.connectionQuality === 'excellent' ? 'Conexión óptima' : 'Red estable'}
                                  </span>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                title={p.audioEnabled ? 'Micrófono activo' : 'Micrófono silenciado'}
                                className={`w-7 h-7 rounded-lg bg-white border border-line-soft flex items-center justify-center ${
                                  p.audioEnabled ? 'text-emerald-600' : 'text-red-500'
                                }`}
                              >
                                {p.audioEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                              </span>
                              <span
                                title={p.videoEnabled && !p.dataSaver ? 'Cámara activa' : 'Cámara apagada'}
                                className={`w-7 h-7 rounded-lg bg-white border border-line-soft flex items-center justify-center ${
                                  p.videoEnabled && !p.dataSaver ? 'text-emerald-600' : 'text-[#94a3b8]'
                                }`}
                              >
                                {p.videoEnabled && !p.dataSaver ? (
                                  <Video className="w-3.5 h-3.5" />
                                ) : (
                                  <VideoOff className="w-3.5 h-3.5" />
                                )}
                              </span>
                            </div>
                          </div>

                          {p.id !== self?.id && (
                            <div className="pt-2 border-t border-line-soft flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={`Mensaje privado a ${p.name}`}
                                title={`Mensaje privado a ${p.name}`}
                                onClick={() => {
                                  setDmTargetId(p.id);
                                  setActiveTab('chat');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-line hover:border-brand hover:text-brand text-body font-medium cursor-pointer transition-colors"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Privado</span>
                              </button>
                              {isHostOrCohost && (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Silenciar a ${p.name}`}
                                    title={`Silenciar a ${p.name}`}
                                    onClick={() => sendWs({ type: 'host:control', action: 'muteOne', targetId: p.id })}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-line hover:border-amber-400 hover:text-amber-700 text-body font-medium cursor-pointer transition-colors"
                                  >
                                    <MicOff className="w-3.5 h-3.5" />
                                    <span>Silenciar</span>
                                  </button>
                                  <select
                                    aria-label={`Cambiar rol de ${p.name}`}
                                    value={p.role}
                                    onChange={(e) =>
                                      sendWs({ type: 'host:control', action: 'setRole', targetId: p.id, role: e.target.value })
                                    }
                                    className="flex-1 min-w-[105px] bg-white border border-line rounded-lg px-2 py-1 text-[12px] font-medium text-ink"
                                  >
                                    <option value="participant">Participante</option>
                                    <option value="panelist">Panelista</option>
                                    <option value="cohost">Co-anfitrión</option>
                                    <option value="interpreter">Intérprete</option>
                                    <option value="viewer">Espectador</option>
                                    <option value="host">Transferir anfitrión</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => sendWs({ type: 'host:control', action: 'kick', targetId: p.id })}
                                    className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 font-semibold cursor-pointer transition-colors"
                                  >
                                    Expulsar
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* POLLS & Q&A TAB */}
              {activeTab === 'engage' && (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-ink">Encuestas en vivo</h2>
                      {isHostOrCohost && (
                        <button
                          type="button"
                          onClick={handleQuickAudioPoll}
                          className="text-xs font-semibold text-brand hover:underline cursor-pointer"
                        >
                          + ¿Me escuchan?
                        </button>
                      )}
                    </div>

                    {isHostOrCohost && (
                      <form onSubmit={handleCreatePoll} className="p-3 rounded-lg bg-canvas border border-line space-y-2">
                        <input
                          type="text"
                          value={pollQuestion}
                          onChange={(e) => setPollQuestion(e.target.value)}
                          placeholder="Pregunta de votación..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-line text-xs text-ink"
                        />
                        <textarea
                          rows={2}
                          value={pollOptionsInput}
                          onChange={(e) => setPollOptionsInput(e.target.value)}
                          placeholder="Una opción por línea"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-line text-xs text-ink"
                        />
                        <button
                          type="submit"
                          className="w-full py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
                        >
                          Lanzar encuesta
                        </button>
                      </form>
                    )}

                    {polls.map((poll) => {
                      const totalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);
                      return (
                        <div key={poll.id} className="animate-rise p-3 rounded-lg bg-canvas border border-line space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-ink">{poll.question}</p>
                            {isHostOrCohost && !poll.closed && (
                              <button
                                type="button"
                                onClick={() => sendWs({ type: 'poll:close', pollId: poll.id })}
                                className="text-[12px] font-medium text-amber-700 hover:underline shrink-0 cursor-pointer"
                              >
                                Cerrar
                              </button>
                            )}
                          </div>
                          <div className="space-y-1.5">
                            {poll.options.map((opt) => {
                              const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={poll.closed}
                                  onClick={() => sendWs({ type: 'poll:vote', pollId: poll.id, optionId: opt.id })}
                                  className="w-full text-left p-2 rounded-lg border border-line bg-white hover:border-brand/50 text-xs text-ink relative overflow-hidden cursor-pointer"
                                >
                                  <div
                                    className="absolute inset-y-0 left-0 bg-brand/15 transition-[width] duration-500 ease-out"
                                    style={{ width: `${pct}%` }}
                                  />
                                  <div className="relative flex items-center justify-between">
                                    <span>{opt.label}</span>
                                    <span className="font-mono tabular-nums text-[12px] text-body">
                                      {opt.votes} ({pct}%)
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Q&A Section */}
                  <div className="space-y-3 pt-4 border-t border-line-soft">
                    <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4 text-brand" /> Preguntas y Respuestas (Q&A)
                    </h2>
                    <form onSubmit={handleAskQna} className="flex gap-2">
                      <input
                        type="text"
                        value={qnaInput}
                        onChange={(e) => setQnaInput(e.target.value)}
                        placeholder="Escribe tu pregunta..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-canvas border border-line text-xs text-ink"
                      />
                      <button type="submit" className="px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-semibold shrink-0 cursor-pointer">
                        Enviar
                      </button>
                    </form>

                    <div className="space-y-2">
                      {qna.map((item) => (
                        <div key={item.id} className="animate-rise p-3 rounded-lg bg-canvas border border-line space-y-1.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[12px] text-muted">{item.authorName}</span>
                              <p className="text-ink font-medium mt-0.5">{item.question}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => sendWs({ type: 'qna:upvote', qnaId: item.id })}
                              className="px-2 py-1 rounded-lg bg-brand-soft border border-brand-line hover:bg-brand-soft font-mono tabular-nums text-[12px] font-semibold text-brand shrink-0 cursor-pointer"
                            >
                              ▲ {item.upvotes}
                            </button>
                          </div>
                          {item.answerText && (
                            <p className="text-[12px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                              Respuesta: {item.answerText}
                            </p>
                          )}
                          {isHostOrCohost && !item.answered && (
                            <button
                              type="button"
                              onClick={() => {
                                const ans = window.prompt('Respuesta oficial:');
                                if (ans) sendWs({ type: 'qna:answer', qnaId: item.id, answerText: ans });
                              }}
                              className="text-[12px] font-semibold text-brand hover:underline cursor-pointer"
                            >
                              Responder pregunta
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* WHITEBOARD TAB */}
              {activeTab === 'whiteboard' && (
                <WhiteboardCanvas
                  strokes={strokes}
                  canClear={Boolean(isHostOrCohost || self?.role === 'panelist')}
                  onAddStroke={(stroke) => sendWs({ type: 'wb:stroke', stroke })}
                  onClear={() => sendWs({ type: 'wb:clear' })}
                />
              )}

              {/* BREAKOUT ROOMS TAB */}
              {activeTab === 'breakouts' && (
                <div className="space-y-4 text-xs">
                  <h2 className="text-sm font-semibold text-ink">Salas de grupos (Breakout rooms)</h2>
                  {isHostOrCohost && (
                    <div className="p-3 rounded-lg bg-canvas border border-line space-y-3">
                      <div className="flex items-center justify-between">
                        <label htmlFor="brk-count" className="text-body font-medium">Número de grupos</label>
                        <input
                          id="brk-count"
                          type="number"
                          min={2}
                          max={8}
                          value={breakoutCount}
                          onChange={(e) => setBreakoutCount(Number(e.target.value))}
                          className="w-16 px-2 py-1 rounded-lg bg-white border border-line text-ink text-center tabular-nums"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'breakout:create', count: breakoutCount, durationMin: 15 })}
                          className="flex-1 min-w-[160px] py-2 px-3 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
                        >
                          Asignar grupos automáticamente
                        </button>
                        {breakoutRooms.length > 0 && (
                          <button
                            type="button"
                            onClick={() => sendWs({ type: 'breakout:close' })}
                            className="px-3 py-2 rounded-lg bg-red-600 text-white font-semibold shrink-0 cursor-pointer"
                          >
                            Volver todos
                          </button>
                        )}
                      </div>
                      {breakoutRooms.length > 0 && (
                        <div className="flex gap-2 pt-2 border-t border-line-soft">
                          <input
                            type="text"
                            value={breakoutBroadcast}
                            onChange={(e) => setBreakoutBroadcast(e.target.value)}
                            placeholder="Aviso a todos los grupos..."
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-line text-ink"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              sendWs({ type: 'breakout:broadcast', text: breakoutBroadcast });
                              setBreakoutBroadcast('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-brand-soft border border-brand-line font-semibold text-brand shrink-0 cursor-pointer"
                          >
                            Anunciar
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {breakoutRooms.length === 0 ? (
                    <p className="text-muted">No hay salas de grupos activas en este momento.</p>
                  ) : (
                    <div className="space-y-2">
                      {breakoutRooms.map((b) => (
                        <div key={b.id} className="p-3 rounded-lg bg-canvas border border-line space-y-1">
                          <div className="flex items-center justify-between font-semibold text-ink">
                            <span>{b.name}</span>
                            <span className="tabular-nums text-brand">{b.participantIds.length} personas</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* PRO: SUBTITLES, AI QUIZ, MATERIALS & MEDIA SYNC */}
              {activeTab === 'pro' && (
                <div className="space-y-5 text-xs">
                  <div className="space-y-2">
                    <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
                      <Captions className="w-4 h-4 text-brand" /> Subtítulos y traducción en vivo
                    </h2>
                    <div className="flex items-center justify-between p-2.5 rounded-lg bg-canvas border border-line text-ink">
                      <span>Traducir subtítulos al inglés (IA)</span>
                      <input
                        type="checkbox"
                        checked={autoTranslateEn}
                        onChange={(e) => setAutoTranslateEn(e.target.checked)}
                      />
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!captionInput.trim()) return;
                        sendWs({ type: 'caption:emit', text: captionInput.trim(), sourceLang: captionLang });
                        setCaptionInput('');
                      }}
                      className="flex gap-2"
                    >
                      <select
                        aria-label="Idioma del subtítulo"
                        value={captionLang}
                        onChange={(e) => setCaptionLang(e.target.value as 'es' | 'en')}
                        className="px-2 py-1.5 rounded-lg bg-canvas border border-line text-ink"
                      >
                        <option value="es">ES</option>
                        <option value="en">EN</option>
                      </select>
                      <input
                        type="text"
                        value={captionInput}
                        onChange={(e) => setCaptionInput(e.target.value)}
                        placeholder="Emitir frase en subtítulo en vivo..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-canvas border border-line text-ink"
                      />
                      <button type="submit" className="px-3 py-1.5 rounded-lg bg-brand text-white font-semibold shrink-0 cursor-pointer">
                        Mostrar
                      </button>
                    </form>
                  </div>

                  {/* Education: AI Quick Evaluation */}
                  <div className="space-y-2 pt-3 border-t border-line-soft">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-ink">Evaluación rápida con IA (Educación)</h3>
                      <button
                        type="button"
                        disabled={quizLoading}
                        onClick={handleGenerateAiQuiz}
                        className="px-2.5 py-1 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
                      >
                        {quizLoading ? 'Generando...' : 'Generar preguntas'}
                      </button>
                    </div>
                    {quizQuestions.map((q, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-canvas border border-line space-y-1">
                        <p className="font-medium text-ink">{idx + 1}. {q.question}</p>
                        {q.options.map((o, oi) => (
                          <p key={oi} className={oi === q.correctIndex ? 'text-emerald-600 font-medium' : 'text-body'}>
                            {oi === q.correctIndex ? '✓ ' : '· '} {o}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>

                  {/* Course materials */}
                  <div className="space-y-2 pt-3 border-t border-line-soft">
                    <h3 className="font-semibold text-ink">Material de clase</h3>
                    {isHostOrCohost && (
                      <form onSubmit={handleAddMaterial} className="space-y-2">
                        <input
                          type="text"
                          value={materialTitle}
                          onChange={(e) => setMaterialTitle(e.target.value)}
                          placeholder="Nombre del archivo o diapositiva"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-line text-ink"
                        />
                        <div className="flex gap-2">
                          <input
                            type="url"
                            value={materialUrl}
                            onChange={(e) => setMaterialUrl(e.target.value)}
                            placeholder="https://..."
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-canvas border border-line text-ink"
                          />
                          <button type="submit" className="px-3 py-1.5 rounded-lg bg-brand-soft border border-brand-line font-semibold text-brand shrink-0 cursor-pointer">
                            Subir
                          </button>
                        </div>
                      </form>
                    )}
                    {materials.map((mat) => (
                      <a
                        key={mat.id}
                        href={mat.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block p-2.5 rounded-lg bg-canvas border border-line hover:border-brand/50 font-medium text-brand truncate"
                      >
                        {mat.file_type} · {mat.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Controls Dock */}
      {currentEmbedLayout !== 'chat' && (
        <footer className="animate-rise h-[70px] px-2 sm:px-4 border-t border-line bg-white/95 backdrop-blur-md flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 relative">
          {/* Reactions popover */}
          {showReactionsBar && (
            <div className="absolute bottom-20 inset-x-0 z-30 flex justify-center px-2 pointer-events-none">
              <div
                role="group"
                aria-label="Reacciones"
                className="animate-rise pointer-events-auto bg-white border border-line rounded-full px-2.5 py-1.5 flex items-center gap-0.5 shadow-xl"
              >
                {REACTIONS.map(({ emoji, label }) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={label}
                    title={label}
                    onClick={() => sendWs({ type: 'reaction:send', emoji })}
                    className="w-10 h-10 rounded-full text-2xl leading-none hover:bg-brand-soft hover:-translate-y-1 hover:scale-115 active:scale-90 transition-transform cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Left status & data saver */}
          <div className={embedMode ? 'hidden xl:flex items-center gap-2' : 'hidden md:flex items-center gap-2'}>
            <select
              aria-label="Estado de presencia"
              value={self?.statusFlag || 'active'}
              onChange={(e) => sendWs({ type: 'media:update', statusFlag: e.target.value })}
              className="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink cursor-pointer"
            >
              <option value="active">Disponible</option>
              <option value="away">Ausente</option>
              <option value="busy">Ocupado</option>
            </select>
            <button
              type="button"
              onClick={toggleDataSaver}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                dataSaver
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line bg-canvas text-body hover:text-ink'
              }`}
            >
              {dataSaver ? 'Solo audio activo' : 'Ahorro de datos'}
            </button>
          </div>

          {/* Center Primary Media Controls */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 mx-auto max-w-full">
            <button
              type="button"
              aria-label={self?.audioEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
              onClick={toggleAudio}
              className={`h-10 sm:h-11 px-2.5 sm:px-4 rounded-lg border flex items-center gap-2 text-xs font-semibold transition-[background-color,border-color,color,transform] active:scale-94 shrink-0 cursor-pointer ${
                self?.audioEnabled
                  ? 'bg-canvas border-line hover:bg-brand-soft hover:border-brand-line text-ink'
                  : 'bg-red-600 border-red-600 hover:bg-red-500 text-white'
              }`}
            >
              {self?.audioEnabled ? <Mic className="w-4 h-4 text-brand" /> : <MicOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{self?.audioEnabled ? 'Micrófono' : 'Silenciado'}</span>
            </button>

            <button
              type="button"
              aria-label={self?.videoEnabled && !dataSaver ? 'Apagar cámara' : 'Encender cámara'}
              onClick={toggleVideo}
              className={`h-10 sm:h-11 px-2.5 sm:px-4 rounded-lg border flex items-center gap-2 text-xs font-semibold transition-[background-color,border-color,color,transform] active:scale-94 shrink-0 cursor-pointer ${
                self?.videoEnabled && !dataSaver
                  ? 'bg-canvas border-line hover:bg-brand-soft hover:border-brand-line text-ink'
                  : 'bg-red-600 border-red-600 hover:bg-red-500 text-white'
              }`}
            >
              {self?.videoEnabled && !dataSaver ? <Video className="w-4 h-4 text-brand" /> : <VideoOff className="w-4 h-4" />}
              <span className="hidden sm:inline">Cámara</span>
            </button>

            <button
              type="button"
              aria-label="Cambiar cámara y micrófono"
              onClick={openDevicesPanel}
              className="h-10 sm:h-11 px-2.5 sm:px-3.5 rounded-lg bg-canvas border border-line hover:bg-brand-soft hover:border-brand-line text-ink flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer transition-[background-color,border-color,color,transform] active:scale-94"
            >
              <SlidersHorizontal className="w-4 h-4 text-body" />
              <span className="hidden lg:inline">Dispositivos</span>
            </button>

            <button
              type="button"
              aria-label="Compartir pantalla"
              onClick={toggleScreenShare}
              className={`h-10 sm:h-11 px-2.5 sm:px-3.5 rounded-lg border flex items-center gap-2 text-xs font-semibold transition-[background-color,border-color,color,transform] active:scale-94 shrink-0 cursor-pointer ${
                self?.screenSharing
                  ? 'bg-brand border-brand text-white'
                  : 'bg-canvas border-line hover:bg-brand-soft hover:border-brand-line text-ink'
              }`}
            >
              <MonitorUp className={`w-4 h-4 ${self?.screenSharing ? 'text-white' : 'text-body'}`} />
              <span className="hidden lg:inline">Pantalla</span>
            </button>

            <button
              type="button"
              aria-label="Levantar la mano"
              onClick={toggleHand}
              className={`h-10 sm:h-11 px-2.5 sm:px-3.5 rounded-lg border flex items-center gap-2 text-xs font-semibold transition-[background-color,border-color,color,transform] active:scale-94 shrink-0 cursor-pointer ${
                self?.handRaised
                  ? 'bg-amber-400 border-amber-500 text-slate-950'
                  : 'bg-canvas border-line hover:bg-brand-soft hover:border-brand-line text-body hover:text-ink'
              }`}
            >
              <Hand className={`w-4 h-4 origin-bottom ${self?.handRaised ? 'animate-wave' : ''}`} />
            </button>

            <button
              type="button"
              aria-label="Enviar reacción"
              aria-expanded={showReactionsBar}
              onClick={() => setShowReactionsBar((s) => !s)}
              className="flex h-10 sm:h-11 px-2.5 sm:px-3.5 rounded-lg bg-canvas border border-line hover:bg-brand-soft hover:border-brand-line text-body hover:text-ink items-center shrink-0 cursor-pointer transition-[background-color,border-color,color,transform] active:scale-94"
            >
              <Smile className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label={drawerOpen ? 'Ocultar panel lateral' : 'Abrir panel lateral'}
              onClick={() => setDrawerOpen((o) => !o)}
              className={`relative h-10 sm:h-11 px-2.5 sm:px-3.5 rounded-lg border flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer transition-[background-color,border-color,color,transform] active:scale-94 ${
                drawerOpen
                  ? 'bg-brand border-brand text-white shadow-sm'
                  : 'bg-canvas border-line hover:bg-brand-soft hover:border-brand-line text-ink'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden sm:inline">Panel</span>
              {unreadChat > 0 && (
                <span
                  key={unreadChat}
                  aria-label={`${unreadChat} mensajes sin leer`}
                  className="animate-toast absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center border-2 border-white"
                >
                  {unreadChat > 9 ? '9+' : unreadChat}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label="Salir de la sala"
              onClick={handleLeave}
              className="h-10 sm:h-11 px-3 sm:px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white flex items-center gap-1.5 sm:gap-2 text-xs font-semibold shadow-[0_6px_16px_-6px_rgba(220,38,38,0.55)] shrink-0 cursor-pointer transition-[background-color,border-color,color,transform] active:scale-94"
            >
              <PhoneOff className="w-4 h-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>

          <div className={`hidden ${embedMode ? 'xl:flex' : 'md:flex'} items-center gap-2 text-xs font-medium text-body`}>
            <Crown className="w-3.5 h-3.5 text-brand" />
            <span>
              {roleLabels[self?.role || 'participant'] || 'Participante'}
            </span>
          </div>
        </footer>
      )}

      {/* Keyboard shortcuts modal */}
      {showShortcuts && (
        <div
          role="dialog"
          aria-label="Atajos de teclado"
          className="animate-fade fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div className="animate-rise max-w-sm w-full bg-white border border-line rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-ink">Atajos de teclado</h2>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="text-xs font-medium text-body hover:text-ink cursor-pointer"
              >
                Cerrar
              </button>
            </div>
            <div className="space-y-2 text-xs text-body">
              <div className="flex justify-between items-center">
                <span>Silenciar / Activar micrófono</span>
                <kbd className="font-mono font-semibold px-2 py-0.5 rounded bg-brand-soft border border-brand-line text-brand">M</kbd>
              </div>
              <div className="flex justify-between items-center">
                <span>Encender / Apagar cámara</span>
                <kbd className="font-mono font-semibold px-2 py-0.5 rounded bg-brand-soft border border-brand-line text-brand">V</kbd>
              </div>
              <div className="flex justify-between items-center">
                <span>Levantar la mano</span>
                <kbd className="font-mono font-semibold px-2 py-0.5 rounded bg-brand-soft border border-brand-line text-brand">H</kbd>
              </div>
              <div className="flex justify-between items-center">
                <span>Abrir / Cerrar chat</span>
                <kbd className="font-mono font-semibold px-2 py-0.5 rounded bg-brand-soft border border-brand-line text-brand">C</kbd>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Devices Switcher Modal */}
      {showDevicesModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Configurar cámara y micrófono"
          className="animate-fade fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div className="animate-rise max-w-md w-full bg-white border border-line rounded-xl p-6 space-y-4 text-xs text-ink shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-ink">Cámara, micrófono y salida de audio</h2>
              <button
                type="button"
                onClick={() => setShowDevicesModal(false)}
                className="text-body hover:text-ink font-medium cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="in-call-mic" className="block text-body font-medium mb-1">
                  Micrófono
                </label>
                <select
                  id="in-call-mic"
                  value={selectedAudioInput}
                  onChange={(e) => setSelectedAudioInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-line text-ink"
                >
                  <option value="">Micrófono predeterminado</option>
                  {availableDevices
                    .filter((d) => d.kind === 'audioinput')
                    .map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Micrófono ${idx + 1}`}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="in-call-cam" className="block text-body font-medium mb-1">
                  Cámara
                </label>
                <select
                  id="in-call-cam"
                  value={selectedVideoInput}
                  onChange={(e) => setSelectedVideoInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-line text-ink"
                >
                  <option value="">Cámara predeterminada</option>
                  {availableDevices
                    .filter((d) => d.kind === 'videoinput')
                    .map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Cámara ${idx + 1}`}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="in-call-spk" className="block text-body font-medium mb-1">
                  Altavoz / Audífonos
                </label>
                <select
                  id="in-call-spk"
                  value={selectedAudioOutput}
                  onChange={(e) => setSelectedAudioOutput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-line text-ink"
                >
                  <option value="">Salida del sistema</option>
                  {availableDevices
                    .filter((d) => d.kind === 'audiooutput')
                    .map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Altavoz ${idx + 1}`}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="in-call-sounds" className="flex justify-between text-body font-medium mb-1">
                  <span>Volumen de los sonidos de la sala</span>
                  <span className="tabular-nums">{soundAlertsEnabled ? `${Math.round(soundVolume * 100)} %` : 'Desactivados'}</span>
                </label>
                <input
                  id="in-call-sounds"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundVolume}
                  disabled={!soundAlertsEnabled}
                  onChange={(e) => {
                    setSoundVolume(Number(e.target.value));
                    setSoundPrefs({ volume: Number(e.target.value) });
                  }}
                  onPointerUp={() => playSound('message')}
                  onKeyUp={() => playSound('message')}
                  className="w-full accent-brand cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDevicesModal(false)}
                className="px-3.5 py-2 rounded-lg border border-line text-body hover:bg-canvas font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => applyDeviceSelection(selectedAudioInput, selectedVideoInput, selectedAudioOutput)}
                className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
              >
                Aplicar cambios
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RemoteVideo({ stream, contain }: { stream: MediaStream; contain?: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay muted playsInline className={`w-full h-full ${contain ? 'object-contain' : 'object-cover'}`} />;
}

function RemoteAudio({ stream, audioOutputId }: { stream: MediaStream; audioOutputId?: string }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  useEffect(() => {
    const el = ref.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (el && audioOutputId && typeof el.setSinkId === 'function') {
      el.setSinkId(audioOutputId).catch(() => {});
    }
  }, [audioOutputId]);
  return <audio ref={ref} autoPlay />;
}

