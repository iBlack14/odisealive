import React, { useState } from 'react';
import { ArrowRight, BookOpen, Code2, Download, GraduationCap, Video, Webhook } from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { RequestExample } from '../RequestExample';
import { roomListRequest } from '../../lib/developerRequests';
import { CodeBlock } from './CodeBlock';
import { QuickJoinBand } from './QuickJoinBand';
import { WORDPRESS_PLUGIN_URL, type DocTopic, type PublicPageId } from './types';
import classroomImg from '../../media/classroom.webp';

interface IntegrationsPageProps {
  locale: Locale;
  globalError?: string | null;
  onNavigate: (page: PublicPageId, topic?: DocTopic) => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

type EmbedLayout = 'full' | 'sidebar' | 'video' | 'chat';

/** Demostración del plugin: la tarjeta de la lección se convierte en la clase sin cambiar de página. */
function LessonPreview({ t }: { t: (es: string, en: string) => string }) {
  const [inClass, setInClass] = useState(false);
  const lessons = [t('Bienvenida', 'Welcome'), t('Funciones', 'Functions'), t('Ejercicios', 'Exercises'), t('Evaluación', 'Quiz')];

  return (
    <div className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-line dark:border-night-line text-sm text-muted dark:text-slate-400">
        campus.tu-dominio.com
      </div>
      <div className="grid sm:grid-cols-[150px_minmax(0,1fr)]">
        <ul className="hidden sm:block p-3 space-y-1 border-r border-line dark:border-night-line text-sm text-body dark:text-slate-300">
          {lessons.map((lesson, i) => (
            <li key={lesson} className={`px-3 py-2 rounded-md ${i === 1 ? 'bg-canvas dark:bg-night-3 font-semibold text-ink dark:text-white' : ''}`}>
              {lesson}
            </li>
          ))}
        </ul>
        <div className="p-4 sm:p-6 min-h-[330px] space-y-4">
          <p className="font-display text-xl font-bold text-ink dark:text-white">{lessons[1]}</p>
          {inClass ? (
            <div className="rounded-lg overflow-hidden bg-night text-white">
              <div className="px-3 py-2 flex items-center justify-between gap-3 text-sm font-semibold">
                <span className="truncate">{t('Matemática I', 'Math I')}</span>
                <button type="button" onClick={() => setInClass(false)} className="px-3 py-1 rounded-md bg-night-3 hover:bg-night-line cursor-pointer">
                  {t('Cerrar', 'Close')}
                </button>
              </div>
              <img src={classroomImg} alt={t('Clase en vivo dentro de la lección', 'Live class inside the lesson')} className="w-full aspect-video object-cover" />
            </div>
          ) : (
            <>
              <p className="text-sm text-body dark:text-slate-300">{t('Repasa el material antes de entrar.', 'Review the material before joining.')}</p>
              <div className="rounded-xl border border-line dark:border-night-line-strong p-4 flex flex-wrap items-center gap-4">
                <span className="w-11 h-11 rounded-lg bg-brand text-white flex items-center justify-center shrink-0">
                  <Video className="w-5 h-5" />
                </span>
                <div className="flex-1 min-w-[150px] text-sm">
                  <p className="font-bold text-base text-ink dark:text-white">{t('Matemática I', 'Math I')}</p>
                  <p className="text-body dark:text-slate-300">{t('Martes, 7:00 p. m.', 'Tuesdays, 7:00 pm')}</p>
                </div>
                <button type="button" onClick={() => setInClass(true)} className="px-4 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer">
                  {t('Entrar a la clase', 'Join class')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function IntegrationsPage({ locale, globalError, onNavigate, onOpenAuth, onQuickJoin }: IntegrationsPageProps) {
  const isEn = locale === 'en';
  const t = (es: string, en: string) => (isEn ? en : es);
  const [integration, setIntegration] = useState<'api' | 'wordpress' | 'sdk'>('api');
  const [layout, setLayout] = useState<EmbedLayout>('full');

  const layouts: Array<{ id: EmbedLayout; label: string }> = [
    { id: 'full', label: t('Completo', 'Full') },
    { id: 'sidebar', label: t('Vídeo y panel', 'Video and panel') },
    { id: 'video', label: t('Solo vídeo', 'Video only') },
    { id: 'chat', label: t('Solo chat', 'Chat only') },
  ];

  const snippet = `<div id="odisea-room" style="height: 640px"></div>
<script src="${window.location.origin}/embed-sdk/odisea-embed.js"></script>
<script>
  new OdiseaEmbed({
    container: '#odisea-room',
    roomCode: 'TU-CODIGO',
    token: 'TOKEN_DE_TU_SERVIDOR',
    layout: '${layout}'
  });
</script>`;

  const pluginFacts = [
    [t('Con su propia cuenta', 'With their own account'), t('Cada alumno entra con su usuario de WordPress, sin escribir códigos ni claves.', 'Each student joins with their WordPress user, no codes or passcodes to type.')],
    [t('El docente modera', 'The teacher moderates'), t('Tus instructores entran como anfitriones en sus lecciones. El resto, como participantes.', 'Your instructors join their own lessons as hosts. Everyone else joins as a participant.')],
    [t('Respeta tus cursos', 'Respects your courses'), t('Solo entra quien puede ver la lección en tu LMS.', 'Only people who can see the lesson in your LMS can join.')],
  ];

  const more: Array<{ topic: DocTopic; icon: React.ComponentType<{ className?: string }>; title: string; text: string }> = [
    { topic: 'api', icon: BookOpen, title: 'REST API', text: t('Crea salas, da accesos y consulta la asistencia desde tu sistema.', 'Create rooms, grant access and read attendance from your system.') },
    { topic: 'webhooks', icon: Webhook, title: 'Webhooks', text: t('Recibe un aviso cuando empieza una sala, entra alguien o hay una grabación.', 'Get notified when a room starts, someone joins or a recording is ready.') },
    { topic: 'lti', icon: GraduationCap, title: t('Moodle, Canvas y otros LMS', 'Moodle, Canvas & other LMS'), text: t('Consulta qué opción usar según tu campus virtual.', 'See which option fits your virtual campus.') },
  ];

  const primary = 'inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer';
  const secondary = 'inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-line dark:border-night-line-strong text-sm font-semibold text-ink dark:text-white hover:border-brand cursor-pointer';

  return (
    <div>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 lg:pt-16">
        <h1 className="font-display text-4xl font-bold tracking-tight text-ink dark:text-white">{t('Integraciones y API', 'Integrations and API')}</h1>
        <p className="mt-3 text-lg text-body dark:text-slate-300">{t('Conecta tu servidor, inserta una sala en tu web o añade clases a WordPress.', 'Connect your server, embed a room on your website or add classes to WordPress.')}</p>
        <nav aria-label={t('Tipo de integración', 'Integration type')} className="mt-6 flex flex-wrap gap-2 pb-5">
          {([
            ['api', 'API REST'], ['sdk', t('SDK para tu web', 'Web SDK')], ['wordpress', 'WordPress'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={integration === id} onClick={() => setIntegration(id)} className={integration === id ? primary : secondary}>{label}</button>
          ))}
        </nav>
      </section>
      {integration === 'api' && (
        <section className="border-y border-line dark:border-night-line bg-white dark:bg-night-1">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-14 grid lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] gap-6 lg:gap-12 items-center">
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-bold text-ink dark:text-white">{t('Lista tus salas desde tu servidor', 'List rooms from your server')}</h2>
              <p className="max-w-[55ch] text-body dark:text-slate-300">{t('Crea una clave de API, guárdala en la variable de entorno ODISEA_API_KEY y ejecuta este ejemplo. Recibirás tus salas en el campo data.', 'Create an API key, store it in the ODISEA_API_KEY environment variable and run this example. Your rooms are returned in the data field.')}</p>
              <button type="button" onClick={() => onNavigate('docs', 'api')} className="inline-flex items-center gap-2 text-sm font-semibold text-brand dark:text-brand-sky hover:underline cursor-pointer">{t('Abrir guía de la API', 'Open the API guide')}<ArrowRight className="size-4" /></button>
            </div>
            <RequestExample request={roomListRequest} isEn={isEn} />
          </div>
        </section>
      )}
      {integration === 'wordpress' && <>
      <section className="bg-white dark:bg-night-1 border-b border-line dark:border-night-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-20 grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-10 lg:gap-14 items-center">
          <div className="space-y-6">
            <h2 className="font-display text-3xl lg:text-4xl font-bold tracking-tight leading-[1.08] text-ink dark:text-white [text-wrap:balance]">
              {t('La clase en vivo, dentro de tu WordPress', 'Live classes, inside your WordPress')}
            </h2>
            <p className="text-lg text-body dark:text-slate-300 max-w-[52ch]">
              {t(
                'Instala el plugin y tus alumnos entrarán a la clase en la misma página de la lección, sin salir de tu sitio.',
                'Install the plugin and your students join the class on the lesson page itself, without leaving your site.',
              )}
            </p>
            <div className="flex flex-wrap gap-3">
              <a href={WORDPRESS_PLUGIN_URL} download className={primary}>
                <Download className="w-4 h-4" />
                {t('Descargar plugin', 'Download plugin')}
              </a>
              <button type="button" onClick={() => onNavigate('docs', 'wordpress')} className={secondary}>
                {t('Ver cómo se instala', 'See how to install it')}
              </button>
            </div>
            <p className="text-sm text-muted dark:text-slate-400">
              {t('Para lecciones que admiten bloques o shortcodes, como las de LearnDash, Tutor LMS, LearnPress, LifterLMS o Sensei.', 'For lessons that support blocks or shortcodes, such as LearnDash, Tutor LMS, LearnPress, LifterLMS or Sensei.')}
            </p>
          </div>
          <LessonPreview t={t} />
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20">
        <dl className="grid md:grid-cols-3 gap-8 lg:gap-12">
          {pluginFacts.map(([title, text]) => (
            <div key={title}>
              <dt className="font-display text-lg font-bold text-ink dark:text-white">{title}</dt>
              <dd className="mt-2 text-body dark:text-slate-300">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      </>}
      {integration === 'sdk' && (
      <section className="bg-white dark:bg-night-1 border-y border-line dark:border-night-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20 grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-10 lg:gap-14 items-center">
          <div className="space-y-5">
            <h2 className="font-display text-3xl font-bold text-ink dark:text-white [text-wrap:balance]">
              {t('¿Tienes tu propia web o aplicación?', 'Have your own site or app?')}
            </h2>
            <p className="text-body dark:text-slate-300 max-w-[52ch]">
              {t(
                'Inserta la sala con el SDK de JavaScript. Tu servidor pide el acceso de cada persona, solo para los dominios que autorices.',
                'Insert the room with the JavaScript SDK. Your server requests each person’s access, only for the domains you allow.',
              )}
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Diseño de la sala', 'Room layout')}>
              {layouts.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={layout === id}
                  onClick={() => setLayout(id)}
                  className={`px-3.5 py-2 rounded-lg border text-sm font-semibold cursor-pointer ${
                    layout === id
                      ? 'bg-brand border-brand text-white'
                      : 'border-line dark:border-night-line-strong text-body dark:text-slate-300 hover:border-brand'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => onNavigate('docs', 'embed')} className="inline-flex items-center gap-2 text-sm font-semibold text-brand dark:text-brand-sky hover:underline cursor-pointer">
              <Code2 className="w-4 h-4" />
              {t('Ver la guía del SDK', 'See the SDK guide')}
            </button>
          </div>
          <CodeBlock isEn={isEn} title="HTML" code={snippet} />
        </div>
      </section>

      )}

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="font-display text-3xl font-bold text-ink dark:text-white">{t('Conéctalo con tu sistema', 'Connect it to your system')}</h2>
          <button type="button" onClick={() => onOpenAuth('register')} className={secondary}>
            {t('Obtener clave de API', 'Get an API key')}
          </button>
        </div>
        <ul className="divide-y divide-line dark:divide-night-line border-y border-line dark:border-night-line">
          {more.map(({ topic, icon: Icon, title, text }) => (
            <li key={topic}>
              <button type="button" onClick={() => onNavigate('docs', topic)} className="group w-full py-5 flex items-center gap-4 sm:gap-6 text-left cursor-pointer">
                <Icon className="w-6 h-6 shrink-0 text-brand dark:text-brand-sky" />
                <span className="flex-1 min-w-0 sm:grid sm:grid-cols-[260px_minmax(0,1fr)] sm:gap-6">
                  <span className="block font-semibold text-ink dark:text-white">{title}</span>
                  <span className="block text-body dark:text-slate-300">{text}</span>
                </span>
                <ArrowRight className="w-5 h-5 shrink-0 text-muted group-hover:text-brand dark:group-hover:text-brand-sky" />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <QuickJoinBand locale={locale} globalError={globalError} onOpenAuth={onOpenAuth} onQuickJoin={onQuickJoin} />
    </div>
  );
}
