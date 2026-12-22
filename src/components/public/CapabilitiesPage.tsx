import React, { useState } from 'react';
import { ArrowRight, Check, Layers, Lock, Mic, Shield, Users, Video } from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { canPerformRoomAction, computeAdaptiveMediaProfile, type RoomAction } from '../../shared/rules';
import type { RoomRole } from '../../shared/types';
import { QuickJoinBand } from './QuickJoinBand';
import type { DocTopic, PublicPageId } from './types';
import classroomImg from '../../media/classroom.webp';

interface CapabilitiesPageProps {
  locale: Locale;
  globalError?: string | null;
  onNavigate: (page: PublicPageId, topic?: DocTopic) => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

const ROLE_OPTIONS: Array<{ role: RoomRole; label: string }> = [
  { role: 'host', label: 'Anfitrión' },
  { role: 'cohost', label: 'Co-anfitrión' },
  { role: 'panelist', label: 'Panelista' },
  { role: 'participant', label: 'Participante' },
  { role: 'interpreter', label: 'Intérprete' },
  { role: 'viewer', label: 'Espectador' },
];

const INSPECTED_ACTIONS: Array<{ action: RoomAction; label: string }> = [
  { action: 'speak', label: 'Hablar por micrófono' },
  { action: 'share_screen', label: 'Compartir pantalla' },
  { action: 'send_chat', label: 'Enviar mensajes y preguntas' },
  { action: 'admit_waiting', label: 'Admitir desde sala de espera' },
  { action: 'manage_breakouts', label: 'Gestionar salas de trabajo' },
  { action: 'start_recording', label: 'Iniciar grabación en nube' },
  { action: 'lock_room', label: 'Bloquear acceso a la sala' },
  { action: 'broadcast_interpretation', label: 'Emitir canal de interpretación' },
];

export function CapabilitiesPage({
  locale,
  globalError,
  onNavigate,
  onOpenAuth,
  onQuickJoin,
}: CapabilitiesPageProps) {
  const isEn = locale === 'en';
  const [bandwidthKbps, setBandwidthKbps] = useState(1400);
  const [packetLossPct, setPacketLossPct] = useState(1);
  const [dataSaver, setDataSaver] = useState(false);
  const [selectedRole, setSelectedRole] = useState<RoomRole>('host');

  const adaptiveProfile = computeAdaptiveMediaProfile(bandwidthKbps, packetLossPct, dataSaver);

  return (
    <div>
      {/* Page Hero */}
      <section className="border-b border-line dark:border-night-line bg-white dark:bg-night-1">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold text-brand dark:text-brand-sky">
              Odisea Live <span aria-hidden="true">·</span> {isEn ? 'Capabilities' : 'Capacidades de plataforma'}
            </p>
            <h1
              className="font-display font-bold tracking-tight text-ink dark:text-white leading-[1.08] [text-wrap:balance]"
              style={{ fontSize: 'clamp(2rem, 3.2vw, 2.95rem)' }}
            >
              {isEn
                ? 'Three live room engines designed for teaching, teams, and webinars.'
                : 'Tres modalidades de sala para docencia, equipos y webinars masivos.'}
            </h1>
            <p className="text-base text-body dark:text-slate-300 leading-relaxed max-w-[56ch]">
              {isEn
                ? 'Every Odisea Live room combines collaborative whiteboard, moderated Q&A, waiting room admission, breakout groups, live polls, and resilient Opus voice inside the browser.'
                : 'Cada sala integra pizarra colaborativa en tiempo real, sala de espera, grupos de trabajo, encuestas en vivo, registro de asistencia CSV y prioridad automática de audio Opus.'}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{isEn ? 'Create organization' : 'Crear organización gratis'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('integraciones')}
                className="text-xs sm:text-sm font-semibold text-ink dark:text-slate-200 hover:text-brand hover:underline underline-offset-4 cursor-pointer"
              >
                {isEn ? 'See LMS & SDK integrations' : 'Ver integraciones LTI y SDK'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-[16/10] rounded-xl overflow-hidden border border-line dark:border-night-line bg-night shadow-[0_24px_48px_-28px_rgba(4,18,43,0.35)]">
              <img
                src={classroomImg} decoding="async"
                alt="Docente dirigiendo aula virtual interactiva en Odisea Live"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3 Room Modes */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8 sm:space-y-10">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold text-brand dark:text-brand-sky">
            {isEn ? 'Room modes' : 'Modalidades nativas'}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white [text-wrap:balance]">
            {isEn
              ? 'One console for instant meetings, virtual courses, and public webinars.'
              : 'Reuniones, aulas virtuales y webinars desde un mismo núcleo.'}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <article className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 p-6 space-y-4">
            <div className="w-10 h-10 rounded-lg bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
              <Video className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-ink dark:text-white">
              Reunión colaborativa
            </h3>
            <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
              Ideal para equipos distribuidos y asesorías. Creación instantánea con clave autogenerada, pantalla compartida, pizarra multiusuario y salas de trabajo simultáneas.
            </p>
            <ul className="pt-3 border-t border-line-soft dark:border-night-line space-y-1.5 text-xs text-muted dark:text-slate-400">
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-brand" /><span>Salas instantáneas o recurrentes (diaria, semanal, mensual)</span></li>
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-brand" /><span>Invitación directa en formato .ICS para calendario</span></li>
            </ul>
          </article>

          <article className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 p-6 space-y-4">
            <div className="w-10 h-10 rounded-lg bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
              <Users className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-ink dark:text-white">
              Modo educación (Aulas LTI)
            </h3>
            <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
              Pensado para universidades, institutos y academias. Vincula cada sala a un código de curso (<code className="font-mono text-xs">SIS-401</code>), registra asistencia automática y habilita sala de espera.
            </p>
            <ul className="pt-3 border-t border-line-soft dark:border-night-line space-y-1.5 text-xs text-muted dark:text-slate-400">
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-brand" /><span>Exportación de asistencia y minutos por alumno</span></li>
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-brand" /><span>Canales de interpretación simultánea integrados</span></li>
            </ul>
          </article>

          <article className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 p-6 space-y-4">
            <div className="w-10 h-10 rounded-lg bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
              <Mic className="w-5 h-5" />
            </div>
            <h3 className="font-display text-lg font-bold text-ink dark:text-white">
              Webinar y retransmisión RTMP
            </h3>
            <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
              Separa panelistas en escenario de espectadores con preguntas moderadas, registro previo desde la página pública de invitación y salida RTMP hacia YouTube o Facebook Live.
            </p>
            <ul className="pt-3 border-t border-line-soft dark:border-night-line space-y-1.5 text-xs text-muted dark:text-slate-400">
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-brand" /><span>Formulario público de registro previo de asistentes</span></li>
              <li className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-brand" /><span>Encuestas en vivo y Q&A moderado por anfitriones</span></li>
            </ul>
          </article>
        </div>
      </section>

      {/* Live Adaptive Media Engine Simulator (Real computeAdaptiveMediaProfile from rules.ts) */}
      <section className="border-y border-line dark:border-night-line bg-white dark:bg-night-1 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-semibold text-brand dark:text-brand-sky">
              Motor real de calidad adaptativa
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white [text-wrap:balance]">
              Prioridad de voz Opus cuando la red móvil cae.
            </h2>
            <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
              Nuestro algoritmo de sala evalúa el ancho de banda y la pérdida de paquetes en tiempo real para reducir progresivamente la resolución de video sin cortar el audio ni el chat.
            </p>

            <div className="flex flex-wrap gap-2 pt-2">
              {[
                { label: 'Fibra (1400 kbps)', bw: 1400, loss: 1, saver: false },
                { label: '4G Regular (700 kbps)', bw: 700, loss: 4, saver: false },
                { label: 'Zona rural (300 kbps)', bw: 300, loss: 8, saver: false },
                { label: 'Solo audio (<180 kbps)', bw: 140, loss: 15, saver: true },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setBandwidthKbps(preset.bw);
                    setPacketLossPct(preset.loss);
                    setDataSaver(preset.saver);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night text-xs font-medium text-ink dark:text-slate-200 hover:border-brand cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-line dark:border-night-line bg-canvas dark:bg-night p-6 sm:p-7 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-medium">
                  <label htmlFor="sim-bw">Ancho de banda</label>
                  <span className="font-mono tabular-nums text-brand dark:text-brand-sky">{bandwidthKbps} kbps</span>
                </div>
                <input
                  id="sim-bw"
                  type="range"
                  min={100}
                  max={2500}
                  step={50}
                  value={bandwidthKbps}
                  onChange={(e) => setBandwidthKbps(Number(e.target.value))}
                  className="w-full accent-brand"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs font-medium">
                  <label htmlFor="sim-loss">Pérdida de paquetes</label>
                  <span className="font-mono tabular-nums text-brand dark:text-brand-sky">{packetLossPct}%</span>
                </div>
                <input
                  id="sim-loss"
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={packetLossPct}
                  onChange={(e) => setPacketLossPct(Number(e.target.value))}
                  className="w-full accent-brand"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line dark:border-night-line">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={dataSaver}
                  onChange={(e) => setDataSaver(e.target.checked)}
                  className="rounded border-slate-400"
                />
                <span>Activar modo ahorro de datos (solo audio)</span>
              </label>

              <span className="text-xs font-mono font-semibold text-brand dark:text-brand-sky">
                {adaptiveProfile.label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-2 text-xs">
              <div className="p-3.5 rounded-lg bg-white dark:bg-night-2 border border-line dark:border-night-line">
                <p className="text-muted dark:text-slate-400">Resolución salida</p>
                <p className="font-mono font-bold tabular-nums text-sm text-ink dark:text-white mt-1">
                  {adaptiveProfile.videoEnabled ? `${adaptiveProfile.videoWidth}×${adaptiveProfile.videoHeight}` : 'Desactivada'}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-white dark:bg-night-2 border border-line dark:border-night-line">
                <p className="text-muted dark:text-slate-400">Cuadros por segundo</p>
                <p className="font-mono font-bold tabular-nums text-sm text-ink dark:text-white mt-1">
                  {adaptiveProfile.frameRate} fps
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-white dark:bg-night-2 border border-line dark:border-night-line">
                <p className="text-muted dark:text-slate-400">Canal de voz</p>
                <p className="font-mono font-bold text-sm text-brand dark:text-brand-sky mt-1">
                  Opus activo
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive RBAC Roles & Mandatory Passcode Inspector */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="w-10 h-10 rounded-lg bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
            <Shield className="w-5 h-5" />
          </div>
          <h2 className="font-display text-2xl font-bold text-ink dark:text-white">
            Control de acceso RBAC y clave obligatoria
          </h2>
          <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
            Ningún invitado puede ingresar a una sala sin validar su clave de acceso. Dentro de la sesión, el servidor aplica seis niveles de permisos según el rol asignado.
          </p>
          <div className="p-4 rounded-lg border border-line dark:border-night-line bg-white dark:bg-night-2 text-xs space-y-1.5">
            <p className="font-semibold text-ink dark:text-white flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-brand dark:text-brand-sky" />
              <span>Protección predeterminada en cada sala</span>
            </p>
            <p className="text-muted dark:text-slate-400">
              Las salas instantáneas generan automáticamente una clave alfanumérica de 6 caracteres y las programadas exigen definir una clave mínima de 4 caracteres.
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 p-6 space-y-5">
          <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-canvas dark:bg-night border border-line dark:border-night-line">
            {ROLE_OPTIONS.map((item) => (
              <button
                key={item.role}
                type="button"
                onClick={() => setSelectedRole(item.role)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-75 whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedRole === item.role
                    ? 'bg-brand text-white'
                    : 'text-body dark:text-slate-300 hover:text-ink dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {INSPECTED_ACTIONS.map((item) => {
              const allowed = canPerformRoomAction(selectedRole, item.action);
              return (
                <div
                  key={item.action}
                  className={`px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                    allowed
                      ? 'border-line dark:border-night-line bg-canvas dark:bg-night-1 text-ink dark:text-slate-100'
                      : 'border-slate-200/70 dark:border-slate-800/70 opacity-60 text-muted dark:text-slate-400'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className={`font-mono text-[12px] font-semibold ${allowed ? 'text-brand dark:text-brand-sky' : 'text-slate-400'}`}>
                    {allowed ? 'Permitido' : 'Restringido'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <QuickJoinBand
        locale={locale}
        globalError={globalError}
        onOpenAuth={onOpenAuth}
        onQuickJoin={onQuickJoin}
      />
    </div>
  );
}
