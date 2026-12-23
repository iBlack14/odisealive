import React, { useCallback, useEffect, useState } from 'react';
import {
  Code2,
  CreditCard,
  Film,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  Video,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import { auth, logOut } from './lib/firebase';
import { t, type Locale } from './lib/i18n';
import { canManageOrg, parseDirectJoinLocation } from './shared/rules';
import type {
  AttendanceRecord,
  Organization,
  RecordingItem,
  Room,
  User,
} from './shared/types';
import type { AuthTab } from './components/AuthPortal';
import { LandingPage } from './components/LandingPage';
import { OdiseaLogo } from './components/OdiseaLogo';
import { RoomsDashboard, type RoomWithLive } from './components/RoomsDashboard';
import type { PreJoinConfig } from './components/PreJoinLobby';
import { PWAInstallButton } from './components/PWAInstallButton';
import { lazyView } from './lib/lazyView';

const loadMeetingRoom = () => import('./components/MeetingRoom').then((m) => m.MeetingRoom);
const AuthPortal = lazyView(() => import('./components/AuthPortal').then((m) => m.AuthPortal));
const PreJoinLobby = lazyView(() => import('./components/PreJoinLobby').then((m) => m.PreJoinLobby));
const MeetingRoom = lazyView(loadMeetingRoom);
const RecordingsView = lazyView(() => import('./components/RecordingsView').then((m) => m.RecordingsView));
const AdminAnalyticsView = lazyView(() => import('./components/AdminAnalyticsView').then((m) => m.AdminAnalyticsView));
const BillingWhiteLabelView = lazyView(() => import('./components/BillingWhiteLabelView').then((m) => m.BillingWhiteLabelView));
const DeveloperEmbedView = lazyView(() => import('./components/DeveloperEmbedView').then((m) => m.DeveloperEmbedView));
const EmbedRoom = lazyView(() => import('./components/EmbedRoom').then((m) => m.EmbedRoom));
const PublicInviteView = lazyView(() => import('./components/PublicInviteView').then((m) => m.PublicInviteView));

const THEME_KEY = 'odisea-theme';

function readStoredTheme(): 'dark' | 'light' {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

type AppNavSection = 'rooms' | 'recordings' | 'admin' | 'billing' | 'developers';

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(readStoredTheme);
  const [locale, setLocale] = useState<Locale>('es');

  const [user, setUser] = useState<User | null>(null);
  const [org, setOrg] = useState<Organization | null>(null);
  const [section, setSection] = useState<AppNavSection>(() =>
    window.location.pathname.startsWith('/docs') ? 'developers' : 'rooms',
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showAuth, setShowAuth] = useState<boolean>(() => {
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    return path === '/login' || path === '/register' || params.has('auth');
  });
  const [authTab, setAuthTab] = useState<AuthTab>(() => {
    const path = window.location.pathname;
    const authParam = new URLSearchParams(window.location.search).get('auth');
    if (path === '/register' || authParam === 'register') return 'register';
    if (authParam === 'guest') return 'guest';
    return 'login';
  });

  // Workspace data
  const [rooms, setRooms] = useState<RoomWithLive[]>([]);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [adminOverview, setAdminOverview] = useState<any>(null);
  const [orgUsers, setOrgUsers] = useState<User[]>([]);
  const [billingData, setBillingData] = useState<any>(null);

  // Active meeting / pre-join / invite routing state
  const [initialDirectJoin] = useState(() =>
    parseDirectJoinLocation(window.location.pathname, window.location.search),
  );
  const [inviteCode, setInviteCode] = useState<string | null>(() =>
    initialDirectJoin.directInviteToken ? null : initialDirectJoin.roomCode,
  );
  const [resolvingDirectInvite, setResolvingDirectInvite] = useState<boolean>(
    Boolean(initialDirectJoin.roomCode && initialDirectJoin.directInviteToken),
  );
  const [preJoinTarget, setPreJoinTarget] = useState<{
    room: Room;
    org: Organization;
    guestName: string;
    passcode?: string;
    inviteToken?: string | null;
    hostPasscodeHint?: string | null;
    directInviteToken?: string | null;
  } | null>(null);
  const [activeMeeting, setActiveMeeting] = useState<{
    room: Room;
    org: Organization;
    joinToken: string;
    preJoin: PreJoinConfig;
    stream: MediaStream | null;
    directInviteToken?: string | null;
  } | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Almacenamiento no disponible (iframe o modo privado)
    }
  }, [theme]);

  // Precarga la sala mientras el usuario prueba cámara y micrófono
  useEffect(() => {
    if (preJoinTarget) void loadMeetingRoom().catch(() => {});
  }, [preJoinTarget]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === 'Escape') setMobileSidebarOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen]);

  // Restore Firebase Google Auth session from PostgreSQL on load
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser || getAuthToken()) return;
      try {
        const res = await apiFetch<{ user: User; organization: Organization }>('/api/auth/me');
        setUser(res.user);
        setOrg(res.organization);
      } catch {
        // Ignore stale or invalid session; user stays on landing/auth
      }
    });
    return () => unsubscribe();
  }, []);

  // Auto-open signed direct invite links directly into PreJoinLobby without landing/passcode gates
  useEffect(() => {
    if (!initialDirectJoin.roomCode || !initialDirectJoin.directInviteToken) return;
    let cancelled = false;
    (async () => {
      const ok = await openPreJoin(
        initialDirectJoin.roomCode!,
        '',
        undefined,
        undefined,
        initialDirectJoin.directInviteToken,
      );
      if (!cancelled) {
        if (!ok) {
          setInviteCode(initialDirectJoin.roomCode);
        }
        setResolvingDirectInvite(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialDirectJoin]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const [rRes, recRes, attRes, admRes, usrRes, bilRes] = await Promise.all([
        apiFetch<{ rooms: RoomWithLive[] }>('/api/rooms'),
        apiFetch<{ recordings: RecordingItem[] }>('/api/recordings'),
        apiFetch<{ attendance: AttendanceRecord[] }>('/api/attendance'),
        apiFetch('/api/admin/overview'),
        apiFetch<{ users: User[] }>('/api/org/users'),
        apiFetch('/api/billing'),
      ]);
      setRooms(rRes.rooms);
      setRecordings(recRes.recordings);
      setAttendance(attRes.attendance);
      setAdminOverview(admRes);
      setOrgUsers(usrRes.users);
      setBillingData(bilRes);
    } catch (err: any) {
      setGlobalError(err.message);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  // Handle direct /embed/:code route immediately without workspace chrome
  if (window.location.pathname.startsWith('/embed/')) {
    const code = decodeURIComponent(window.location.pathname.replace('/embed/', '').split('/')[0]);
    return <EmbedRoom roomCode={code} />;
  }

  async function openPreJoin(
    code: string,
    fallbackName?: string,
    passcode?: string,
    hostPasscodeHint?: string,
    inviteToken?: string | null,
  ): Promise<boolean> {
    setGlobalError(null);
    try {
      const info = await apiFetch<{ room: Room; organization: Organization }>(
        `/api/public/rooms/${encodeURIComponent(code)}`,
      );
      const isOrgHost = Boolean(
        user && user.orgId === info.room.orgId && ['owner', 'admin', 'host'].includes(user.role),
      );
      if (!isOrgHost) {
        await apiFetch(`/api/public/rooms/${encodeURIComponent(info.room.code)}/verify-passcode`, {
          method: 'POST',
          body: JSON.stringify({
            passcode: passcode || '',
            inviteToken: inviteToken || undefined,
          }),
        });
      }
      setInviteCode(null);
      setPreJoinTarget({
        room: info.room,
        org: info.organization,
        guestName: fallbackName || user?.name || '',
        passcode,
        inviteToken: inviteToken || null,
        hostPasscodeHint: hostPasscodeHint || null,
        directInviteToken: inviteToken || null,
      });
      return true;
    } catch (err: any) {
      setGlobalError(err.message);
      return false;
    }
  }

  async function handleEnterMeeting(config: PreJoinConfig, localStream: MediaStream | null) {
    if (!preJoinTarget) return;
    try {
      const res = await apiFetch<{ joinToken: string; room: Room; organization: Organization }>(
        `/api/rooms/${encodeURIComponent(preJoinTarget.room.code)}/join-token`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: config.displayName,
            passcode: preJoinTarget.passcode,
            inviteToken: preJoinTarget.inviteToken || undefined,
          }),
        },
      );
      setActiveMeeting({
        room: res.room,
        org: res.organization,
        joinToken: res.joinToken,
        preJoin: config,
        stream: localStream,
        directInviteToken: preJoinTarget.directInviteToken || preJoinTarget.inviteToken || null,
      });
      setPreJoinTarget(null);
    } catch (err: any) {
      setGlobalError(err.message);
    }
  }

  if (activeMeeting) {
    return (
      <MeetingRoom
        room={activeMeeting.room}
        org={activeMeeting.org}
        joinToken={activeMeeting.joinToken}
        preJoin={activeMeeting.preJoin}
        initialStream={activeMeeting.stream}
        directInviteToken={activeMeeting.directInviteToken}
        onLeave={() => {
          setActiveMeeting(null);
          if (user) loadWorkspaceData();
        }}
      />
    );
  }

  if (resolvingDirectInvite) {
    return (
      <div className="min-h-screen bg-canvas text-ink dark:bg-night dark:text-slate-100 flex flex-col items-center justify-center p-6 gap-4">
        <OdiseaLogo size="md" />
        <p className="text-sm font-medium text-body dark:text-slate-300">
          Preparando acceso directo a tu sala...
        </p>
      </div>
    );
  }

  if (preJoinTarget) {
    return (
      <PreJoinLobby
        room={preJoinTarget.room}
        org={preJoinTarget.org}
        initialName={preJoinTarget.guestName}
        hostPasscodeHint={preJoinTarget.hostPasscodeHint}
        directInviteToken={preJoinTarget.directInviteToken}
        joinError={globalError}
        onBack={() => {
          setGlobalError(null);
          setPreJoinTarget(null);
          if (window.location.search.includes('join=') || window.location.pathname.startsWith('/invite/')) {
            window.history.replaceState({}, '', '/');
          }
        }}
        onEnterRoom={handleEnterMeeting}
      />
    );
  }

  if (inviteCode) {
    return (
      <PublicInviteView
        roomCode={inviteCode}
        externalError={globalError}
        onBack={() => {
          setGlobalError(null);
          setInviteCode(null);
          window.history.replaceState({}, '', '/');
        }}
        onProceedToJoin={(code, name, pass) => openPreJoin(code, name, pass)}
      />
    );
  }

  if (!user || !org) {
    if (!showAuth) {
      return (
        <LandingPage
          theme={theme}
          locale={locale}
          globalError={globalError}
          onChangeLocale={setLocale}
          onToggleTheme={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
          onOpenAuth={(tab) => {
            if (['/docs', '/integraciones'].includes(window.location.pathname)) setSection('developers');
            setGlobalError(null);
            setAuthTab(tab);
            setShowAuth(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onQuickJoin={(code, name, pass) => openPreJoin(code, name, pass)}
        />
      );
    }

    return (
      <AuthPortal
        theme={theme}
        locale={locale}
        initialTab={authTab}
        externalError={globalError}
        onChangeLocale={setLocale}
        onToggleTheme={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
        onBackToLanding={() => {
          setGlobalError(null);
          setShowAuth(false);
          if (window.location.pathname === '/login' || window.location.pathname === '/register') {
            window.history.replaceState({}, '', '/');
          }
        }}
        onAuthenticated={(u, o) => {
          setGlobalError(null);
          setUser(u);
          setOrg(o);
        }}
        onJoinCode={(code, name, pass) => openPreJoin(code, name, pass)}
      />
    );
  }

  const navItems: Array<{ id: AppNavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'rooms', label: t(locale, 'navRooms'), icon: Video },
    { id: 'recordings', label: t(locale, 'navRecordings'), icon: Film },
    { id: 'admin', label: t(locale, 'navAdmin'), icon: ShieldCheck },
    { id: 'billing', label: t(locale, 'navBilling'), icon: CreditCard },
    { id: 'developers', label: t(locale, 'navDevelopers'), icon: Code2 },
  ];

  const brandDisplay = org.hideOdiseaBrand ? org.name : t(locale, 'brand');

  function handleLogout() {
    setMobileSidebarOpen(false);
    setAuthToken(null);
    setUser(null);
    setOrg(null);
    void logOut().catch(() => {});
  }

  return (
    <div className="min-h-screen bg-canvas text-ink dark:bg-night dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Mobile / Tablet Drawer Backdrop */}
      {mobileSidebarOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-night/60 backdrop-blur-[2px] lg:hidden"
        />
      )}

      {/* OdiseaCloud Deep Navy Workspace Sidebar (Slide-over drawer < lg, sticky sidebar lg+) */}
      <aside
        aria-label="Menú del espacio de trabajo"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] lg:static lg:z-auto lg:w-64 lg:sticky lg:top-0 lg:h-screen border-r border-night-line bg-night text-white flex flex-col justify-between shrink-0 transition-transform duration-200 ease-out ${
          mobileSidebarOpen
            ? 'translate-x-0 visible pointer-events-auto shadow-2xl'
            : '-translate-x-full invisible pointer-events-none lg:translate-x-0 lg:visible lg:pointer-events-auto'
        }`}
      >
        <div className="p-4 lg:p-5 space-y-5 lg:space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            {org.hideOdiseaBrand ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-sky to-brand flex items-center justify-center shrink-0">
                  <Video className="w-4 h-4 text-white" />
                </span>
                <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap truncate">
                  {brandDisplay}
                </span>
              </div>
            ) : (
              <OdiseaLogo size="sm" surface="dark" />
            )}

            <button
              type="button"
              aria-label="Cerrar menú lateral"
              onClick={() => setMobileSidebarOpen(false)}
              className="lg:hidden p-2 rounded-lg border border-night-line-strong bg-night-3 text-slate-200 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav aria-label="Navegación principal" className="flex flex-col items-stretch gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileSidebarOpen(false);
                  }}
                  className={`flex items-center justify-start gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-night-3 text-white'
                      : 'text-slate-300 hover:bg-night-2 hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-brand-sky' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account Summary Footer */}
        <div className="p-4 border-t border-night-line space-y-3 shrink-0">
          <div className="flex items-center gap-3">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-night-line-strong shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-brand/25 border border-brand-sky/40 text-brand-sky flex items-center justify-center font-bold text-xs shrink-0">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.name}</p>
              <p className="text-[12px] text-slate-400 truncate">{org.name}</p>
            </div>
          </div>

          <div className="w-full">
            <PWAInstallButton compact />
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg border border-night-line-strong bg-night-2 text-xs font-medium text-slate-200 hover:bg-night-3 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual Workspace Header */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 px-3 sm:px-6 border-b border-line dark:border-night-line bg-white/95 dark:bg-night-1/95 backdrop-blur-sm flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Abrir menú lateral"
              aria-expanded={mobileSidebarOpen}
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-3 text-ink dark:text-slate-100 hover:border-brand cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="text-xs text-muted dark:text-slate-400 truncate">
              <span className="hidden sm:inline">{org.name}</span>
              <span aria-hidden="true" className="hidden sm:inline mx-2">/</span>
              <span className="font-semibold text-ink dark:text-white text-sm sm:text-xs">
                {navItems.find((n) => n.id === section)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Idioma de interfaz"
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
              className="px-2.5 py-1.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-3 text-xs font-medium text-ink dark:text-slate-100 cursor-pointer"
            >
              <option value="es">ES</option>
              <option value="en">EN</option>
            </select>

            <button
              type="button"
              aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'}
              onClick={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
              className="p-2 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-3 text-ink dark:text-slate-200 hover:text-brand dark:hover:text-brand-sky cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {globalError && (
            <div role="alert" className="mb-6 p-3.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-500 flex justify-between">
              <span>{globalError}</span>
              <button type="button" onClick={() => setGlobalError(null)} className="underline cursor-pointer">
                Cerrar
              </button>
            </div>
          )}

          {section === 'rooms' && (
            <RoomsDashboard
              rooms={rooms}
              org={org}
              onRefresh={loadWorkspaceData}
              onJoinRoom={(code, hostPasscode, directToken) =>
                openPreJoin(code, undefined, undefined, hostPasscode, directToken)
              }
            />
          )}

          {section === 'recordings' && (
            <RecordingsView
              recordings={recordings}
              attendance={attendance}
              onRefresh={loadWorkspaceData}
            />
          )}

          {section === 'admin' && (
            <AdminAnalyticsView
              overview={adminOverview}
              orgUsers={orgUsers}
              onRefresh={loadWorkspaceData}
              onJoinAsModerator={(code) => openPreJoin(code)}
            />
          )}

          {section === 'billing' && (
            <BillingWhiteLabelView
              org={org}
              billing={billingData}
              onOrgUpdated={(updated) => setOrg(updated)}
              onRefresh={loadWorkspaceData}
            />
          )}

          {section === 'developers' && (
            <DeveloperEmbedView
              org={org}
              rooms={rooms}
              canManageKeys={canManageOrg(user.role)}
              onOrgUpdated={(updated) => setOrg(updated)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
