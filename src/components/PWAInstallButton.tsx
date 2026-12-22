import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-2 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3.5 py-2 text-xs' : 'px-5 py-2.5 text-xs sm:text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar App en Android</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuideModal(true)}
        className={`inline-flex items-center gap-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 hover:border-brand text-ink dark:text-slate-100 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3.5 py-2 text-xs' : 'px-5 py-2.5 text-xs sm:text-sm'
        }`}
      >
        <Smartphone className="w-4 h-4 text-brand dark:text-brand-sky shrink-0" />
        <span>{isIOS ? 'Instalar en iPhone / iPad' : 'Instalar App Móvil'}</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/70 backdrop-blur-sm p-4">
          <div className="absolute inset-0" aria-hidden="true" onClick={() => setShowGuideModal(false)} />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-md rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-1 p-6 space-y-4 shadow-2xl text-ink dark:text-slate-100"
          >
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-lg font-bold text-ink dark:text-white">
                {isIOS ? 'Instalar Odisea Live en iOS' : 'Instalar Odisea Live en Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Cerrar"
                className="p-1.5 rounded-lg border border-line dark:border-night-line-strong cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="list-decimal pl-5 space-y-2 text-sm text-body dark:text-slate-300">
                <li>Abre esta URL en <strong>Safari</strong> desde tu iPhone o iPad.</li>
                <li>Toca el botón <strong>Compartir</strong> en la barra inferior.</li>
                <li>Elige <strong>Agregar a inicio</strong> y confirma.</li>
              </ol>
            ) : (
              <ol className="list-decimal pl-5 space-y-2 text-sm text-body dark:text-slate-300">
                <li>Abre esta dirección en <strong>Google Chrome</strong> desde tu teléfono Android.</li>
                <li>Toca el menú <strong>(⋮)</strong> arriba a la derecha y selecciona <strong>Instalar aplicación</strong>.</li>
                <li>Se instalará con el ícono de Odisea Live en pantalla completa, lista para probar todo el diseño móvil.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
