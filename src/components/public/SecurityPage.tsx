import React from 'react';
import { ArrowRight, Check, Database, FileCheck, Globe, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { QuickJoinBand } from './QuickJoinBand';
import type { DocTopic, PublicPageId } from './types';

interface SecurityPageProps {
  locale: Locale;
  globalError?: string | null;
  onNavigate: (page: PublicPageId, topic?: DocTopic) => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

export function SecurityPage({
  locale,
  globalError,
  onNavigate,
  onOpenAuth,
  onQuickJoin,
}: SecurityPageProps) {
  const isEn = locale === 'en';

  const pillars = [
    {
      icon: KeyRound,
      title: 'Clave de sala obligatoria en cada reunión',
      desc: 'Ninguna sala se crea sin protección. Las salas instantáneas generan una clave de 6 caracteres y todo invitado debe validarla contra el hash almacenado antes de entrar a la sala previa o emitir su token WebRTC.',
    },
    {
      icon: Database,
      title: 'Aislamiento estricto por organización en PostgreSQL',
      desc: 'Salas, usuarios, grabaciones, asistencias, auditoría y claves de API están segmentados por identificador de organización, garantizando que ningún cliente acceda a recursos de otra cuenta.',
    },
    {
      icon: ShieldCheck,
      title: 'Inicio de sesión con Google y control RBAC',
      desc: 'Soporta acceso corporativo mediante Google OAuth (Firebase Auth) y credenciales con contraseña cifrada scrypt, además de permisos separados de organización (Owner, Admin, Host) y sala (Host a Viewer).',
    },
    {
      icon: Globe,
      title: 'Control de dominios permitidos en iframes',
      desc: 'Cada cliente configura qué dominios o subdominios (*.miempresa.edu.pe) pueden incrustar sus salas. El dominio se comprueba al emitir cada acceso.',
    },
    {
      icon: Lock,
      title: 'Webhooks HMAC-SHA256 y protección anti-SSRF',
      desc: 'Los eventos hacia tu servidor se firman con HMAC-SHA256 con marca de tiempo, y nuestro validador bloquea automáticamente direcciones loopback, IPv4 privadas o redes internas.',
    },
    {
      icon: FileCheck,
      title: 'Auditoría exportable y modo E2EE opcional',
      desc: 'Registra altas de cuenta, creación de salas, cambios de marca blanca y generación de claves con IP y fecha, más bandera opcional de cifrado de extremo a extremo por sala.',
    },
  ];

  return (
    <div>
      {/* Header */}
      <section className="border-b border-line dark:border-night-line bg-white dark:bg-night-1">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-16 space-y-4">
          <p className="text-xs font-semibold text-brand dark:text-brand-sky">
            Odisea Live <span aria-hidden="true">·</span> {isEn ? 'Security & Privacy' : 'Seguridad y privacidad'}
          </p>
          <h1
            className="font-display font-bold tracking-tight text-ink dark:text-white leading-[1.08] max-w-3xl [text-wrap:balance]"
            style={{ fontSize: 'clamp(2rem, 3.2vw, 2.95rem)' }}
          >
            {isEn
              ? 'Built with mandatory room passcodes, tenant isolation, and signed webhooks.'
              : 'Control de acceso estricto desde la clave de sala hasta tu base de datos.'}
          </h1>
          <p className="text-base text-body dark:text-slate-300 leading-relaxed max-w-[60ch]">
            {isEn
              ? 'Every layer of Odisea Live verifies room passcodes, organization boundaries, embed origins, and webhook integrity.'
              : 'Cada capa de Odisea Live valida quién puede crear salas, qué invitados pueden entrar, qué dominios pueden incrustar video y cómo se firman las integraciones.'}
          </p>
          <div className="pt-2 flex flex-wrap gap-4">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <span>Crear organización segura</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('docs', 'security')}
              className="text-xs sm:text-sm font-semibold text-ink dark:text-slate-200 hover:text-brand hover:underline underline-offset-4 cursor-pointer"
            >
              Documentación técnica de seguridad
            </button>
          </div>
        </div>
      </section>

      {/* Security Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {pillars.map((item) => {
          const Icon = item.icon;
          return (
            <article
              key={item.title}
              className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 p-6 space-y-3"
            >
              <div className="w-10 h-10 rounded-lg bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
                <Icon className="w-5 h-5" />
              </div>
              <h2 className="font-display text-lg font-bold text-ink dark:text-white">
                {item.title}
              </h2>
              <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
                {item.desc}
              </p>
            </article>
          );
        })}
      </section>

      {/* Verification Flow Checklist */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16">
        <div className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="font-display text-xl font-bold text-ink dark:text-white">
              Flujo garantizado contra ingresos no autorizados
            </h2>
            <p className="text-sm text-body dark:text-slate-300">
              Incluso si un externo conoce el código corto <code className="font-mono text-xs">ODI-XXXX-XXX</code>, el servidor rechaza la entrada con código <code className="font-mono text-xs">403</code> si no envía la clave exacta.
            </p>
          </div>
          <ul className="space-y-2 text-xs text-ink dark:text-slate-200 shrink-0">
            <li className="flex items-center gap-2"><Check className="w-4 h-4 text-brand" /><span>Rate limiting en autenticación y verificación de clave</span></li>
            <li className="flex items-center gap-2"><Check className="w-4 h-4 text-brand" /><span>Tokens de reunión firmados y acotados por sala</span></li>
            <li className="flex items-center gap-2"><Check className="w-4 h-4 text-brand" /><span>Sala de espera y bloqueo instantáneo para el anfitrión</span></li>
          </ul>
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
