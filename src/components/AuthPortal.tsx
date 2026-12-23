import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Moon, ShieldCheck, Sun } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { signInWithGoogle, logOut } from '../lib/firebase';
import type { Locale } from '../lib/i18n';
import type { Organization, User } from '../shared/types';
import { OdiseaLogo } from './OdiseaLogo';
import { PasswordInput } from './PasswordInput';
import heroStudio from '../media/hero-studio.webp';

export type AuthTab = 'login' | 'guest' | 'register';

interface AuthPortalProps {
  theme: 'dark' | 'light';
  locale: Locale;
  initialTab?: AuthTab;
  externalError?: string | null;
  onChangeLocale: (locale: Locale) => void;
  onToggleTheme: () => void;
  onBackToLanding?: () => void;
  onAuthenticated: (user: User, org: Organization) => void;
  onJoinCode: (code: string, guestName: string, passcode: string) => void;
}

export function AuthPortal({
  theme,
  locale,
  initialTab = 'login',
  externalError,
  onChangeLocale,
  onToggleTheme,
  onBackToLanding,
  onAuthenticated,
  onJoinCode,
}: AuthPortalProps) {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [fullName, setFullName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [guestName, setGuestName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const isEn = locale === 'en';

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: User; organization: Organization }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.organization);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: User; organization: Organization }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ orgName, name: fullName, email, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.organization);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRecovery() {
    if (!email.trim()) {
      setError(
        isEn
          ? 'Enter your email above to request password recovery.'
          : 'Escribe tu correo en el campo superior para solicitar recuperación.',
      );
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/recovery', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setRecoveryNotice(res.message);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleGoogleAuth() {
    setLoading(true);
    setError(null);
    setRecoveryNotice(null);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      setAuthToken(null);
      const res = await apiFetch<{ user: User; organization: Organization }>('/api/auth/google', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          orgName: tab === 'register' && orgName.trim() ? orgName.trim() : undefined,
        }),
      });
      onAuthenticated(res.user, res.organization);
    } catch (err: any) {
      const code = err?.code as string | undefined;
      if (code === 'auth/popup-closed-by-user') {
        setError(isEn ? 'Google sign-in window was closed before completing.' : 'Cerraste la ventana de Google antes de completar el acceso.');
      } else if (code === 'auth/popup-blocked') {
        setError(isEn ? 'Popup blocked by browser. Allow popups for this site and try again.' : 'Tu navegador bloqueó la ventana emergente de Google. Habilítala e inténtalo de nuevo.');
      } else {
        await logOut().catch(() => {});
        setError(err?.message || (isEn ? 'Could not sign in with Google.' : 'No se pudo iniciar sesión con Google.'));
      }
    } finally {
      setLoading(false);
    }
  }

  function handleGuestSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!roomCode.trim() || guestName.trim().length < 2 || passcode.trim().length < 4) {
      setError(
        isEn
          ? 'Enter a valid room code, your name (min 2 chars), and the room passcode (min 4 chars).'
          : 'Ingresa el código de sala, tu nombre (mín. 2 caracteres) y la clave de sala obligatoria (mín. 4 caracteres).',
      );
      return;
    }
    setError(null);
    onJoinCode(roomCode.trim().toUpperCase(), guestName.trim(), passcode.trim());
  }

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 text-sm text-ink dark:text-white placeholder:text-muted dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-brand/35 focus:border-brand transition-colors';

  return (
    <div className="min-h-screen bg-canvas dark:bg-night text-ink dark:text-slate-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Agency Visual Showcase (Desktop) */}
      <aside className="hidden lg:flex lg:col-span-6 bg-night text-white border-r border-night-line p-10 xl:p-14 flex-col justify-between relative overflow-hidden">
        <div className="relative z-10 flex items-center justify-between gap-4">
          <OdiseaLogo size="sm" surface="dark" />

          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isEn ? 'Back to website' : 'Volver al sitio'}</span>
            </button>
          )}
        </div>

        <div className="relative z-10 space-y-6 my-auto py-8">
          <div className="space-y-3 max-w-lg">
            <h2 className="font-display text-3xl xl:text-4xl font-bold leading-tight text-white [text-wrap:balance]">
              {isEn
                ? 'Manage live rooms, classrooms, and embeddable video APIs.'
                : 'Centraliza tus salas en vivo, aulas virtuales y API embebible.'}
            </h2>
          </div>

          {/* Architectural Product Frame Mockup */}
          <div className="rounded-xl border border-night-line bg-night-1 overflow-hidden">
            <div className="relative aspect-[16/9] bg-gradient-to-br from-night to-[#0a224d]">
              <img
                src={heroStudio} decoding="async"
                alt={isEn ? 'Odisea Live meeting room showcase' : 'Vista previa del estudio Odisea Live'}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <ul className="space-y-2.5 text-xs text-slate-300 pt-1">
            <li className="flex items-center gap-2.5">
              <Check className="w-4 h-4 text-brand-sky shrink-0" />
              <span>{isEn ? 'Strict tenant isolation per organization' : 'Aislamiento estricto de datos por organización'}</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Check className="w-4 h-4 text-brand-sky shrink-0" />
              <span>{isEn ? 'Native Moodle, Canvas, and Android SDK support' : 'Incrustación directa en Moodle, Canvas y Android'}</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          OdiseaCloud <span aria-hidden="true">·</span> Lima, Perú
        </div>
      </aside>

      {/* Right Authentication Console */}
      <div className="lg:col-span-6 flex flex-col min-h-screen">
        <header className="px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3 sm:gap-4 border-b border-line dark:border-night-line lg:border-b-0">
          <div className="flex items-center gap-3">
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="lg:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-slate-200 hover:text-brand cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isEn ? 'Home' : 'Inicio'}</span>
              </button>
            )}
            <span className="lg:hidden inline-flex items-center">
              <OdiseaLogo size="sm" surface="adaptive" />
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <select
              aria-label="Idioma de interfaz"
              value={locale}
              onChange={(e) => onChangeLocale(e.target.value as Locale)}
              className="px-2.5 py-1.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-3 text-ink dark:text-slate-100 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-brand/35 cursor-pointer"
            >
              <option value="es">ES</option>
              <option value="en">EN</option>
            </select>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'}
              className="p-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-3 text-ink dark:text-slate-200 hover:text-brand dark:hover:text-brand-sky transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-12">
          <div className="w-full max-w-[440px] space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white tracking-tight">
                {isEn ? 'Sign in to ' : 'Accede a '}
                <span className="text-brand dark:text-brand-sky">Odisea Live</span>
              </h1>
              <p className="text-xs sm:text-sm text-body dark:text-slate-300">
                {isEn
                  ? 'Sign in to your organization, create an account, or join a room with a code.'
                  : 'Inicia sesión en tu organización, crea una cuenta o únete a una sala con código.'}
              </p>
            </div>

            <section className="bg-white dark:bg-night-2 border border-line dark:border-night-line rounded-xl p-5 sm:p-7 shadow-sm space-y-5">
              {/* Segmented Mode Tabs */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-canvas dark:bg-night-1 border border-line dark:border-night-line rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError(null);
                    setRecoveryNotice(null);
                  }}
                  className={`py-2 px-2 text-[12px] sm:text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                    tab === 'login'
                      ? 'bg-white dark:bg-night-3 text-ink dark:text-white shadow-sm'
                      : 'text-body dark:text-slate-300 hover:text-ink dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Sign in' : 'Iniciar sesión'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('guest');
                    setError(null);
                    setRecoveryNotice(null);
                  }}
                  className={`py-2 px-2 text-[12px] sm:text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                    tab === 'guest'
                      ? 'bg-white dark:bg-night-3 text-ink dark:text-white shadow-sm'
                      : 'text-body dark:text-slate-300 hover:text-ink dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Join room' : 'Unirse a sala'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('register');
                    setError(null);
                    setRecoveryNotice(null);
                  }}
                  className={`py-2 px-2 text-[12px] sm:text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                    tab === 'register'
                      ? 'bg-white dark:bg-night-3 text-ink dark:text-white shadow-sm'
                      : 'text-body dark:text-slate-300 hover:text-ink dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Create account' : 'Crear cuenta'}
                </button>
              </div>

              {(error || externalError) && (
                <div
                  role="alert"
                  className="p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300 text-xs"
                >
                  {error || externalError}
                </div>
              )}

              {recoveryNotice && (
                <div className="p-3 rounded-lg border border-brand/35 bg-brand-soft dark:bg-brand/15 text-brand dark:text-brand-sky text-xs">
                  {recoveryNotice}
                </div>
              )}

              {(tab === 'login' || tab === 'register') && (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleAuth}
                    className="w-full py-2.5 px-4 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-1 hover:bg-canvas dark:hover:bg-night-3 text-ink dark:text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2.5 shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>
                      {tab === 'register'
                        ? isEn
                          ? 'Sign up with Google'
                          : 'Crear cuenta con Google'
                        : isEn
                          ? 'Continue with Google'
                          : 'Continuar con Google'}
                    </span>
                  </button>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-line dark:border-night-line" />
                    <span className="shrink-0 mx-3 text-[12px] font-medium text-muted dark:text-slate-400">
                      {isEn ? 'or with email' : 'o con correo electrónico'}
                    </span>
                    <div className="flex-grow border-t border-line dark:border-night-line" />
                  </div>
                </div>
              )}

              {tab === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Organization email' : 'Correo electrónico'}
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nombre@empresa.com"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="login-pass" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Password' : 'Contraseña'}
                    </label>
                    <PasswordInput
                      id="login-pass"
                      isEn={isEn}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <button
                      type="button"
                      onClick={handleRecovery}
                      className="font-medium text-brand dark:text-brand-sky hover:underline cursor-pointer"
                    >
                      {isEn ? 'Forgot password?' : '¿Olvidaste tu contraseña?'}
                    </button>
                    <span className="text-muted dark:text-slate-400 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-brand dark:text-brand-sky" /> SSO &amp; 2FA
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <span>{loading ? (isEn ? 'Signing in...' : 'Ingresando...') : isEn ? 'Sign in' : 'Iniciar sesión'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {tab === 'guest' && (
                <form onSubmit={handleGuestSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="guest-code" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Room code' : 'Código de sala'}
                    </label>
                    <input
                      id="guest-code"
                      type="text"
                      required
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value)}
                      placeholder="Ej. ODI-A1B2-345"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>
                  <div>
                    <label htmlFor="guest-name" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Display name' : 'Nombre visible en sala'}
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder={isEn ? 'Your full name' : 'Tu nombre completo'}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="guest-pass" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Room passcode' : 'Clave de sala'}
                    </label>
                    <PasswordInput
                      id="guest-pass"
                      isEn={isEn}
                      required
                      minLength={4}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder={isEn ? 'Enter the room passcode' : 'Ingresa la clave de acceso'}
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-3 px-5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <span>{isEn ? 'Check audio/video and join' : 'Continuar a la sala'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {tab === 'register' && (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <label htmlFor="reg-org" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Organization name' : 'Nombre de la organización'}
                    </label>
                    <input
                      id="reg-org"
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder={isEn ? 'Company or institution' : 'Empresa o institución'}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Full name' : 'Nombre completo'}
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={isEn ? 'Owner name' : 'Nombre del propietario'}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Email' : 'Correo electrónico'}
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nombre@empresa.com"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-pass" className="block text-xs font-semibold text-ink dark:text-slate-200 mb-1.5">
                      {isEn ? 'Password (min 8 chars)' : 'Contraseña (mín. 8 caracteres)'}
                    </label>
                    <PasswordInput
                      id="reg-pass"
                      isEn={isEn}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <span>{loading ? (isEn ? 'Creating...' : 'Creando...') : isEn ? 'Create organization' : 'Crear organización'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
