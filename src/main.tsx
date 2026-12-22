import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado al iniciar la aplicación.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Odisea Live render error:', error);
  }

  async handleResetAndReload() {
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cleanup failures
    }
    window.location.reload();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-night text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-night-line bg-night-2 p-6 space-y-4 shadow-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-sky">Odisea Live</p>
            <h1 className="text-xl font-bold">No se pudo renderizar la vista</h1>
            <p className="text-xs text-slate-300 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => void this.handleResetAndReload()}
              className="w-full py-2.5 px-4 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold cursor-pointer"
            >
              Limpiar caché y recargar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const isAndroidBundled =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'appassets.androidplatform.net' || 'OdiseaAndroid' in window);

if (!isAndroidBundled) {
  try {
    registerSW({
      immediate: true,
      onRegisterError(err) {
        console.warn('Service worker registration skipped:', err);
      },
    });
  } catch {
    // Ignore SW failures in restricted WebViews
  }
}

// Tras un despliegue, una pestaña abierta puede pedir un fragmento que ya no existe:
// recarga una sola vez para tomar la versión nueva.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('odisea-chunk-reload') || 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem('odisea-chunk-reload', String(Date.now()));
    event.preventDefault();
    window.location.reload();
  } catch {
    // Sin sessionStorage: deja que lo gestione AppErrorBoundary
  }
});

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
