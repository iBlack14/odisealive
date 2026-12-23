import React, { useEffect, useState } from 'react';
import { ArrowLeft, Calendar, CheckCircle2, Video } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Organization, Room } from '../shared/types';
import { OdiseaLogo } from './OdiseaLogo';
import { PasswordInput } from './PasswordInput';

interface PublicInviteViewProps {
  roomCode: string;
  externalError?: string | null;
  onBack: () => void;
  onProceedToJoin: (code: string, name: string, passcode: string) => void;
}

export function PublicInviteView({ roomCode, externalError, onBack, onProceedToJoin }: PublicInviteViewProps) {
  const [room, setRoom] = useState<Room | null>(null);
  const [org, setOrg] = useState<Organization | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [orgName, setOrgName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [registeredMsg, setRegisteredMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ room: Room; organization: Organization }>(`/api/public/rooms/${encodeURIComponent(roomCode)}`)
      .then((res) => {
        setRoom(res.room);
        setOrg(res.organization);
      })
      .catch((err) => setError(err.message));
  }, [roomCode]);

  async function handleRegisterWebinar(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>(`/api/public/rooms/${encodeURIComponent(roomCode)}/register-webinar`, {
        method: 'POST',
        body: JSON.stringify({ fullName, email, organizationName: orgName }),
      });
      setRegisteredMsg(res.message);
    } catch (err: any) {
      setError(err.message);
    }
  }

  if (error) {
    return (
      <div className="min-h-screen bg-night text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-night-line bg-night-2 rounded-xl p-6 text-center space-y-4">
          <p className="text-sm text-red-400">{error}</p>
          <button type="button" onClick={onBack} className="text-xs text-brand-sky hover:underline cursor-pointer">
            Volver al inicio
          </button>
        </div>
      </div>
    );
  }

  if (!room || !org) {
    return (
      <div className="min-h-screen bg-night text-slate-300 flex items-center justify-center text-sm">
        Cargando invitación...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink dark:bg-night dark:text-slate-100 flex flex-col">
      <header className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-night-line bg-night text-white flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 sm:gap-2.5 text-sm font-medium text-slate-200 hover:text-brand-sky cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          {org.hideOdiseaBrand ? (
            <span>{org.name}</span>
          ) : (
            <OdiseaLogo size="sm" surface="dark" />
          )}
        </button>
        <a
          href={`/api/public/rooms/${encodeURIComponent(room.code)}/ics`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium whitespace-nowrap"
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span><span className="hidden sm:inline">Agregar al </span>Calendario (.ics)</span>
        </a>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-12 space-y-6 sm:space-y-8">
        <div className="border border-line dark:border-night-line bg-white dark:bg-night-2 rounded-xl p-5 sm:p-8 space-y-5 shadow-sm">
          <p className="text-xs font-mono text-brand dark:text-brand-sky break-words">
            {org.name} · Código {room.code} · {room.mode === 'webinar' ? 'Webinar' : room.mode === 'education' ? 'Clase en vivo' : 'Reunión'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white">{room.title}</h1>
          {room.description && <p className="text-sm text-slate-600 dark:text-slate-300">{room.description}</p>}
          {room.scheduledAt && (
            <p className="text-xs text-slate-500 tabular-nums">
              Fecha programada: {new Date(room.scheduledAt).toLocaleString('es-PE', { dateStyle: 'full', timeStyle: 'short' })}
            </p>
          )}

          {room.mode === 'webinar' && !registeredMsg && (
            <form onSubmit={handleRegisterWebinar} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Registro previo de asistente al webinar
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nombre completo"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Correo electrónico"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="Empresa o universidad (opcional)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
              >
                Registrar asistencia previa
              </button>
            </form>
          )}

          {registeredMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-xs text-emerald-500 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{registeredMsg}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (fullName.trim().length < 2 || passcode.trim().length < 4) {
                setJoinError('Ingresa tu nombre (mín. 2 caracteres) y la clave de sala (mín. 4 caracteres).');
                return;
              }
              setJoinError(null);
              onProceedToJoin(room.code, fullName.trim(), passcode.trim());
            }}
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
          >
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">Entrar a la sala</h2>
            {(joinError || externalError) && (
              <div role="alert" className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/40 text-xs text-red-500">
                {joinError || externalError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Tu nombre visible"
                className="px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <PasswordInput
                required
                minLength={4}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Clave de sala obligatoria"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>Probar dispositivos y unirse</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
