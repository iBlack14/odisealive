import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  FileCode2,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  PictureInPicture2,
  Radio,
  ShieldCheck,
  Smartphone,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { PWAInstallButton } from '../PWAInstallButton';
import { QuickJoinBand } from './QuickJoinBand';
import type { DocTopic, PublicPageId } from './types';
import androidImg from '../../media/android.webp';
import avatarAna from '../../media/avatar-ana.webp';
import avatarCarlos from '../../media/avatar-carlos.webp';

interface AndroidPageProps {
  locale: Locale;
  globalError?: string | null;
  onNavigate: (page: PublicPageId, topic?: DocTopic) => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

type MobilePreviewScreen = 'access' | 'prejoin' | 'call';

export function AndroidPage({
  locale,
  globalError,
  onNavigate,
  onOpenAuth,
  onQuickJoin,
}: AndroidPageProps) {
  const isEn = locale === 'en';
  const [copied, setCopied] = useState(false);
  const [previewScreen, setPreviewScreen] = useState<MobilePreviewScreen>('call');
  const [previewMuted, setPreviewMuted] = useState(false);
  const [previewAudioOnly, setPreviewAudioOnly] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://live.odiseacloud.com';

  const kotlinExample = `// 1. Tu backend obtiene el token móvil desde Odisea Live API v1
POST ${origin}/api/v1/rooms/ODI-4F9A-120/tokens
X-API-Key: odl_live_tu_clave_de_organizacion
Content-Type: application/json

{
  "participantName": "Luis Mendoza",
  "role": "participant"
}

// 2. Compilar APK desde el directorio /android con Gradle
cd android
gradle assembleDebug
// Salida: android/app/build/outputs/apk/debug/app-debug.apk`;

  function copyKotlin() {
    navigator.clipboard?.writeText(kotlinExample).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-line dark:border-night-line bg-white dark:bg-night-1">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold text-brand dark:text-brand-sky">
              Odisea Live <span aria-hidden="true">·</span> Android & PWA Instalable
            </p>
            <h1
              className="font-display font-bold tracking-tight text-ink dark:text-white leading-[1.08] [text-wrap:balance]"
              style={{ fontSize: 'clamp(2rem, 3.2vw, 2.95rem)' }}
            >
              {isEn
                ? 'Install directly on Android or compile the native Kotlin APK.'
                : 'Instala la app en tu Android ahora o compila la APK nativa en Kotlin.'}
            </h1>
            <p className="text-base text-body dark:text-slate-300 leading-relaxed max-w-[56ch]">
              {isEn
                ? 'Inspect and install the full-screen Android PWA immediately from Chrome, or open our ready-to-build Kotlin project under /android with Picture-in-Picture and foreground audio.'
                : 'Prueba el diseño móvil instalando la App PWA directo desde Google Chrome en tu teléfono hoy mismo, o compila el proyecto Kotlin completo incluido en el repositorio.'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <PWAInstallButton />

              <button
                type="button"
                onClick={() => onOpenAuth('guest')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-night dark:bg-night-3 border border-night-line text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Probar ingreso móvil</span>
                <ArrowRight className="w-4 h-4 text-brand-sky" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-[16/10] rounded-xl overflow-hidden border border-line dark:border-night-line bg-night shadow-[0_24px_48px_-28px_rgba(4,18,43,0.35)]">
              <img
                src={androidImg} decoding="async"
                alt="Aplicación móvil Android ejecutando videoconferencia en Odisea Live"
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

      {/* Interactive Mobile Design Preview */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <div className="lg:col-span-5 space-y-5">
          <p className="text-xs font-semibold text-brand dark:text-brand-sky">
            Vista previa interactiva del diseño Android
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white [text-wrap:balance]">
            Explora las tres pantallas clave de la app móvil.
          </h2>
          <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
            Revisa el flujo real que ven tus usuarios desde un teléfono Android: acceso protegido con clave obligatoria, prueba de cámara con modo ahorro de datos y sala en vivo con soporte Picture-in-Picture.
          </p>

          <div className="space-y-2">
            {(
              [
                {
                  id: 'access',
                  title: '01. Acceso con código y clave',
                  desc: 'Ingreso rápido por enlace odisealive://join o cuenta Google corporativa.',
                },
                {
                  id: 'prejoin',
                  title: '02. Sala previa y modo solo audio',
                  desc: 'Prueba de micrófono Opus y botón de ahorro de datos antes de conectar.',
                },
                {
                  id: 'call',
                  title: '03. Reunión activa y Picture-in-Picture',
                  desc: 'Controles inferiores táctiles, audio en segundo plano y cambio 4G/Wi-Fi.',
                },
              ] as const
            ).map((tab) => {
              const active = previewScreen === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewScreen(tab.id)}
                  className={`w-full text-left p-4 rounded-lg border transition-colors duration-75 cursor-pointer ${
                    active
                      ? 'border-brand bg-white dark:bg-night-2 shadow-sm'
                      : 'border-line dark:border-night-line bg-white/60 dark:bg-night-2/50 hover:border-brand/50'
                  }`}
                >
                  <p className={`text-sm font-bold ${active ? 'text-brand dark:text-brand-sky' : 'text-ink dark:text-white'}`}>
                    {tab.title}
                  </p>
                  <p className="text-xs text-muted dark:text-slate-400 mt-1">{tab.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean Framed Mobile Viewport Preview (no plastic phone bezel) */}
        <div className="lg:col-span-7 flex justify-center">
          <div className="w-full max-w-[380px] rounded-xl border border-line dark:border-night-line bg-night text-white overflow-hidden shadow-[0_28px_56px_-26px_rgba(4,18,43,0.45)]">
            {/* Android App Header Bar */}
            <div className="px-4 py-3 border-b border-night-line flex items-center justify-between text-xs">
              <span className="font-display font-bold text-white">Odisea Live</span>
              <span className="font-mono text-[12px] text-brand-sky">
                {previewScreen === 'access'
                  ? 'Android App'
                  : previewScreen === 'prejoin'
                    ? 'ODI-4F9A-120'
                    : '720p · Opus'}
              </span>
            </div>

            {previewScreen === 'access' && (
              <div className="p-5 space-y-4 min-h-[430px] flex flex-col justify-between bg-canvas text-ink">
                <div className="space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-brand">Ingreso seguro móvil</p>
                    <h3 className="font-display text-lg font-bold text-ink">
                      Unirse a una sala en vivo
                    </h3>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 rounded-lg bg-white border border-line">
                      <p className="text-[12px] text-muted">Código de sala</p>
                      <p className="font-mono font-semibold text-sm text-ink mt-0.5">ODI-4F9A-120</p>
                    </div>
                    <div className="p-3 rounded-lg bg-white border border-line">
                      <p className="text-[12px] text-muted">Nombre visible</p>
                      <p className="font-medium text-sm text-ink mt-0.5">Camila Torres</p>
                    </div>
                    <div className="p-3 rounded-lg bg-white border border-line flex items-center justify-between">
                      <div>
                        <p className="text-[12px] text-muted">Clave de sala obligatoria</p>
                        <p className="font-mono font-semibold text-sm text-ink mt-0.5">••••••</p>
                      </div>
                      <Lock className="w-4 h-4 text-brand" />
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPreviewScreen('prejoin')}
                    className="w-full py-3 rounded-lg bg-brand text-white text-xs font-semibold cursor-pointer"
                  >
                    Verificar clave y continuar
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="w-full py-2.5 rounded-lg border border-line bg-white text-ink text-xs font-semibold cursor-pointer"
                  >
                    Continuar con Google
                  </button>
                </div>
              </div>
            )}

            {previewScreen === 'prejoin' && (
              <div className="p-5 space-y-4 min-h-[430px] flex flex-col justify-between bg-night-1">
                <div className="space-y-4">
                  <div className="aspect-[16/10] rounded-lg bg-night border border-night-line flex flex-col items-center justify-center gap-2 relative overflow-hidden">
                    {previewAudioOnly ? (
                      <>
                        <div className="w-12 h-12 rounded-full bg-brand/20 border border-brand-sky/40 flex items-center justify-center font-display font-bold text-brand-sky">
                          CT
                        </div>
                        <p className="text-xs text-slate-300">Modo ahorro activo · Solo voz Opus</p>
                      </>
                    ) : (
                      <img
                        src={avatarCarlos} loading="lazy" decoding="async"
                        alt="Vista previa cámara móvil"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg bg-night-3 border border-night-line-strong flex items-center justify-between text-xs">
                    <span>Modo ahorro de datos (4G/3G)</span>
                    <button
                      type="button"
                      onClick={() => setPreviewAudioOnly((v) => !v)}
                      className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                        previewAudioOnly ? 'bg-brand text-white' : 'bg-night text-slate-300 border border-night-line-strong'
                      }`}
                    >
                      {previewAudioOnly ? 'Activo' : 'Activar'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPreviewScreen('call')}
                  className="w-full py-3 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
                >
                  Entrar a la sala ahora
                </button>
              </div>
            )}

            {previewScreen === 'call' && (
              <div className="p-4 space-y-3 min-h-[430px] flex flex-col justify-between bg-night">
                <div className="space-y-3">
                  <div className="px-3 py-2 rounded-lg bg-night-3 border border-night-line-strong flex items-center justify-between text-[12px] text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <PictureInPicture2 className="w-3.5 h-3.5 text-brand-sky" />
                      <span>Segundo plano / PiP listo</span>
                    </span>
                    <span className="font-mono text-brand-sky">00:14:28</span>
                  </div>

                  <div className="aspect-[4/3] rounded-lg overflow-hidden border border-night-line relative bg-night-1">
                    <img
                      src={avatarAna} loading="lazy" decoding="async"
                      alt="Docente en sesión móvil Android"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-night/85 via-transparent to-transparent"
                    />
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">Ing. Ana Quispe · Anfitriona</span>
                      <span className="font-mono text-[12px] text-brand-sky">Opus</span>
                    </div>
                  </div>
                </div>

                {/* Android Touch Call Bar */}
                <div className="p-2.5 rounded-xl bg-night-3 border border-night-line-strong flex items-center justify-around">
                  <button
                    type="button"
                    aria-label="Alternar micrófono en vista previa"
                    onClick={() => setPreviewMuted((m) => !m)}
                    className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                      previewMuted ? 'bg-red-600 text-white' : 'bg-night-3 text-white'
                    }`}
                  >
                    {previewMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Alternar video en vista previa"
                    onClick={() => setPreviewAudioOnly((a) => !a)}
                    className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                      previewAudioOnly ? 'bg-red-600 text-white' : 'bg-night-3 text-white'
                    }`}
                  >
                    {previewAudioOnly ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    aria-label="Ver chat en vista previa"
                    onClick={() => setPreviewScreen('prejoin')}
                    className="w-10 h-10 rounded-full bg-night-3 text-brand-sky flex items-center justify-center cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Salir en vista previa"
                    onClick={() => setPreviewScreen('access')}
                    className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Architecture Highlights + APK Compilation Status */}
      <section className="border-t border-line dark:border-night-line bg-white dark:bg-night-1 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="rounded-xl border border-line dark:border-night-line bg-canvas dark:bg-night p-6 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-white dark:bg-night-2 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
                <Wifi className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-ink dark:text-white">
                Modo ahorro de datos (Solo audio)
              </h3>
              <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
                Apaga el video con un toque para consumir menos megas y batería en 3G/4G manteniendo voz Opus nítida.
              </p>
            </article>

            <article className="rounded-xl border border-line dark:border-night-line bg-canvas dark:bg-night p-6 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-white dark:bg-night-2 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
                <Radio className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-ink dark:text-white">
                Audio en segundo plano y PiP
              </h3>
              <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
                Nuestro código nativo en <code className="font-mono text-xs">MainActivity.kt</code> y <code className="font-mono text-xs">CallForegroundService.kt</code> mantiene el micrófono activo al cambiar de app.
              </p>
            </article>

            <article className="rounded-xl border border-line dark:border-night-line bg-canvas dark:bg-night p-6 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-white dark:bg-night-2 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-ink dark:text-white">
                Ingreso seguro por código y clave
              </h3>
              <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
                Deep-links <code className="font-mono text-xs">odisealive://join</code> con validación obligatoria de clave de sala antes de habilitar WebRTC.
              </p>
            </article>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="w-10 h-10 rounded-lg bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line-strong flex items-center justify-center text-brand dark:text-brand-sky">
                <FileCode2 className="w-5 h-5" />
              </div>
              <h2 className="font-display text-2xl font-bold text-ink dark:text-white">
                Proyecto Android listo para compilar el APK
              </h2>
              <p className="text-sm text-body dark:text-slate-300 leading-relaxed">
                La carpeta <code className="font-mono text-xs">/android</code> ya contiene Gradle, Kotlin, ícono de Odisea Live y flujo de compilación automática para Android Studio o GitHub Actions.
              </p>
              <ul className="space-y-2 text-xs text-ink dark:text-slate-200">
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-brand" /><span>Package ID: <code className="font-mono">com.odiseacloud.live</code></span></li>
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-brand" /><span>Workflow GitHub Actions incluido (<code className="font-mono">android-apk.yml</code>)</span></li>
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-brand" /><span>O instala hoy sin compilar mediante el botón PWA en Chrome</span></li>
              </ul>
              <button
                type="button"
                onClick={() => onNavigate('docs', 'api')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand dark:text-brand-sky hover:underline cursor-pointer"
              >
                <span>Ver endpoints REST API v1 para Android</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="lg:col-span-7 min-w-0 rounded-xl bg-night text-slate-200 border border-night-line overflow-hidden shadow-lg">
              <div className="px-4 py-3 border-b border-night-line flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono">Android API v1 + Gradle Build</span>
                <button
                  type="button"
                  onClick={copyKotlin}
                  className="inline-flex items-center gap-1.5 text-brand-sky hover:text-white cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
              <pre className="p-5 text-xs font-mono overflow-x-auto leading-relaxed">{kotlinExample}</pre>
            </div>
          </div>
        </div>
      </section>

      <div className="pt-12 sm:pt-16 lg:pt-20">
      <QuickJoinBand
        locale={locale}
        globalError={globalError}
        onOpenAuth={onOpenAuth}
        onQuickJoin={onQuickJoin}
      />
      </div>
    </div>
  );
}
