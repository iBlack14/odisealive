import React, { useMemo, useState } from 'react';
import { Calendar, Lock, Plus, Power, Search, Shield, Trash2, Video, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Organization, Room, RoomMode } from '../shared/types';

export interface RoomWithLive extends Room {
  activeParticipants?: number;
}

function generateRoomPasscode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

interface RoomsDashboardProps {
  rooms: RoomWithLive[];
  org: Organization;
  onRefresh: () => void;
  onJoinRoom: (code: string, hostPasscodeHint?: string, directInviteToken?: string) => void;
}

export function RoomsDashboard({ rooms, org, onRefresh, onJoinRoom }: RoomsDashboardProps) {
  const [filterMode, setFilterMode] = useState<'all' | RoomMode>('all');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [sessionPasscodes, setSessionPasscodes] = useState<Record<string, string>>({});
  const [sessionInviteTokens, setSessionInviteTokens] = useState<Record<string, string>>({});

  // Create form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<RoomMode>('meeting');
  const [scheduledAt, setScheduledAt] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('none');
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [e2eeEnabled, setE2eeEnabled] = useState(false);
  const [isPermanent, setIsPermanent] = useState(false);
  const [courseCode, setCourseCode] = useState('');
  const [rtmpStreamUrl, setRtmpStreamUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [instantCreating, setInstantCreating] = useState(false);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [endingCode, setEndingCode] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return rooms.filter((r) => {
      if (filterMode !== 'all' && r.mode !== filterMode) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          r.title.toLowerCase().includes(q) ||
          r.code.toLowerCase().includes(q) ||
          (r.courseCode || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rooms, filterMode, search]);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || passcode.trim().length < 4) {
      setError('Ingresa el título y una clave de sala obligatoria (mínimo 4 caracteres).');
      return;
    }
    setCreating(true);
    setError(null);
    const chosenPasscode = passcode.trim();
    try {
      const res = await apiFetch<{ room: Room; directInviteToken?: string }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          mode,
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
          recurrenceRule,
          waitingRoomEnabled,
          passcode: chosenPasscode,
          e2eeEnabled,
          isPermanent,
          courseCode: courseCode.trim() || null,
          rtmpStreamUrl: rtmpStreamUrl.trim() || null,
        }),
      });
      setSessionPasscodes((prev) => ({ ...prev, [res.room.code]: chosenPasscode }));
      if (res.directInviteToken) {
        setSessionInviteTokens((prev) => ({ ...prev, [res.room.code]: res.directInviteToken! }));
      }
      setTitle('');
      setDescription('');
      setPasscode('');
      setCourseCode('');
      setRtmpStreamUrl('');
      setShowCreate(false);
      onRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleInstantRoom() {
    setInstantCreating(true);
    setError(null);
    const generatedPasscode = generateRoomPasscode();
    try {
      const stamp = new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
      const res = await apiFetch<{ room: Room; directInviteToken?: string }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          title: `Sala instantánea (${stamp})`,
          description: 'Reunión instantánea iniciada desde la consola del sistema.',
          mode: 'meeting',
          scheduledAt: null,
          recurrenceRule: 'none',
          waitingRoomEnabled: false,
          passcode: generatedPasscode,
          e2eeEnabled: false,
          isPermanent: false,
        }),
      });
      setSessionPasscodes((prev) => ({ ...prev, [res.room.code]: generatedPasscode }));
      if (res.directInviteToken) {
        setSessionInviteTokens((prev) => ({ ...prev, [res.room.code]: res.directInviteToken! }));
      }
      onRefresh();
      onJoinRoom(res.room.code, generatedPasscode, res.directInviteToken);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setInstantCreating(false);
    }
  }

  async function handleEndRoom(code: string) {
    setEndingCode(code);
    setError(null);
    setActionNotice(null);
    try {
      await apiFetch(`/api/rooms/${encodeURIComponent(code)}/end`, { method: 'POST' });
      setActionNotice(`La sala ${code} fue finalizada.`);
      setTimeout(() => setActionNotice(null), 3500);
      onRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setEndingCode(null);
    }
  }

  async function handleDeleteRoom(code: string) {
    setDeletingCode(code);
    setError(null);
    setActionNotice(null);
    try {
      await apiFetch(`/api/rooms/${encodeURIComponent(code)}`, { method: 'DELETE' });
      setConfirmDeleteCode(null);
      setActionNotice(`La sala ${code} fue eliminada.`);
      setTimeout(() => setActionNotice(null), 3500);
      onRefresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setDeletingCode(null);
    }
  }

  const modeLabel = (m: RoomMode) => (m === 'education' ? 'Clase' : m === 'webinar' ? 'Webinar' : 'Reunión');

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink dark:text-white">
            Salas y reuniones
          </h1>
          <p className="text-sm text-body dark:text-slate-300 mt-1">
            Salas instantáneas, aulas virtuales LTI, webinars masivos y enlaces permanentes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={instantCreating}
            onClick={handleInstantRoom}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-brand hover:bg-brand-hover shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Zap className="w-4 h-4" />
            <span>{instantCreating ? 'Iniciando...' : 'Sala instantánea'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!passcode.trim()) setPasscode(generateRoomPasscode());
              setShowCreate(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 text-sm font-semibold text-ink dark:text-slate-100 hover:bg-brand-soft dark:hover:bg-night-3 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-brand dark:text-brand-sky" />
            <span>Programar sala</span>
          </button>
        </div>
      </div>

      {/* Filter bar & live search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line rounded-lg max-w-full overflow-x-auto w-fit">
          {(['all', 'meeting', 'education', 'webinar'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterMode(tab)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                filterMode === tab
                  ? 'bg-white dark:bg-night-3 text-ink dark:text-white shadow-sm'
                  : 'text-body dark:text-slate-300 hover:text-ink dark:hover:text-white'
              }`}
            >
              {tab === 'all' ? 'Todas' : modeLabel(tab)}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Buscar sala por título o código"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar sala, código o curso..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
          />
        </div>
      </div>

      {!showCreate && error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/40 text-red-600 dark:text-red-300 text-xs flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="underline cursor-pointer shrink-0">
            Cerrar
          </button>
        </div>
      )}

      {actionNotice && (
        <div role="status" className="p-3.5 rounded-lg bg-brand-soft dark:bg-night-3 border border-brand-line dark:border-night-line-strong text-brand dark:text-brand-sky text-xs font-medium">
          {actionNotice}
        </div>
      )}

      {/* Create Room Modal / Panel */}
      {showCreate && (
        <form
          onSubmit={handleCreateRoom}
          className="border border-line dark:border-night-line bg-white dark:bg-night-2 rounded-xl p-4 sm:p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">Configurar nueva sala</h2>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-600 dark:text-red-300 text-xs">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="room-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Título de la reunión o clase
              </label>
              <input
                id="room-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Clase de Arquitectura Web"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label htmlFor="room-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Modalidad
              </label>
              <select
                id="room-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as RoomMode)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="meeting">Reunión colaborativa</option>
                <option value="education">Modo clase (docente / asistencia)</option>
                <option value="webinar">Webinar (panelistas + audiencia)</option>
              </select>
            </div>
            <div>
              <label htmlFor="room-schedule" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Fecha y hora programada (vacío = instantánea)
              </label>
              <input
                id="room-schedule"
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label htmlFor="room-recurrence" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Recurrencia
              </label>
              <select
                id="room-recurrence"
                value={recurrenceRule}
                onChange={(e) => setRecurrenceRule(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="none">Única sesión</option>
                <option value="daily">Diaria</option>
                <option value="weekly">Semanal</option>
                <option value="monthly">Mensual</option>
              </select>
            </div>
            <div>
              <label htmlFor="room-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Clave de sala (obligatoria)
              </label>
              <div className="flex gap-2">
                <input
                  id="room-pass"
                  type="text"
                  required
                  minLength={4}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setPasscode(generateRoomPasscode())}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-brand dark:text-brand-sky hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  Generar
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="room-course" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Código de curso o grupo (LTI / Educación)
              </label>
              <input
                id="room-course"
                type="text"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="Ej. SIS-401"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="room-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Descripción o agenda
            </label>
            <input
              id="room-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Resumen breve que verán los invitados"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          {mode === 'webinar' && (
            <div>
              <label htmlFor="room-rtmp" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                URL de retransmisión RTMP (YouTube / Facebook Live opcional)
              </label>
              <input
                id="room-rtmp"
                type="text"
                value={rtmpStreamUrl}
                onChange={(e) => setRtmpStreamUrl(e.target.value)}
                placeholder="rtmp://a.rtmp.youtube.com/live2/..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-4 sm:gap-6 pt-1 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={waitingRoomEnabled}
                onChange={(e) => setWaitingRoomEnabled(e.target.checked)}
                className="rounded border-slate-400"
              />
              <span>Activar sala de espera</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={e2eeEnabled}
                onChange={(e) => setE2eeEnabled(e.target.checked)}
                className="rounded border-slate-400"
              />
              <span>Cifrado de extremo a extremo (E2EE)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isPermanent}
                onChange={(e) => setIsPermanent(e.target.checked)}
                className="rounded border-slate-400"
              />
              <span>Sala permanente</span>
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer"
            >
              {creating ? 'Creando...' : 'Guardar y abrir sala'}
            </button>
          </div>
        </form>
      )}

      {/* Rooms List */}
      {filtered.length === 0 ? (
        <div className="border border-line dark:border-night-line rounded-xl p-10 text-center bg-white dark:bg-night-2 space-y-2">
          <p className="text-sm font-semibold text-ink dark:text-white">
            {rooms.length === 0 ? 'Aún no has creado salas en tu organización.' : 'No hay salas que coincidan con tu filtro.'}
          </p>
          <p className="text-xs text-body dark:text-slate-400">
            Inicia una sala instantánea o programa una nueva reunión, clase o webinar.
          </p>
        </div>
      ) : (
        <div className="border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 divide-y divide-line-soft dark:divide-night-line">
          {filtered.map((room) => {
            const isEnded = room.status === 'ended';
            const isConfirmingDelete = confirmDeleteCode === room.code;
            const isEnding = endingCode === room.code;
            const isDeleting = deletingCode === room.code;

            return (
              <div
                key={room.id}
                data-testid={`room-card-${room.code}`}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-canvas dark:hover:bg-night-3/60 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted dark:text-slate-400">
                    <span className="font-mono font-semibold text-brand dark:text-brand-sky">{room.code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{modeLabel(room.mode)}</span>
                    {isEnded && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                        Finalizada
                      </span>
                    )}
                    {!isEnded && room.activeParticipants && room.activeParticipants > 0 ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
                        En vivo · {room.activeParticipants}
                      </span>
                    ) : null}
                    {room.courseCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{room.courseCode}</span>
                      </>
                    )}
                    {room.waitingRoomEnabled && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Sala de espera</span>
                      </>
                    )}
                    {room.e2eeEnabled && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Shield className="w-3 h-3" /> E2EE
                        </span>
                      </>
                    )}
                    {room.hasPasscode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" /> Privada
                        </span>
                      </>
                    )}
                    {sessionPasscodes[room.code] && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-brand dark:text-brand-sky">
                          Clave: {sessionPasscodes[room.code]}
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-ink dark:text-white truncate">{room.title}</h3>
                  {room.description && (
                    <p className="text-xs text-body dark:text-slate-300 line-clamp-1">{room.description}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted dark:text-slate-400 tabular-nums pt-0.5">
                    <span>
                      {isEnded
                        ? 'Reunión finalizada'
                        : room.activeParticipants && room.activeParticipants > 0
                          ? `${room.activeParticipants} conectados ahora`
                          : room.scheduledAt
                            ? `Programada: ${new Date(room.scheduledAt).toLocaleString('es-PE', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}`
                            : 'Lista para iniciar'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Máx. {room.maxParticipants} participantes</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center lg:justify-end gap-2 shrink-0">
                  {!isEnded && (
                    <>
                      <a
                        href={`/api/public/rooms/${encodeURIComponent(room.code)}/ics`}
                        title="Descargar evento para Google Calendar, Outlook o Apple Calendar (.ics)"
                        aria-label={`Descargar evento de calendario (.ics) de ${room.title}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line dark:border-night-line-strong text-xs font-medium text-ink dark:text-slate-200 hover:bg-brand-soft dark:hover:bg-night-3 whitespace-nowrap"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>.ICS</span>
                      </a>
                      <button
                        type="button"
                        disabled={isEnding || isDeleting}
                        onClick={() => void handleEndRoom(room.code)}
                        aria-label={`Finalizar sala ${room.code}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line dark:border-night-line-strong text-xs font-medium text-ink dark:text-slate-200 hover:bg-brand-soft dark:hover:bg-night-3 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{isEnding ? 'Finalizando...' : 'Finalizar'}</span>
                      </button>
                    </>
                  )}

                  {isConfirmingDelete ? (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40">
                      <span className="text-[12px] font-semibold text-red-700 dark:text-red-300 pl-1">¿Eliminar?</span>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDeleteRoom(room.code)}
                        aria-label={`Confirmar eliminación de ${room.code}`}
                        className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isDeleting ? 'Eliminando...' : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteCode(null)}
                        aria-label={`Cancelar eliminación de ${room.code}`}
                        className="px-2 py-1 rounded-lg text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isEnding || isDeleting}
                      onClick={() => setConfirmDeleteCode(room.code)}
                      aria-label={`Eliminar sala ${room.code}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onJoinRoom(room.code, sessionPasscodes[room.code], sessionInviteTokens[room.code])}
                    aria-label={isEnded ? `Reabrir y unirse a ${room.code}` : `Unirse a ${room.code}`}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      isEnded
                        ? 'border border-brand-line dark:border-night-line-strong bg-brand-soft dark:bg-night-3 text-brand dark:text-brand-sky hover:bg-brand-soft'
                        : 'bg-brand hover:bg-brand-hover text-white'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>{isEnded ? 'Reabrir' : 'Unirse'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
