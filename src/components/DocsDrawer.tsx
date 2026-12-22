import React, { useEffect, useState } from 'react';
import { BookOpen, Check, Code2, Copy, ExternalLink, Lock, Plug, Rocket, X } from 'lucide-react';
import type { Locale } from '../lib/i18n';

export type DocTopic = 'quickstart' | 'embed' | 'api' | 'lti' | 'security';

interface DocsDrawerProps {
  open: boolean;
  initialTopic: DocTopic;
  locale: Locale;
  onClose: () => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
}

export function DocsDrawer({
  open,
  initialTopic,
  locale,
  onClose,
  onOpenAuth,
}: DocsDrawerProps) {
  const [topic, setTopic] = useState<DocTopic>(initialTopic);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const isEn = locale === 'en';

  useEffect(() => {
    setTopic(initialTopic);
  }, [initialTopic]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://live.odiseacloud.com';

  function copyBlock(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }

  const embedCode = `<div id="odisea-room" style="height: 620px;"></div>
<script src="${origin}/embed-sdk/odisea-embed.js"></script>
<script>
  const sala = new OdiseaEmbed({
    container: '#odisea-room',
    roomCode: 'TU-CODIGO-DE-SALA',
    token: 'TOKEN_FIRMADO_EN_SERVIDOR',
    layout: 'sidebar',
    accentColor: '#0866f5',
    onEvent: (evento, payload) => console.log('Odisea Live:', evento, payload)
  });
</script>`;

  const apiCode = `curl -X POST "${origin}/api/v1/rooms/TU-CODIGO/tokens" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: odl_live_tu_clave_privada" \\
  -d '{
    "participantName": "Camila Torres",
    "role": "participant"
  }'`;

  const topics: Array<{ id: DocTopic; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'quickstart', label: isEn ? 'Quickstart' : 'Inicio rápido', icon: Rocket },
    { id: 'embed', label: isEn ? 'Web Embed SDK' : 'SDK Embebible', icon: Code2 },
    { id: 'api', label: isEn ? 'REST API & WS' : 'REST API v1 y WS', icon: BookOpen },
    { id: 'lti', label: 'LTI 1.3 (LMS)', icon: Plug },
    { id: 'security', label: isEn ? 'Security' : 'Seguridad', icon: Lock },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/70 backdrop-blur-sm p-4">
      <div
        className="absolute inset-0"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="docs-modal-title"
        className="relative z-10 w-full max-w-4xl max-h-[88vh] rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-1 text-ink dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-line dark:border-night-line flex items-center justify-between gap-4 shrink-0">
          <div>
            <p className="text-xs font-semibold text-brand dark:text-brand-sky">
              Odisea Live · {isEn ? 'Documentation' : 'Documentación técnica'}
            </p>
            <h2 id="docs-modal-title" className="font-display text-lg font-bold text-ink dark:text-white">
              {isEn ? 'Developer & Platform Reference' : 'Guía de plataforma, SDK y API'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close documentation' : 'Cerrar documentación'}
            className="p-2 rounded-lg border border-line dark:border-night-line-strong text-muted dark:text-slate-300 hover:text-ink dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Topic Sidebar */}
          <nav
            aria-label={isEn ? 'Documentation sections' : 'Secciones de documentación'}
            className="md:col-span-4 border-b md:border-b-0 md:border-r border-line dark:border-night-line p-4 bg-canvas dark:bg-night flex md:flex-col gap-1.5 overflow-x-auto"
          >
            {topics.map((item) => {
              const Icon = item.icon;
              const active = topic === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTopic(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-brand text-white'
                      : 'text-body dark:text-slate-300 hover:bg-white dark:hover:bg-night-3'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content */}
          <div className="md:col-span-8 p-6 space-y-5 text-sm leading-relaxed">
            {topic === 'quickstart' && (
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-ink dark:text-white">
                  {isEn ? '01. Launch your first organization & room' : '01. Crea tu organización y primera sala'}
                </h3>
                <p className="text-body dark:text-slate-300">
                  {isEn
                    ? 'Odisea Live isolates every organization with dedicated rooms, roles, recordings, and API keys.'
                    : 'Cada organización en Odisea Live cuenta con su propio espacio aislado de salas, miembros, grabaciones, claves de API y marca.'}
                </p>
                <ol className="list-decimal pl-5 space-y-2 text-ink dark:text-slate-200">
                  <li>Registra tu organización desde <strong>Crear cuenta</strong> (quedarás asignado como Propietario).</li>
                  <li>Inicia una <strong>Sala instantánea</strong> o programa una clase/webinar con fecha y límite de asistentes.</li>
                  <li>Comparte el enlace público o el código corto (<code className="font-mono text-xs">ODI-XXXX-XXX</code>) para que ingresen sin instalar nada.</li>
                </ol>
              </div>
            )}

            {topic === 'embed' && (
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-ink dark:text-white">
                  {isEn ? '02. Embed rooms inside Moodle, Canvas, or CRMs' : '02. Incrusta salas dentro de tu web o LMS'}
                </h3>
                <p className="text-body dark:text-slate-300">
                  {isEn
                    ? 'Authorize your origin domains in the developer console, mint a short-lived embed token from your backend, and mount OdiseaEmbed.'
                    : 'Autoriza tus dominios en la consola de desarrolladores, genera un token de sesión desde tu servidor y monta el componente sin redirigir al usuario.'}
                </p>
                <div className="rounded-lg bg-night text-slate-200 border border-night-line overflow-hidden">
                  <div className="px-4 py-2 border-b border-night-line flex items-center justify-between text-xs text-slate-400">
                    <span className="font-mono">HTML / JavaScript SDK</span>
                    <button
                      type="button"
                      onClick={() => copyBlock('embed', embedCode)}
                      className="inline-flex items-center gap-1 text-brand-sky hover:text-white cursor-pointer"
                    >
                      {copiedId === 'embed' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'embed' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed">{embedCode}</pre>
                </div>
                <p className="text-xs text-muted dark:text-slate-400">
                  Diseños soportados: <code className="font-mono">full</code>, <code className="font-mono">sidebar</code>,{' '}
                  <code className="font-mono">video</code>, <code className="font-mono">chat</code>.
                </p>
              </div>
            )}

            {topic === 'api' && (
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-ink dark:text-white">
                  {isEn ? '03. REST API v1 & Real-Time WebSockets' : '03. REST API v1 y WebSockets'}
                </h3>
                <p className="text-body dark:text-slate-300">
                  Autentica las peticiones servidor-a-servidor mediante la cabecera <code className="font-mono text-xs">X-API-Key</code> o <code className="font-mono text-xs">Authorization: Bearer</code>.
                </p>
                <div className="rounded-lg bg-night text-slate-200 border border-night-line overflow-hidden">
                  <div className="px-4 py-2 border-b border-night-line flex items-center justify-between text-xs text-slate-400">
                    <span className="font-mono">POST /api/v1/rooms/:code/tokens</span>
                    <button
                      type="button"
                      onClick={() => copyBlock('api', apiCode)}
                      className="inline-flex items-center gap-1 text-brand-sky hover:text-white cursor-pointer"
                    >
                      {copiedId === 'api' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'api' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed">{apiCode}</pre>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href="/api/v1/openapi.json"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-line dark:border-night-line-strong text-xs font-semibold text-brand dark:text-brand-sky hover:bg-brand-soft dark:hover:bg-night-3"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir especificación OpenAPI 3.1 (.json)</span>
                  </a>
                </div>
              </div>
            )}

            {topic === 'lti' && (
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-ink dark:text-white">
                  04. Integración académica LTI 1.3 (Canvas y Moodle)
                </h3>
                <p className="text-body dark:text-slate-300">
                  Conecta tus cursos universitarios o escolares sin gestionar cuentas duplicadas. Al abrir la actividad desde el LMS, Odisea Live valida el lanzamiento y asigna el rol correspondiente.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-lg border border-line dark:border-night-line bg-canvas dark:bg-night space-y-1">
                    <p className="font-semibold text-ink dark:text-white">Rol Instructor / Docente</p>
                    <p className="text-muted dark:text-slate-400">Ingresa como <code className="font-mono">host</code> con control de sala, pizarra y grabación.</p>
                  </div>
                  <div className="p-4 rounded-lg border border-line dark:border-night-line bg-canvas dark:bg-night space-y-1">
                    <p className="font-semibold text-ink dark:text-white">Rol Learner / Estudiante</p>
                    <p className="text-muted dark:text-slate-400">Ingresa como <code className="font-mono">participant</code> con registro de asistencia automático.</p>
                  </div>
                </div>
              </div>
            )}

            {topic === 'security' && (
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-ink dark:text-white">
                  05. Seguridad multi-organización y privacidad
                </h3>
                <ul className="space-y-2.5 text-ink dark:text-slate-200 text-xs sm:text-sm">
                  <li>• Aislamiento estricto por organización en salas, grabaciones, asistencias y claves de API.</li>
                  <li>• Webhooks salientes firmados con <code className="font-mono text-xs">HMAC-SHA256</code> y bloqueo SSRF contra redes internas.</li>
                  <li>• Control de orígenes permitidos en iframe (<code className="font-mono text-xs">frame-ancestors</code> y validación en tiempo real).</li>
                  <li>• Registro de auditoría exportable y políticas configurables de retención de grabaciones.</li>
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Footer action */}
        <div className="px-6 py-4 border-t border-line dark:border-night-line bg-canvas dark:bg-night flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-muted dark:text-slate-400">
            {isEn
              ? 'Generate your API keys and test live endpoints inside your organization console.'
              : 'Genera tus claves de API y prueba el simulador embebido desde tu consola.'}
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAuth('register');
            }}
            className="px-5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
          >
            {isEn ? 'Create organization' : 'Crear organización'}
          </button>
        </div>
      </div>
    </div>
  );
}
