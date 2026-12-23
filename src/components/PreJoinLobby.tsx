import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioWaveform,
  Ban,
  Check,
  ChevronDown,
  Copy,
  Database,
  Droplets,
  Layers,
  Link2,
  Mic,
  MicOff,
  Monitor,
  Shield,
  Upload,
  User,
  Video,
  VideoOff,
  Volume2,
  Wifi,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import { copyTextToClipboard } from '../lib/clipboard';
import { buildDirectInviteUrl, computeAdaptiveMediaProfile } from '../shared/rules';
import type { Organization, Room } from '../shared/types';
import { OdiseaLogo } from './OdiseaLogo';
import bgOffice from '../media/bg-office.webp';
import bgStudio from '../media/bg-studio.webp';

export interface PreJoinConfig {
  displayName: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  virtualBg: 'none' | 'blur' | 'lima' | 'studio' | 'custom';
  customBgUrl: string | null;
  dataSaver: boolean;
  selectedAudioDeviceId: string;
  selectedVideoDeviceId: string;
}

interface PreJoinLobbyProps {
  room: Room;
  org: Organization;
  initialName: string;
  hostPasscodeHint?: string | null;
  directInviteToken?: string | null;
  joinError?: string | null;
  onBack: () => void;
  onEnterRoom: (config: PreJoinConfig, localStream: MediaStream | null) => void;
}

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-brand' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function PreJoinLobby({
  room,
  org,
  initialName,
  hostPasscodeHint,
  directInviteToken,
  joinError,
  onBack,
  onEnterRoom,
}: PreJoinLobbyProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [displayName, setDisplayName] = useState(initialName || '');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [echoCancellation] = useState(true);
  const [autoGainControl, setAutoGainControl] = useState(true);
  const [virtualBg, setVirtualBg] = useState<'none' | 'blur' | 'lima' | 'studio' | 'custom'>('none');
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [dataSaver, setDataSaver] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudio, setSelectedAudio] = useState('');
  const [selectedVideo, setSelectedVideo] = useState('');
  const [cameraStatus, setCameraStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [micLevel, setMicLevel] = useState(42);
  const [bandwidthKbps, setBandwidthKbps] = useState(1850);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);
  const [resolvedDirectToken, setResolvedDirectToken] = useState<string | null>(directInviteToken || null);
  const [copyingDirectLink, setCopyingDirectLink] = useState(false);
  const [copiedDirectLink, setCopiedDirectLink] = useState(false);

  useEffect(() => {
    if (directInviteToken) setResolvedDirectToken(directInviteToken);
  }, [directInviteToken]);

  useEffect(() => {
    let active = true;
    let audioCtx: AudioContext | null = null;
    let rafId = 0;

    async function initDevices() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraStatus('unavailable');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            noiseSuppression,
            echoCancellation,
            autoGainControl,
            deviceId: selectedAudio ? { exact: selectedAudio } : undefined,
          },
          video:
            videoEnabled && !dataSaver
              ? {
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  deviceId: selectedVideo ? { exact: selectedVideo } : undefined,
                }
              : false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraStatus('ready');

        const list = await navigator.mediaDevices.enumerateDevices();
        if (active) setDevices(list);

        if (stream.getAudioTracks().length > 0) {
          try {
            audioCtx = new AudioContext();
            const src = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              analyser.getByteFrequencyData(data);
              const avg = data.reduce((s, v) => s + v, 0) / Math.max(1, data.length);
              setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
              rafId = requestAnimationFrame(tick);
            };
            tick();
          } catch {
            // AudioContext unavailable in restricted headless context
          }
        }
      } catch {
        if (active) setCameraStatus('unavailable');
      }
    }

    initDevices();

    const t0 = performance.now();
    fetch('/api/health')
      .then(() => {
        const rtt = performance.now() - t0;
        setBandwidthKbps(rtt < 80 ? 2200 : rtt < 250 ? 950 : 380);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (audioCtx) audioCtx.close().catch(() => {});
    };
  }, [selectedAudio, selectedVideo, videoEnabled, dataSaver, noiseSuppression, echoCancellation, autoGainControl]);

  function handleCustomBgFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomBgUrl(url);
    setVirtualBg('custom');
  }

  function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (displayName.trim().length < 2) return;
    onEnterRoom(
      {
        displayName: displayName.trim(),
        audioEnabled,
        videoEnabled: dataSaver ? false : videoEnabled,
        noiseSuppression,
        echoCancellation,
        autoGainControl,
        virtualBg,
        customBgUrl,
        dataSaver,
        selectedAudioDeviceId: selectedAudio,
        selectedVideoDeviceId: selectedVideo,
      },
      streamRef.current,
    );
  }

  const adaptiveProfile = computeAdaptiveMediaProfile(bandwidthKbps, 0.5, dataSaver);
  const bgImg =
    virtualBg === 'lima'
      ? bgOffice
      : virtualBg === 'studio'
        ? bgStudio
        : virtualBg === 'custom'
          ? customBgUrl
          : null;

  const activeBars = audioEnabled ? Math.max(0, Math.min(12, Math.round((micLevel / 100) * 12))) : 0;

  async function handleCopyDirectInvite() {
    let tokenToUse = resolvedDirectToken;
    if (!tokenToUse && getAuthToken()) {
      setCopyingDirectLink(true);
      try {
        const res = await apiFetch<{ inviteToken: string }>(
          `/api/rooms/${encodeURIComponent(room.code)}/direct-invite`,
          { method: 'POST' },
        );
        tokenToUse = res.inviteToken;
        setResolvedDirectToken(res.inviteToken);
      } catch {
        // Fallback below if user is not org host
      } finally {
        setCopyingDirectLink(false);
      }
    }
    const url = buildDirectInviteUrl(window.location.origin, room.code, tokenToUse);
    await copyTextToClipboard(url);
    setCopiedDirectLink(true);
    setTimeout(() => setCopiedDirectLink(false), 2400);
  }

  return (
    <div className="min-h-screen bg-canvas text-ink dark:bg-night dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="px-4 sm:px-6 lg:px-10 h-14 sm:h-16 border-b border-line-soft dark:border-night-line bg-white/95 dark:bg-night-1 backdrop-blur-sm flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <OdiseaLogo size="sm" />
        </div>

        <button
          type="button"
          onClick={() => {
            streamRef.current?.getTracks().forEach((t) => t.stop());
            onBack();
          }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand dark:text-brand-sky hover:text-brand-hover dark:hover:text-white transition-colors shrink-0 whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>{getAuthToken() ? 'Volver a salas' : 'Ir al inicio'}</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-5 sm:py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-7 items-start">
        {/* Left Column: Preview + Telemetry + Virtual Backgrounds */}
        <section className="animate-rise lg:col-span-7 space-y-4">
          <h1 className="font-display text-2xl font-bold text-ink dark:text-white tracking-tight">
            Vista previa
          </h1>

          {/* Video Container */}
          <div className="relative aspect-video rounded-xl overflow-hidden border border-line dark:border-night-line bg-night-1 shadow-[0_18px_42px_-20px_rgba(15,23,42,0.3)] flex items-center justify-center">
            {bgImg && (
              <img
                src={bgImg}
                alt="Fondo virtual seleccionado"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
            )}

            {cameraStatus === 'ready' && videoEnabled && !dataSaver ? (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className={`relative z-10 w-full h-full object-cover ${
                  virtualBg === 'blur' ? 'backdrop-blur-md' : ''
                } ${bgImg ? 'mix-blend-normal opacity-90' : ''}`}
              />
            ) : (
              <div className="relative z-10 text-center space-y-2 sm:space-y-3 px-6 pt-4 pb-16 sm:pb-12 max-w-sm">
                <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-slate-800/90 border border-slate-600/80 mx-auto flex items-center justify-center text-lg sm:text-2xl font-display font-bold text-brand-sky shadow-lg">
                  {(displayName || 'O').slice(0, 2).toUpperCase()}
                </div>
                <p className="text-xs sm:text-sm font-medium text-white">
                  {dataSaver
                    ? 'Modo ahorro de datos (Solo audio)'
                    : cameraStatus === 'unavailable'
                      ? 'Cámara no detectada — listo para entrar'
                      : 'Cámara desactivada'}
                </p>
              </div>
            )}

            {/* Bottom scrim */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent z-10" />

            {/* Bottom-left participant name & signal bars */}
            <div className="absolute bottom-3.5 left-3.5 sm:bottom-4 sm:left-4 z-20 flex items-center gap-2 text-white text-xs sm:text-sm font-semibold drop-shadow max-w-[calc(100%-8.5rem)] sm:max-w-[calc(50%-4.5rem)]">
              <span className="flex items-end gap-0.5 h-3.5 shrink-0" aria-hidden="true">
                <span className="w-1 h-1.5 rounded-sm bg-emerald-400" />
                <span className="w-1 h-2.5 rounded-sm bg-emerald-400" />
                <span className="w-1 h-3.5 rounded-sm bg-emerald-400" />
              </span>
              <span className="truncate">{displayName.trim() || 'Tu vista previa'}</span>
            </div>

            {/* Bottom-center quick mic & camera toggles (bottom-right on narrow mobile to avoid name overlap) */}
            <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 z-20 flex items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                aria-label={audioEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
                onClick={() => setAudioEnabled((v) => !v)}
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center border transition-colors shadow-lg cursor-pointer ${
                  audioEnabled
                    ? 'bg-slate-900/80 border-white/20 text-white hover:bg-slate-800 backdrop-blur-md'
                    : 'bg-red-600 border-red-400/50 text-white hover:bg-red-500'
                }`}
              >
                {audioEnabled ? <Mic className="w-4 h-4 sm:w-5 sm:h-5" /> : <MicOff className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>
              <button
                type="button"
                aria-label={videoEnabled && !dataSaver ? 'Apagar cámara' : 'Encender cámara'}
                onClick={() => setVideoEnabled((v) => !v)}
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center border transition-colors shadow-lg cursor-pointer ${
                  videoEnabled && !dataSaver
                    ? 'bg-slate-900/80 border-white/20 text-white hover:bg-slate-800 backdrop-blur-md'
                    : 'bg-red-600 border-red-400/50 text-white hover:bg-red-500'
                }`}
              >
                {videoEnabled && !dataSaver ? (
                  <Video className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <VideoOff className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </button>
            </div>
          </div>

          {/* Segmented Connection & Audio Telemetry Bar */}
          <div className="rounded-xl border border-line-soft dark:border-night-line bg-white dark:bg-night-2 px-5 py-3.5 shadow-[0_6px_20px_-14px_rgba(15,23,42,0.2)] grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-0 sm:divide-x divide-line-soft dark:divide-night-line">
            <div className="flex items-center gap-3 sm:pr-5">
              <div className="w-9 h-9 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Wifi className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted dark:text-slate-400">Calidad de conexión</p>
                <p className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 truncate tabular-nums">
                  {adaptiveProfile.label}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 sm:pl-5 pt-2 sm:pt-0 border-t sm:border-t-0 border-line-soft dark:border-night-line">
              <div className="flex items-center gap-2.5 min-w-0">
                <Mic className="w-4 h-4 text-muted dark:text-slate-400 shrink-0" />
                <div>
                  <p className="text-xs text-muted dark:text-slate-400 mb-1">Nivel de micrófono</p>
                  <div className="flex items-center gap-1" aria-label={`Nivel de micrófono ${audioEnabled ? micLevel : 0}%`}>
                    {Array.from({ length: 12 }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`h-2 w-2.5 rounded-full transition-colors ${
                          idx < activeBars
                            ? 'bg-emerald-500'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold font-mono tabular-nums text-body dark:text-slate-300 shrink-0">
                {audioEnabled ? `${micLevel}%` : 'Silenciado'}
              </span>
            </div>
          </div>

          {/* Virtual Backgrounds Thumbnail Strip */}
          <div className="pt-1">
            <p className="text-sm font-bold text-ink dark:text-white mb-2.5">Fondo virtual</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
              {/* Ninguno */}
              <button
                type="button"
                onClick={() => setVirtualBg('none')}
                className={`relative h-20 rounded-lg overflow-hidden bg-[#1e2636] text-white flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  virtualBg === 'none'
                    ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas dark:ring-offset-night'
                    : 'border border-line dark:border-night-line opacity-90 hover:opacity-100'
                }`}
              >
                {virtualBg === 'none' && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-brand text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
                <Ban className="w-5 h-5 text-slate-200" />
                <span className="text-[12px] font-semibold">Ninguno</span>
              </button>

              {/* Desenfoque */}
              <button
                type="button"
                onClick={() => setVirtualBg('blur')}
                className={`relative h-20 rounded-lg overflow-hidden text-white flex items-end p-2 transition-all cursor-pointer ${
                  virtualBg === 'blur'
                    ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas dark:ring-offset-night'
                    : 'border border-line dark:border-night-line'
                }`}
              >
                <img
                  src={bgOffice} loading="lazy" decoding="async"
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover blur-[4px] scale-110"
                />
                <span className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
                {virtualBg === 'blur' && (
                  <span className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-brand text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
                <span className="relative z-10 inline-flex items-center gap-1 text-[12px] font-semibold">
                  <Droplets className="w-3 h-3" />
                  <span>Desenfoque</span>
                </span>
              </button>

              {/* Oficina */}
              <button
                type="button"
                onClick={() => setVirtualBg('lima')}
                className={`relative h-20 rounded-lg overflow-hidden text-white flex items-end p-2 transition-all cursor-pointer ${
                  virtualBg === 'lima'
                    ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas dark:ring-offset-night'
                    : 'border border-line dark:border-night-line'
                }`}
              >
                <img
                  src={bgOffice} loading="lazy" decoding="async"
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <span className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
                {virtualBg === 'lima' && (
                  <span className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-brand text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
                <span className="relative z-10 inline-flex items-center gap-1 text-[12px] font-semibold">
                  <Monitor className="w-3 h-3" />
                  <span>Oficina</span>
                </span>
              </button>

              {/* Estudio */}
              <button
                type="button"
                onClick={() => setVirtualBg('studio')}
                className={`relative h-20 rounded-lg overflow-hidden text-white flex items-end p-2 transition-all cursor-pointer ${
                  virtualBg === 'studio'
                    ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas dark:ring-offset-night'
                    : 'border border-line dark:border-night-line'
                }`}
              >
                <img
                  src={bgStudio} loading="lazy" decoding="async"
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <span className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />
                {virtualBg === 'studio' && (
                  <span className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-brand text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
                <span className="relative z-10 inline-flex items-center gap-1 text-[12px] font-semibold">
                  <Layers className="w-3 h-3" />
                  <span>Estudio</span>
                </span>
              </button>

              {/* Subir imagen */}
              <label
                className={`relative h-20 rounded-lg overflow-hidden flex flex-col items-center justify-center gap-1 text-center px-2 cursor-pointer transition-all ${
                  virtualBg === 'custom' && customBgUrl
                    ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas dark:ring-offset-night text-white'
                    : 'border-2 border-dashed border-line dark:border-night-line-strong bg-white/80 dark:bg-night-2 text-brand dark:text-brand-sky hover:border-brand'
                }`}
              >
                {virtualBg === 'custom' && customBgUrl && (
                  <>
                    <img src={customBgUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
                    <span className="absolute inset-0 bg-slate-950/55" />
                    <span className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-brand text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  </>
                )}
                <Upload className="w-4 h-4 relative z-10" />
                <span className="text-[12px] font-semibold relative z-10">Subir imagen</span>
                <input type="file" accept="image/*" onChange={handleCustomBgFile} className="hidden" />
              </label>
            </div>
          </div>
        </section>

        {/* Right Column: Room Join Configuration Card */}
        <section className="lg:col-span-5">
          <form
            onSubmit={handleJoin}
            className="p-5 sm:p-7 rounded-xl border border-line-soft dark:border-night-line bg-white dark:bg-night-2 space-y-5 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.16)]"
          >
            <div className="space-y-2">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-ink dark:text-white tracking-tight">
                {room.title}
              </h2>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted dark:text-slate-400">Código de sala</p>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-brand-soft dark:bg-night-3 border border-brand-line dark:border-night-line-strong">
                    <span className="font-mono text-sm font-bold text-brand dark:text-brand-sky tracking-wide">
                      {room.code}
                    </span>
                    <button
                      type="button"
                      aria-label="Copiar código de sala"
                      onClick={() => {
                        void copyTextToClipboard(room.code);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1800);
                      }}
                      className="text-brand dark:text-brand-sky hover:opacity-80 cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>

                  {hostPasscodeHint && (
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextToClipboard(`Sala: ${room.code} | Clave: ${hostPasscodeHint}`);
                        setCopiedPass(true);
                        setTimeout(() => setCopiedPass(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-xs font-medium text-body dark:text-slate-200 hover:border-brand cursor-pointer"
                    >
                      <span>Clave:</span>
                      <span className="font-mono font-bold text-ink dark:text-white">{hostPasscodeHint}</span>
                      {copiedPass ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-brand" />}
                    </button>
                  )}
                </div>

                {(resolvedDirectToken || getAuthToken()) && (
                  <button
                    type="button"
                    data-testid="copy-direct-invite-btn"
                    disabled={copyingDirectLink}
                    onClick={handleCopyDirectInvite}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-brand-line dark:border-night-line-strong bg-canvas dark:bg-night-3 text-xs font-semibold text-brand dark:text-brand-sky hover:bg-brand-soft dark:hover:bg-night-3 transition-colors cursor-pointer"
                  >
                    {copiedDirectLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {copiedDirectLink
                        ? '¡Enlace directo copiado!'
                        : copyingDirectLink
                          ? 'Generando enlace directo...'
                          : 'Copiar enlace directo (sin clave)'}
                    </span>
                  </button>
                )}
              </div>

              {room.e2eeEnabled && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 pt-1">
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span>Cifrado extremo a extremo activado</span>
                </p>
              )}

              {joinError && (
                <div role="alert" className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-500">
                  {joinError}
                </div>
              )}
            </div>

            {/* Nombre para mostrar */}
            <div>
              <label htmlFor="prejoin-name" className="block text-xs font-semibold text-body dark:text-slate-300 mb-1.5">
                Nombre para mostrar
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="prejoin-name"
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Tu nombre visible"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-1 text-sm text-ink dark:text-white focus:outline-none focus:ring-2 focus:ring-brand/35"
                />
              </div>
            </div>

            {/* Micrófono */}
            <div>
              <label htmlFor="audio-select" className="block text-xs font-semibold text-body dark:text-slate-300 mb-1.5">
                Micrófono
              </label>
              <div className="relative">
                <Mic className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="audio-select"
                  value={selectedAudio}
                  onChange={(e) => setSelectedAudio(e.target.value)}
                  className="w-full appearance-none pl-10 pr-9 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-1 text-xs sm:text-sm text-ink dark:text-white focus:outline-none focus:ring-2 focus:ring-brand/35 cursor-pointer"
                >
                  <option value="">Micrófono predeterminado del sistema</option>
                  {devices
                    .filter((d) => d.kind === 'audioinput')
                    .map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Micrófono ${i + 1}`}
                      </option>
                    ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Cámara */}
            <div>
              <label htmlFor="video-select" className="block text-xs font-semibold text-body dark:text-slate-300 mb-1.5">
                Cámara
              </label>
              <div className="relative">
                <Video className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="video-select"
                  value={selectedVideo}
                  onChange={(e) => setSelectedVideo(e.target.value)}
                  className="w-full appearance-none pl-10 pr-9 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-1 text-xs sm:text-sm text-ink dark:text-white focus:outline-none focus:ring-2 focus:ring-brand/35 cursor-pointer"
                >
                  <option value="">Cámara predeterminada</option>
                  {devices
                    .filter((d) => d.kind === 'videoinput')
                    .map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Cámara ${i + 1}`}
                      </option>
                    ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Audio DSP & Data Saver Switches */}
            <div className="space-y-4 pt-4 border-t border-line-soft dark:border-night-line">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <AudioWaveform className="w-4 h-4 text-muted dark:text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-ink dark:text-white">
                      Cancelación de ruido y eco
                    </p>
                    <p className="text-[12px] text-muted dark:text-slate-400">
                      Reduce ruidos de fondo y el eco.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={noiseSuppression}
                  onChange={setNoiseSuppression}
                  ariaLabel="Cancelación de ruido y eco"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Volume2 className="w-4 h-4 text-muted dark:text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-ink dark:text-white">
                      Control automático de volumen
                    </p>
                    <p className="text-[12px] text-muted dark:text-slate-400">
                      Ajusta tu volumen de forma inteligente.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={autoGainControl}
                  onChange={setAutoGainControl}
                  ariaLabel="Control automático de volumen"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Database className="w-4 h-4 text-muted dark:text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-ink dark:text-white">
                      Modo ahorro de datos (solo audio)
                    </p>
                    <p className="text-[12px] text-muted dark:text-slate-400">
                      Entra solo con audio para usar menos datos.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={dataSaver}
                  onChange={setDataSaver}
                  ariaLabel="Modo ahorro de datos (solo audio)"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 px-6 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Entrar a la sala</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
