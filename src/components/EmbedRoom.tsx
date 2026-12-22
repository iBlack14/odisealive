import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { EmbedLayout, Organization, Room } from '../shared/types';
import { EmbedLobby } from './EmbedLobby';
import { MeetingRoom } from './MeetingRoom';

/** Lee nombre y rol del token solo para mostrarlos; el servidor es quien valida la firma. */
function readTokenIdentity(token: string): { name?: string; role?: string } {
  try {
    const base64 = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    return { name: payload.name, role: payload.roomRole };
  } catch {
    return {};
  }
}

interface EmbedRoomProps {
  roomCode: string;
}

export function EmbedRoom({ roomCode }: EmbedRoomProps) {
  const params = new URLSearchParams(window.location.search);
  const layout = (params.get('layout') as EmbedLayout) || 'full';
  const parentOrigin = params.get('parentOrigin') || window.location.origin;
  const presetToken = params.get('token');
  const guestName = params.get('guest') || 'Invitado';

  const [media, setMedia] = useState<{
    stream: MediaStream | null;
    audioEnabled: boolean;
    videoEnabled: boolean;
  } | null>(null);
  const [hasLeft, setHasLeft] = useState(false);

  const [state, setState] = useState<{
    loading: boolean;
    error: string | null;
    room: Room | null;
    org: Organization | null;
    token: string | null;
  }>({
    loading: true,
    error: null,
    room: null,
    org: null,
    token: presetToken,
  });

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        if (presetToken) {
          const info = await apiFetch<{ room: Room; organization: Organization }>(
            `/api/public/rooms/${encodeURIComponent(roomCode)}`,
          );
          if (active) {
            setState({ loading: false, error: null, room: info.room, org: info.organization, token: presetToken });
          }
          return;
        }

        const res = await apiFetch<{ joinToken: string; room: Room; organization: Organization }>(
          `/api/rooms/${encodeURIComponent(roomCode)}/join-token`,
          {
            method: 'POST',
            body: JSON.stringify({
              name: guestName,
              embedOrigin: parentOrigin,
            }),
          },
        );
        if (active) {
          setState({ loading: false, error: null, room: res.room, org: res.organization, token: res.joinToken });
        }
      } catch (err: any) {
        if (active) {
          setState({ loading: false, error: err.message, room: null, org: null, token: null });
        }
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [roomCode, presetToken, guestName, parentOrigin]);

  if (state.loading) {
    return (
      <div className="h-screen bg-night text-slate-300 flex items-center justify-center text-xs">
        Conectando sala embebida...
      </div>
    );
  }

  if (state.error || !state.room || !state.org || !state.token) {
    return (
      <div className="h-screen bg-night text-slate-200 flex items-center justify-center p-6 text-center">
        <div role="alert" className="max-w-sm space-y-2">
          <p className="font-display font-bold text-lg text-white">No se pudo abrir la sala</p>
          <p className="text-sm text-slate-300">{state.error || 'La sala no está disponible.'}</p>
        </div>
      </div>
    );
  }

  if (hasLeft) {
    return (
      <div className="h-screen bg-night text-slate-200 flex items-center justify-center p-6 text-center">
        <div className="max-w-sm space-y-4">
          <p className="font-display font-bold text-lg text-white">Saliste de la sala</p>
          <button
            type="button"
            onClick={() => {
              setMedia(null);
              setHasLeft(false);
            }}
            className="px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer"
          >
            Volver a entrar
          </button>
        </div>
      </div>
    );
  }

  const identity = readTokenIdentity(state.token);
  const displayName = identity.name || guestName;

  // El modo "chat" no usa cámara ni micrófono, así que entra directamente.
  if (!media && layout !== 'chat') {
    return (
      <EmbedLobby
        title={state.room.title}
        displayName={displayName}
        canUseMedia={identity.role !== 'viewer'}
        onEnter={setMedia}
      />
    );
  }

  return (
    <MeetingRoom
      room={state.room}
      org={state.org}
      joinToken={state.token}
      embedMode
      embedLayout={layout}
      parentOrigin={parentOrigin}
      initialStream={media?.stream ?? null}
      preJoin={{
        displayName,
        audioEnabled: media?.audioEnabled ?? false,
        videoEnabled: media?.videoEnabled ?? false,
        noiseSuppression: true,
        echoCancellation: true,
        autoGainControl: true,
        virtualBg: 'none',
        customBgUrl: null,
        dataSaver: false,
        selectedAudioDeviceId: '',
        selectedVideoDeviceId: '',
      }}
      onLeave={() => setHasLeft(true)}
    />
  );
}
