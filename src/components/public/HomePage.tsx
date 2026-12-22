import React from 'react';
import { ArrowRight, BookOpen, Code2, CreditCard, Layers, Lock, Smartphone } from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { QuickJoinBand } from './QuickJoinBand';
import type { DocTopic, PublicPageId } from './types';
import heroStudio from '../../media/hero-studio.webp';

interface HomePageProps {
  locale: Locale;
  globalError?: string | null;
  onNavigate: (page: PublicPageId, topic?: DocTopic) => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

export function HomePage({
  locale,
  globalError,
  onNavigate,
  onOpenAuth,
  onQuickJoin,
}: HomePageProps) {
  const isEn = locale === 'en';

  const pillars: Array<{
    page: PublicPageId;
    topic?: DocTopic;
    title: string;
    summary: string;
    cta: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      page: 'capacidades',
      title: isEn ? 'Classrooms, meetings & webinars' : 'Aulas interactivas, reuniones y webinars',
      summary: isEn
        ? 'Real-time whiteboard, breakout groups, moderated Q&A, waiting room, simultaneous interpretation channels, and adaptive Opus voice.'
        : 'Pizarra colaborativa en tiempo real, salas de trabajo, encuestas, interpretación simultánea, asistencia CSV y audio Opus adaptativo.',
      cta: isEn ? 'Explore capabilities' : 'Ver página de capacidades',
      icon: Layers,
    },
    {
      page: 'integraciones',
      title: isEn ? 'Moodle, Canvas LTI 1.3 & Embed SDK' : 'Integración Moodle, Canvas LTI 1.3 y SDK Web',
      summary: isEn
        ? 'Embed domain-locked rooms directly inside your campus or CRM with signed tokens and bidirectional postMessage control.'
        : 'Incrusta salas dentro de tu campus o portal web con validación de origen, mapeo automático de roles LTI 1.3 y webhooks HMAC.',
      cta: isEn ? 'View integrations' : 'Explorar integraciones',
      icon: Code2,
    },
    {
      page: 'android',
      title: isEn ? 'Android & direct mobile protocol' : 'Aplicación Android y protocolo móvil directo',
      summary: isEn
        ? 'Token-authenticated WebSocket signaling engineered for mid-range Android devices and variable 4G connections.'
        : 'Señalización WebSocket y emisión de tokens JWT por API v1 pensada para redes móviles de Latinoamérica y modo ahorro de datos.',
      cta: isEn ? 'Android architecture' : 'Ver guía Android',
      icon: Smartphone,
    },
    {
      page: 'planes',
      title: isEn ? 'PEN plans & white-label branding' : 'Planes en soles (PEN) y marca blanca',
      summary: isEn
        ? 'Start free for up to 25 participants per room and scale up to custom domains, 2,000 seats, and 1 TB cloud storage.'
        : 'Empieza gratis hasta 25 participantes y escala a marca blanca, dominio propio, LTI 1.3 y almacenamiento en la nube hasta 1 TB.',
      cta: isEn ? 'Compare plans' : 'Comparar planes y cuotas',
      icon: CreditCard,
    },
    {
      page: 'seguridad',
      title: isEn ? 'Mandatory passcodes & tenant isolation' : 'Clave obligatoria, RBAC y aislamiento por cliente',
      summary: isEn
        ? 'Every room requires a verified passcode before guest access, backed by PostgreSQL tenant isolation, SSRF guards, and audit logs.'
        : 'Cada sala exige clave de acceso verificada antes de entrar, aislamiento multi-organización en PostgreSQL y auditoría exportable.',
      cta: isEn ? 'Security details' : 'Arquitectura de seguridad',
      icon: Lock,
    },
    {
      page: 'docs',
      topic: 'quickstart',
      title: isEn ? 'API, webhooks & documentation' : 'API, webhooks y documentación',
      summary: isEn
        ? 'Create rooms, issue tokens and receive signed events. Includes a quickstart guide and the OpenAPI 3.1 specification.'
        : 'Crea salas, emite tokens y recibe eventos firmados. Incluye guía rápida y especificación OpenAPI 3.1.',
      cta: isEn ? 'Read the docs' : 'Ver documentación',
      icon: BookOpen,
    },
  ];

  const specs = isEn
    ? [
        ['Meetings, classes and webinars', 'One console for every format'],
        ['Moodle and Canvas', 'Native LTI 1.3 integration'],
        ['Variable networks', 'From 720p down to audio only'],
        ['Passcode on every room', 'Data isolated per organization'],
      ]
    : [
        ['Reuniones, clases y webinars', 'Una consola para cada formato'],
        ['Moodle y Canvas', 'Integración nativa LTI 1.3'],
        ['Redes variables', 'De 720p hasta solo audio'],
        ['Clave en cada sala', 'Datos aislados por organización'],
      ];

  return (
    <div>
      {/* Propuesta de valor */}
      <section className="bg-white dark:bg-night-1 border-b border-line dark:border-night-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
          <div className="space-y-6">
            <h1
              className="font-display font-bold text-ink dark:text-white leading-[1.1] [text-wrap:balance]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', letterSpacing: '-0.03em' }}
            >
              {isEn
                ? 'Video meetings and live classes for your organization.'
                : 'Videoconferencias y clases en vivo para tu organización.'}
            </h1>

            <p className="text-base sm:text-lg text-body dark:text-slate-300 leading-relaxed max-w-[52ch]">
              {isEn
                ? 'Host meetings, webinars and virtual classrooms built for Latin American networks. Use them on the web, on Android, or embedded in Moodle, Canvas and your own site.'
                : 'Reuniones, webinars y aulas virtuales pensadas para las redes de Latinoamérica. Úsalas en la web, en Android o integradas en Moodle, Canvas y tu propio sitio.'}
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-brand hover:bg-brand-hover text-white text-base font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{isEn ? 'Create organization' : 'Crear organización'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('guest')}
                className="inline-flex items-center justify-center px-6 py-3 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 text-base font-semibold text-ink dark:text-slate-100 hover:bg-canvas dark:hover:bg-night-3 transition-colors whitespace-nowrap cursor-pointer"
              >
                {isEn ? 'Join with room code' : 'Unirse con código'}
              </button>
            </div>
          </div>

          <img
            src={heroStudio}
            width={1280}
            height={714}
            fetchPriority="high"
            alt={isEn ? 'Host running an online session from a meeting room' : 'Anfitriona dirigiendo una sesión en línea desde una sala de reuniones'}
            className="w-full h-auto aspect-[4/3] object-cover object-right rounded-xl bg-night"
          />
        </div>

        <div className="border-t border-line dark:border-night-line">
          <dl className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-5">
            {specs.map(([term, desc]) => (
              <div key={term}>
                <dt className="text-sm font-semibold text-ink dark:text-white">{term}</dt>
                <dd className="text-sm text-muted dark:text-slate-400 mt-0.5">{desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Módulos de la plataforma */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-8 sm:space-y-10">
        <h2 className="font-display text-2xl sm:text-4xl font-bold text-ink dark:text-white max-w-2xl [text-wrap:balance]">
          {isEn ? 'Everything you need to run live sessions' : 'Todo lo que necesitas para tus sesiones en vivo'}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px rounded-xl overflow-hidden border border-line dark:border-night-line bg-line dark:bg-night-line">
          {pillars.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => onNavigate(item.page, item.topic)}
                className="group text-left bg-white dark:bg-night-2 hover:bg-canvas dark:hover:bg-night-3 focus-visible:-outline-offset-2 transition-colors p-6 sm:p-8 flex flex-col cursor-pointer"
              >
                <Icon className="w-6 h-6 text-brand dark:text-brand-sky" />
                <h3 className="font-display text-lg font-bold text-ink dark:text-white mt-5">{item.title}</h3>
                <p className="text-sm text-body dark:text-slate-300 leading-relaxed mt-2 mb-6">{item.summary}</p>
                <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-brand dark:text-brand-sky">
                  {item.cta}
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. QUICK JOIN CONVERSION BAND */}
      <QuickJoinBand
        locale={locale}
        globalError={globalError}
        onOpenAuth={onOpenAuth}
        onQuickJoin={onQuickJoin}
      />
    </div>
  );
}
