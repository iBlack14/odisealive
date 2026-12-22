import React, { useState } from 'react';
import { ExternalLink, Menu, Moon, Sun, X } from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { OdiseaLogo } from '../OdiseaLogo';
import { PWAInstallButton } from '../PWAInstallButton';
import type { DocTopic, PublicPageId } from './types';

interface PublicShellProps {
  activePage: PublicPageId;
  theme: 'dark' | 'light';
  locale: Locale;
  onNavigate: (page: PublicPageId, docTopic?: DocTopic) => void;
  onChangeLocale: (locale: Locale) => void;
  onToggleTheme: () => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  children: React.ReactNode;
}

export function PublicShell({
  activePage,
  theme,
  locale,
  onNavigate,
  onChangeLocale,
  onToggleTheme,
  onOpenAuth,
  children,
}: PublicShellProps) {
  const isEn = locale === 'en';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: PublicPageId; label: string }> = [
    { id: 'capacidades', label: isEn ? 'Capabilities' : 'Capacidades' },
    { id: 'integraciones', label: isEn ? 'Integrations' : 'Integraciones' },
    { id: 'android', label: 'Android' },
    { id: 'planes', label: isEn ? 'Plans' : 'Planes' },
    { id: 'docs', label: 'Docs' },
  ];

  function handleNav(page: PublicPageId, topic?: DocTopic) {
    setMobileMenuOpen(false);
    onNavigate(page, topic);
  }

  return (
    <div className="min-h-screen bg-canvas dark:bg-night text-ink dark:text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 dark:bg-night/95 backdrop-blur-md border-b border-line dark:border-night-line text-ink dark:text-white">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3 lg:gap-8">
          <button
            type="button"
            onClick={() => handleNav('home')}
            aria-label="Odisea Live"
            className="inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
          >
            <OdiseaLogo size="md" surface="adaptive" />
          </button>

          <nav
            aria-label={isEn ? 'Primary navigation' : 'Navegación principal'}
            className="hidden lg:flex items-center gap-1 text-sm font-medium text-body dark:text-slate-300"
          >
            {navItems.map((item) => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleNav(item.id)}
                  className={`px-3 py-2 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-brand dark:text-brand-sky bg-brand-soft dark:bg-night-3'
                      : 'hover:text-ink dark:hover:text-white hover:bg-canvas dark:hover:bg-night-2'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold text-ink dark:text-slate-100 hover:bg-canvas dark:hover:bg-night-2 transition-colors whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Sign in' : 'Iniciar sesión'}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="hidden sm:inline-flex px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Create organization' : 'Crear organización'}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 rounded-lg border border-line dark:border-night-line-strong text-ink dark:text-white cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-line dark:border-night-line bg-white dark:bg-night-1 px-4 sm:px-6 py-4 space-y-2 shadow-lg">
            {[
              { id: 'home' as const, label: isEn ? 'Home' : 'Inicio' },
              ...navItems,
              { id: 'seguridad' as const, label: isEn ? 'Security' : 'Seguridad' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`block w-full text-left px-3 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                  activePage === item.id
                    ? 'bg-brand-soft dark:bg-night-3 text-brand dark:text-brand-sky font-semibold'
                    : 'text-body dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-line dark:border-night-line">
              <PWAInstallButton compact />
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* PRO AGENCY FOOTER */}
      <footer className="bg-night text-slate-300 border-t border-night-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 sm:gap-10">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-4">
            <button
              type="button"
              onClick={() => handleNav('home')}
              className="inline-flex cursor-pointer"
              aria-label="Odisea Live"
            >
              <OdiseaLogo size="md" surface="dark" />
            </button>
            <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
              {isEn
                ? 'Enterprise video rooms, live virtual classrooms, Android companion, and embeddable SDK engineered by OdiseaCloud.'
                : 'Plataforma de videoconferencia, aulas virtuales LTI 1.3, app Android y SDK embebible desarrollada por OdiseaCloud para Latinoamérica.'}
            </p>
            <p className="text-xs font-medium text-brand-sky">
              OdiseaCloud <span aria-hidden="true">·</span> Lima, Perú
            </p>
          </div>

          {/* Product Column */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="font-display text-xs font-bold text-white">
              {isEn ? 'Product' : 'Producto'}
            </h3>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button type="button" onClick={() => handleNav('home')} className="hover:text-white transition-colors cursor-pointer">
                  {isEn ? 'Overview' : 'Inicio'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('capacidades')} className="hover:text-white transition-colors cursor-pointer">
                  {isEn ? 'Capabilities' : 'Capacidades'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('integraciones')} className="hover:text-white transition-colors cursor-pointer">
                  {isEn ? 'WordPress & integrations' : 'WordPress e integraciones'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('android')} className="hover:text-white transition-colors cursor-pointer">
                  {isEn ? 'Android App' : 'App Android'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('planes')} className="hover:text-white transition-colors cursor-pointer">
                  {isEn ? 'Pricing' : 'Planes'}
                </button>
              </li>
            </ul>
          </div>

          {/* Documentation & API Column */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-display text-xs font-bold text-white">
              {isEn ? 'Documentation & API' : 'Documentación y API'}
            </h3>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button type="button" onClick={() => handleNav('docs', 'quickstart')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'Quickstart guide' : 'Guía rápida de inicio'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('docs', 'wordpress')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'WordPress plugin' : 'Plugin para WordPress'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('docs', 'embed')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'Web Embed SDK' : 'SDK Web embebible'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('docs', 'api')} className="hover:text-white transition-colors text-left cursor-pointer">
                  REST API v1
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('docs', 'lti')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'Moodle, Canvas & other LMS' : 'Moodle, Canvas y otros LMS'}
                </button>
              </li>
              <li>
                <a
                  href="/api/v1/openapi.json"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-brand-sky hover:text-white transition-colors"
                >
                  <span>OpenAPI 3.1 (.json)</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </li>
            </ul>
          </div>

          {/* Access & Security Column */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-display text-xs font-bold text-white">
              {isEn ? 'Access & Security' : 'Acceso y Seguridad'}
            </h3>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button type="button" onClick={() => onOpenAuth('login')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'Sign in to console' : 'Iniciar sesión'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onOpenAuth('register')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'Create organization' : 'Crear organización'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onOpenAuth('guest')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'Join with room code' : 'Unirse con código'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => handleNav('seguridad')} className="hover:text-white transition-colors text-left cursor-pointer">
                  {isEn ? 'Security & tenant isolation' : 'Seguridad y privacidad'}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-night-line">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <p>
              © {new Date().getFullYear()} OdiseaCloud <span aria-hidden="true">·</span> Odisea Live
            </p>

            <div className="flex items-center gap-3">
              <select
                aria-label="Idioma de interfaz"
                value={locale}
                onChange={(e) => onChangeLocale(e.target.value as Locale)}
                className="px-2.5 py-1 rounded-lg border border-night-line-strong bg-night-3 text-xs font-medium text-slate-100 cursor-pointer"
              >
                <option value="es">ES</option>
                <option value="en">EN</option>
              </select>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'}
                className="p-1.5 rounded-lg border border-night-line-strong bg-night-3 text-slate-200 hover:text-brand-sky transition-colors cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
