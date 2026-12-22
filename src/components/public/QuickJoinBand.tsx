import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Locale } from '../../lib/i18n';

interface QuickJoinBandProps {
  locale: Locale;
  globalError?: string | null;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

export function QuickJoinBand({
  locale,
  globalError,
  onOpenAuth,
  onQuickJoin,
}: QuickJoinBandProps) {
  const isEn = locale === 'en';
  const [quickCode, setQuickCode] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickPasscode, setQuickPasscode] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  function handleQuickJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickCode.trim() || quickName.trim().length < 2 || quickPasscode.trim().length < 4) {
      setQuickError(
        isEn
          ? 'Enter the room code, your name (min 2 chars), and the room passcode (min 4 chars).'
          : 'Ingresa el código, tu nombre (mín. 2 caracteres) y la clave de sala obligatoria (mín. 4 caracteres).',
      );
      return;
    }
    setQuickError(null);
    onQuickJoin(quickCode.trim().toUpperCase(), quickName.trim(), quickPasscode.trim());
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 sm:pb-16 lg:pb-20">
      <div className="rounded-xl bg-night text-white border border-night-line p-5 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
        <div className="lg:col-span-6 space-y-3">
          <h2 className="font-display text-2xl sm:text-3xl font-bold [text-wrap:balance]">
            {isEn ? 'Already have a room code?' : '¿Ya recibiste un código de sala?'}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed max-w-md">
            {isEn
              ? 'Enter your invitation code and passcode to check audio and camera before joining, or sign in to your organization.'
              : 'Ingresa el código y la clave compartida por el anfitrión para probar tu cámara y micrófono antes de entrar.'}
          </p>
          <div className="pt-1 flex flex-wrap gap-4 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-brand-sky hover:underline underline-offset-4 cursor-pointer"
            >
              {isEn ? 'Sign in to workspace' : 'Ir a iniciar sesión'}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="text-slate-300 hover:text-white hover:underline underline-offset-4 cursor-pointer"
            >
              {isEn ? 'Register organization' : 'Crear organización'}
            </button>
          </div>
        </div>

        <form onSubmit={handleQuickJoinSubmit} className="lg:col-span-6 space-y-4">
          {(quickError || globalError) && (
            <div role="alert" className="p-2.5 rounded-lg bg-red-500/20 border border-red-400/40 text-xs text-red-200">
              {quickError || globalError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="landing-room-code" className="block text-xs font-medium text-slate-300 mb-1.5">
                {isEn ? 'Room code' : 'Código de sala'}
              </label>
              <input
                id="landing-room-code"
                type="text"
                required
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                placeholder={"ODI-4F9A-120"}
                className="w-full px-3.5 py-2.5 rounded-lg border border-night-line-strong bg-night-3 text-sm text-white placeholder:text-slate-400 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-brand-sky/40"
              />
            </div>
            <div>
              <label htmlFor="landing-guest-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                {isEn ? 'Your name' : 'Tu nombre'}
              </label>
              <input
                id="landing-guest-name"
                type="text"
                required
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder={isEn ? 'As others will see it' : 'Como te verán los demás'}
                className="w-full px-3.5 py-2.5 rounded-lg border border-night-line-strong bg-night-3 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-sky/40"
              />
            </div>
            <div>
              <label htmlFor="landing-room-passcode" className="block text-xs font-medium text-slate-300 mb-1.5">
                {isEn ? 'Room passcode' : 'Clave de sala'}
              </label>
              <input
                id="landing-room-passcode"
                type="password"
                required
                minLength={4}
                value={quickPasscode}
                onChange={(e) => setQuickPasscode(e.target.value)}
                placeholder={isEn ? 'At least 4 characters' : 'Mínimo 4 caracteres'}
                className="w-full px-3.5 py-2.5 rounded-lg border border-night-line-strong bg-night-3 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-sky/40"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{isEn ? 'Join room' : 'Entrar a la sala'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
