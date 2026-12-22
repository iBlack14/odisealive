import React, { useState } from 'react';
import { Activity, AlertTriangle, ShieldAlert, UserPlus, Video } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuditLogEntry, OrgRole, User } from '../shared/types';

interface AdminOverviewData {
  activeRooms: Array<{
    roomId: string;
    code: string;
    title: string;
    participantCount: number;
    waitingCount: number;
    isLocked: boolean;
    isRecording: boolean;
  }>;
  auditLogs: AuditLogEntry[];
  metrics: {
    totalSessions: number;
    uniqueParticipants: number;
    recordingsCount: number;
    avgConnectionQuality: string;
    issueRatePct: string;
    peakHours: string;
    devices: Array<{ label: string; pct: number }>;
    countries: Array<{ label: string; pct: number }>;
  };
  usage: {
    usedMinutes: number;
    usedStorageGb: number;
    minutesPct: number;
    storagePct: number;
    nearLimit: boolean;
    exceeded: boolean;
    quota: {
      label: string;
      monthlyParticipantMinutes: number;
      storageGb: number;
    };
  };
}

interface AdminAnalyticsViewProps {
  overview: AdminOverviewData | null;
  orgUsers: User[];
  onRefresh: () => void;
  onJoinAsModerator: (code: string) => void;
}

export function AdminAnalyticsView({
  overview,
  orgUsers,
  onRefresh,
  onJoinAsModerator,
}: AdminAnalyticsViewProps) {
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<OrgRole>('host');
  const [newPass, setNewPass] = useState('');
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);

  async function handleCloseRoom(code: string) {
    try {
      await apiFetch(`/api/admin/rooms/${encodeURIComponent(code)}/close`, { method: 'POST' });
      onRefresh();
    } catch (err: any) {
      setUserErr(err.message);
    }
  }

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    setUserErr(null);
    setUserMsg(null);
    try {
      await apiFetch('/api/org/users', {
        method: 'POST',
        body: JSON.stringify({ name: newName, email: newEmail, role: newRole, password: newPass }),
      });
      setNewName('');
      setNewEmail('');
      setNewPass('');
      setUserMsg('Usuario agregado a la organización.');
      onRefresh();
    } catch (err: any) {
      setUserErr(err.message);
    }
  }

  if (!overview) {
    return (
      <div className="p-8 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 text-sm text-slate-500">
        Cargando métricas de administración...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Panel de administración, analítica y auditoría
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Supervisión en vivo de salas activas, calidad de red LATAM, usuarios y trazabilidad de seguridad.
        </p>
      </div>

      {/* Quota Warning Banner if near limit */}
      {overview.usage.nearLimit && (
        <div
          role="alert"
          className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-center gap-3 text-xs text-amber-700 dark:text-amber-300"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Alerta automática: tu organización alcanzó el {Math.max(overview.usage.minutesPct, overview.usage.storagePct)}% del límite mensual del plan {overview.usage.quota.label}.
          </span>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2">
          <p className="text-xs text-muted dark:text-slate-400">Minutos usados (mes)</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-ink dark:text-white mt-1 break-words">
            {overview.usage.usedMinutes.toLocaleString('es-PE')}
          </p>
          <p className="text-xs text-muted dark:text-slate-400 mt-1 tabular-nums">
            de {overview.usage.quota.monthlyParticipantMinutes.toLocaleString('es-PE')} min
          </p>
        </div>
        <div className="p-4 sm:p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2">
          <p className="text-xs text-muted dark:text-slate-400">Participantes únicos</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-ink dark:text-white mt-1 break-words">
            {overview.metrics.uniqueParticipants}
          </p>
          <p className="text-xs text-muted dark:text-slate-400 mt-1">Actividad: {overview.metrics.peakHours}</p>
        </div>
        <div className="p-4 sm:p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2">
          <p className="text-xs text-muted dark:text-slate-400">Estado de red</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 break-words">
            {overview.metrics.avgConnectionQuality}
          </p>
          <p className="text-xs text-muted dark:text-slate-400 mt-1">Incidencias: {overview.metrics.issueRatePct}</p>
        </div>
        <div className="p-4 sm:p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2">
          <p className="text-xs text-muted dark:text-slate-400">Salas activas ahora</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-brand dark:text-brand-sky mt-1 break-words">
            {overview.activeRooms.length}
          </p>
          <p className="text-xs text-muted dark:text-slate-400 mt-1">{overview.metrics.recordingsCount} grabaciones guardadas</p>
        </div>
      </div>

      {/* Live Active Rooms Monitor */}
      <div className="border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 overflow-hidden">
        <div className="px-5 py-4 border-b border-line-soft dark:border-night-line flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-ink dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-brand dark:text-brand-sky" />
            <span>Monitor de salas en vivo</span>
          </h2>
        </div>
        {overview.activeRooms.length === 0 ? (
          <div className="p-6 text-xs text-muted dark:text-slate-400">
            No hay sesiones WebSocket activas en este instante. Entra a una sala para monitorearla en tiempo real aquí.
          </div>
        ) : (
          <div className="divide-y divide-line-soft dark:divide-night-line">
            {overview.activeRooms.map((r) => (
              <div key={r.roomId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink dark:text-white">{r.title}</p>
                  <p className="text-xs text-muted dark:text-slate-400 tabular-nums">
                    <span className="font-mono">{r.code}</span> · {r.participantCount} conectados · {r.waitingCount} en espera
                    {r.isRecording ? ' · Grabando' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onJoinAsModerator(r.code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5" /> Entrar como moderador
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCloseRoom(r.code)}
                    className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-500 text-xs font-semibold hover:bg-red-500/10 cursor-pointer"
                  >
                    Cerrar sala
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Devices & Countries Distribution (only rendered when data exists) */}
      {(overview.metrics.devices.length > 0 || overview.metrics.countries.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 space-y-3">
            <h2 className="font-display text-sm font-bold text-ink dark:text-white">Dispositivos de conexión</h2>
            {overview.metrics.devices.map((d) => (
              <div key={d.label} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>{d.label}</span>
                  <span className="font-mono tabular-nums">{d.pct}%</span>
                </div>
                <div className="h-2 rounded-full bg-brand-soft dark:bg-night-1 overflow-hidden">
                  <div className="h-full bg-brand" style={{ width: `${d.pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          {overview.metrics.countries.length > 0 && (
            <div className="p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 space-y-3">
              <h2 className="font-display text-sm font-bold text-ink dark:text-white">Distribución geográfica</h2>
              {overview.metrics.countries.map((c) => (
                <div key={c.label} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span>{c.label}</span>
                    <span className="font-mono tabular-nums">{c.pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-brand-soft dark:bg-night-1 overflow-hidden">
                    <div className="h-full bg-brand-sky" style={{ width: `${c.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Organization Users Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleAddUser}
          className="lg:col-span-5 p-5 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 space-y-3"
        >
          <h2 className="font-display text-base font-bold text-ink dark:text-white flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-brand dark:text-brand-sky" />
            <span>Agregar miembro a la organización</span>
          </h2>
          {userErr && <p className="text-xs text-red-500">{userErr}</p>}
          {userMsg && <p className="text-xs text-emerald-500">{userMsg}</p>}
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nombre completo"
            className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-xs"
          />
          <input
            type="email"
            required
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="correo@empresa.com"
            className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-xs"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              aria-label="Rol en la organización"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as OrgRole)}
              className="px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-xs"
            >
              <option value="host">Anfitrión</option>
              <option value="admin">Administrador</option>
              <option value="member">Miembro</option>
            </select>
            <input
              type="password"
              required
              minLength={8}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="Contraseña (8+)"
              className="px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-xs"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
          >
            Crear usuario
          </button>
        </form>

        <div className="lg:col-span-7 border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line-soft dark:border-night-line text-sm font-bold text-ink dark:text-white">
            Miembros ({orgUsers.length})
          </div>
          <div className="divide-y divide-line-soft dark:divide-night-line">
            {orgUsers.map((u) => (
              <div key={u.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-ink dark:text-white truncate">{u.name}</p>
                  <p className="text-muted dark:text-slate-400 truncate">{u.email}</p>
                </div>
                <div className="text-right shrink-0">
                  <span className="capitalize font-semibold text-brand dark:text-brand-sky">{u.role}</span>
                  <p className="text-[12px] text-muted dark:text-slate-400">{u.twoFactorEnabled ? '2FA activo' : '2FA opcional'}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Log */}
      <div className="border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 overflow-hidden">
        <div className="px-5 py-4 border-b border-line-soft dark:border-night-line flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-brand dark:text-brand-sky" />
          <h2 className="font-display text-base font-bold text-ink dark:text-white">Registro de auditoría</h2>
        </div>
        {overview.auditLogs.length === 0 ? (
          <p className="p-6 text-xs text-muted dark:text-slate-400">Aún no hay eventos de auditoría registrados.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="bg-canvas dark:bg-night-1 text-muted dark:text-slate-400 border-b border-line-soft dark:border-night-line">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Fecha</th>
                  <th className="py-2.5 px-4 font-medium">Usuario</th>
                  <th className="py-2.5 px-4 font-medium">Acción</th>
                  <th className="py-2.5 px-4 font-medium">Recurso / Detalle</th>
                  <th className="py-2.5 px-4 font-medium text-right">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft dark:divide-night-line">
                {overview.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-muted dark:text-slate-400">
                      {new Date(log.createdAt).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-ink dark:text-white">{log.actorName}</td>
                    <td className="py-2.5 px-4 font-mono text-brand dark:text-brand-sky">{log.action}</td>
                    <td className="py-2.5 px-4 text-body dark:text-slate-300">{log.target}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap text-muted dark:text-slate-400">{log.ipAddress}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
