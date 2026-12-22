import React, { useEffect, useState } from 'react';
import type { Locale } from '../lib/i18n';
import { HomePage } from './public/HomePage';
import { PublicShell } from './public/PublicShell';
import { buildPublicPath, parsePublicRoute, type DocTopic, type PublicPageId } from './public/types';
import { lazyView } from '../lib/lazyView';

const AndroidPage = lazyView(() => import('./public/AndroidPage').then((m) => m.AndroidPage));
const CapabilitiesPage = lazyView(() => import('./public/CapabilitiesPage').then((m) => m.CapabilitiesPage));
const DocsPage = lazyView(() => import('./public/DocsPage').then((m) => m.DocsPage));
const IntegrationsPage = lazyView(() => import('./public/IntegrationsPage').then((m) => m.IntegrationsPage));
const PlansPage = lazyView(() => import('./public/PlansPage').then((m) => m.PlansPage));
const SecurityPage = lazyView(() => import('./public/SecurityPage').then((m) => m.SecurityPage));

interface LandingPageProps {
  theme: 'dark' | 'light';
  locale: Locale;
  globalError?: string | null;
  onChangeLocale: (locale: Locale) => void;
  onToggleTheme: () => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
  onQuickJoin: (roomCode: string, guestName: string, passcode: string) => void;
}

export function LandingPage({
  theme,
  locale,
  globalError,
  onChangeLocale,
  onToggleTheme,
  onOpenAuth,
  onQuickJoin,
}: LandingPageProps) {
  const [route, setRoute] = useState(() =>
    typeof window !== 'undefined'
      ? parsePublicRoute(window.location.pathname, window.location.search)
      : { page: 'home' as PublicPageId, docTopic: 'quickstart' as DocTopic },
  );

  useEffect(() => {
    const onPopState = () => {
      setRoute(parsePublicRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function handleNavigate(page: PublicPageId, topic?: DocTopic) {
    const nextTopic: DocTopic = topic || (page === 'docs' ? route.docTopic : 'quickstart');
    const nextPath = buildPublicPath(page, nextTopic);
    if (typeof window !== 'undefined' && window.location.pathname + window.location.search !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute({ page, docTopic: nextTopic });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <PublicShell
      activePage={route.page}
      theme={theme}
      locale={locale}
      onNavigate={handleNavigate}
      onChangeLocale={onChangeLocale}
      onToggleTheme={onToggleTheme}
      onOpenAuth={onOpenAuth}
    >
      {route.page === 'home' && (
        <HomePage
          locale={locale}
          globalError={globalError}
          onNavigate={handleNavigate}
          onOpenAuth={onOpenAuth}
          onQuickJoin={onQuickJoin}
        />
      )}

      {route.page === 'capacidades' && (
        <CapabilitiesPage
          locale={locale}
          globalError={globalError}
          onNavigate={handleNavigate}
          onOpenAuth={onOpenAuth}
          onQuickJoin={onQuickJoin}
        />
      )}

      {route.page === 'integraciones' && (
        <IntegrationsPage
          locale={locale}
          globalError={globalError}
          onNavigate={handleNavigate}
          onOpenAuth={onOpenAuth}
          onQuickJoin={onQuickJoin}
        />
      )}

      {route.page === 'android' && (
        <AndroidPage
          locale={locale}
          globalError={globalError}
          onNavigate={handleNavigate}
          onOpenAuth={onOpenAuth}
          onQuickJoin={onQuickJoin}
        />
      )}

      {route.page === 'planes' && (
        <PlansPage
          locale={locale}
          globalError={globalError}
          onNavigate={handleNavigate}
          onOpenAuth={onOpenAuth}
          onQuickJoin={onQuickJoin}
        />
      )}

      {route.page === 'docs' && (
        <DocsPage
          topic={route.docTopic}
          locale={locale}
          onSelectTopic={(t) => handleNavigate('docs', t)}
          onNavigate={handleNavigate}
          onOpenAuth={onOpenAuth}
        />
      )}

      {route.page === 'seguridad' && (
        <SecurityPage
          locale={locale}
          globalError={globalError}
          onNavigate={handleNavigate}
          onOpenAuth={onOpenAuth}
          onQuickJoin={onQuickJoin}
        />
      )}
    </PublicShell>
  );
}
