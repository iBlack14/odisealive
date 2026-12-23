import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Mic, MicOff, Video, VideoOff } from 'lucide-react';

interface EmbedLobbyProps {
  title: string;
  displayName: string;
  /** Los espectadores entran sin cámara ni micrófono. */
  canUseMedia: boolean;
  onEnter: (media: { stream: MediaStream | null; audioEnabled: boolean; videoEnabled: boolean }) => void;
}

/** Pide cámara y micrófono; si falta alguno, se queda con el que exista. */
async function openMedia(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  const audio = { noiseSuppression: true, echoCancellation: true, autoGainControl: true };
  const video = { width: { ideal: 1280 }, height: { ideal: 720 } };
  for (const constraints of [{ audio, video }, { audio }, { video }]) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      // Prueba con la siguiente combinación
    }
  }
  return null;
}

export function EmbedLobby({ title, displayName, canUseMedia, onEnter }: EmbedLobbyProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handedOverRef = useRef(false);
  const [status, setStatus] = useState<'asking' | 'done'>(canUseMedia ? 'asking' : 'done');
  const [hasAudio, setHasAudio] = useState(false);
  const [hasVideo, setHasVideo] = useState(false);
  const [audioOn, setAudioOn] = useState(true);
  const [videoOn, setVideoOn] = useState(true);

  useEffect(() => {
    if (!canUseMedia) return;
    let active = true;
    void openMedia().then((stream) => {
      if (!active) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setHasAudio(Boolean(stream?.getAudioTracks().length));
      setHasVideo(Boolean(stream?.getVideoTracks().length));
      setStatus('done');
    });
    return () => {
      active = false;
      if (!handedOverRef.current) streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [canUseMedia]);

  const audioEnabled = hasAudio && audioOn;
  const videoEnabled = hasVideo && videoOn;

  useEffect(() => {
    if (videoEnabled && videoRef.current) videoRef.current.srcObject = streamRef.current;
  }, [videoEnabled]);

  function enter() {
    handedOverRef.current = true;
    // Las pistas se conservan aunque estén apagadas, para poder encenderlas dentro de la sala.
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = audioEnabled));
    streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = videoEnabled));
    onEnter({ stream: streamRef.current, audioEnabled, videoEnabled });
  }

  const hint = !canUseMedia
    ? 'Entras como espectador.'
    : status === 'asking'
      ? 'Permite el uso de cámara y micrófono en tu navegador.'
      : !hasAudio && !hasVideo
        ? 'Sin acceso a cámara ni micrófono. Podrás ver, escuchar y usar el chat.'
        : !hasVideo
          ? 'No se detectó cámara. Entrarás solo con audio.'
          : !hasAudio
            ? 'No se detectó micrófono. Los demás no podrán oírte.'
            : 'Comprueba tu imagen antes de entrar.';

  const toggleClass = (on: boolean) =>
    `w-11 h-11 rounded-full flex items-center justify-center border transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
      on ? 'bg-night-3 border-night-line-strong text-white hover:bg-night-line' : 'bg-red-600 border-red-500 text-white hover:bg-red-500'
    }`;

  return (
    <div className="min-h-screen bg-night text-white flex items-center justify-center p-4">
      <div className="animate-rise w-full max-w-md space-y-4 text-center">
        <div className="relative aspect-video rounded-xl overflow-hidden bg-night-2 border border-night-line flex items-center justify-center">
          {videoEnabled ? (
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover -scale-x-100" />
          ) : (
            <span className="w-16 h-16 rounded-full bg-night-3 text-brand-sky font-display text-xl font-bold flex items-center justify-center">
              {displayName.slice(0, 2).toUpperCase()}
            </span>
          )}
          {canUseMedia && (
            <div className="absolute bottom-3 inset-x-0 flex justify-center gap-3">
              <button
                type="button"
                disabled={!hasAudio}
                aria-pressed={audioEnabled}
                aria-label={audioEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
                onClick={() => setAudioOn((v) => !v)}
                className={toggleClass(audioEnabled)}
              >
                {audioEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </button>
              <button
                type="button"
                disabled={!hasVideo}
                aria-pressed={videoEnabled}
                aria-label={videoEnabled ? 'Apagar cámara' : 'Encender cámara'}
                onClick={() => setVideoOn((v) => !v)}
                className={toggleClass(videoEnabled)}
              >
                {videoEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              </button>
            </div>
          )}
        </div>
        <div>
          <h1 className="font-display text-xl font-bold [text-wrap:balance]">{title}</h1>
          <p className="text-sm text-slate-300 mt-1">
            Entrarás como <strong className="text-white">{displayName}</strong>
          </p>
          <p role="status" className="text-xs text-slate-400 mt-1">{hint}</p>
        </div>
        <button
          type="button"
          onClick={enter}
          className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          Entrar a la sala
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
