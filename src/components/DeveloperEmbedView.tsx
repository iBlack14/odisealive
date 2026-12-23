import React, { useEffect, useRef, useState } from 'react';
import { WORDPRESS_PLUGIN_URL } from './public/types';
import { BookOpen, Code2, Download, Globe, LayoutTemplate, Play, RefreshCw, Smartphone, Terminal, Webhook } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { EmbedLayout, Organization, Room, WebhookConfig, WebhookDelivery } from '../shared/types';

import { CodeBlock } from './public/CodeBlock';
import { DeveloperApiPanel } from './DeveloperApiPanel';
import { RequestExample } from './RequestExample';
import { embedSessionRequest } from '../lib/developerRequests';

interface DeveloperEmbedViewProps {
  org: Organization;
  rooms: Room[];
  canManageKeys: boolean;
  onOrgUpdated: (org: Organization) => void;
}

export function DeveloperEmbedView({ org, rooms, canManageKeys, onOrgUpdated }: DeveloperEmbedViewProps) {
  const [subTab, setSubTab] = useState<'api' | 'embed' | 'wordpress' | 'webhooks' | 'lti' | 'android'>('api');
  const [domainError, setDomainError] = useState('');
  const [savingDomains, setSavingDomains] = useState(false);

  const [domainsText, setDomainsText] = useState(org.allowedDomains.join(', '));
  const [domainSaved, setDomainSaved] = useState(false);

  // Embed Playground
  const [embedRoomCode, setEmbedRoomCode] = useState(rooms[0]?.code || '');
  const [embedLayout, setEmbedLayout] = useState<EmbedLayout>('sidebar');
  const [embedActive, setEmbedActive] = useState(false);
  const [embedEvents, setEmbedEvents] = useState<string[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // Webhooks
  const [webhooks, setWebhooks] = useState<WebhookConfig[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [whUrl, setWhUrl] = useState('');
  const [whError, setWhError] = useState<string | null>(null);

  // LTI 1.3 Simulator
  const [ltiCourse, setLtiCourse] = useState('');
  const [ltiRole, setLtiRole] = useState<'Instructor' | 'Learner'>('Instructor');
  const [ltiResult, setLtiResult] = useState<{ embedUrl: string; assignedRole: string } | null>(null);

  const [webhookLang, setWebhookLang] = useState<'php' | 'node'>('php');
  const [signingSecret, setSigningSecret] = useState('');

  useEffect(() => {
    if (subTab === 'webhooks') loadWebhooks().catch((err: Error) => setWhError(err.message));
  }, [subTab]);

  useEffect(() => {
    if (!embedRoomCode && rooms[0]?.code) {
      setEmbedRoomCode(rooms[0].code);
    }
  }, [rooms, embedRoomCode]);

  async function loadWebhooks() {
    const data = await apiFetch<{ webhooks: WebhookConfig[]; deliveries: WebhookDelivery[] }>('/api/developers/webhooks');
    setWebhooks(data.webhooks);
    setDeliveries(data.deliveries);
  }

  // Listen to postMessage events coming from the live embedded room iframe
  useEffect(() => {
    function onMsg(ev: MessageEvent) {
      if (ev.origin !== window.location.origin) return;
      if (!ev.data || ev.data.source !== 'odisea-live-embed') return;
      setEmbedEvents((prev) => [
        `${new Date().toLocaleTimeString('es-PE')} · evento "${ev.data.event}" ${JSON.stringify(ev.data.payload || {})}`,
        ...prev.slice(0, 8),
      ]);
    }
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  function sendEmbedCommand(command: string, payload: Record<string, unknown> = {}) {
    iframeRef.current?.contentWindow?.postMessage(
      { source: 'odisea-host-app', command, payload },
      window.location.origin,
    );
  }

  async function handleSaveDomains(e: React.FormEvent) {
    e.preventDefault();
    setDomainError('');
    setDomainSaved(false);
    setSavingDomains(true);
    try {
      const list = domainsText.split(',').map((domain) => domain.trim()).filter(Boolean);
      const res = await apiFetch<{ organization: Organization }>('/api/org/settings', {
        method: 'PUT',
        body: JSON.stringify({ allowedDomains: list }),
      });
      onOrgUpdated(res.organization);
      setDomainSaved(true);
    } catch (err) {
      setDomainError((err as Error).message);
    } finally {
      setSavingDomains(false);
    }
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    setWhError(null);
    try {
      const data = await apiFetch<{ signingSecret: string }>('/api/developers/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          url: whUrl,
          events: ['room.started', 'room.ended', 'participant.joined', 'recording.ready'],
        }),
      });
      setSigningSecret(data.signingSecret);
      setWhUrl('');
      await loadWebhooks();
    } catch (err: any) {
      setWhError(err.message);
    }
  }

  async function handleRetryDelivery(id: string) {
    await apiFetch(`/api/developers/webhooks/${encodeURIComponent(id)}/retry`, { method: 'POST' });
    await loadWebhooks();
  }

  async function handleSimulateLti() {
    const res = await apiFetch<{ embedUrl: string; assignedRole: string }>('/api/lti/1.3/simulate-launch', {
      method: 'POST',
      body: JSON.stringify({ courseCode: ltiCourse, ltiRole }),
    });
    setLtiResult(res);
  }

  const embedSnippet = `<div id="aula-odisea" style="height: 620px;"></div>
<script src="${window.location.origin}/embed-sdk/odisea-embed.js"></script>
<script>
  const sala = new OdiseaEmbed({
    container: '#aula-odisea',
    roomCode: '${embedRoomCode || 'TU-CODIGO'}',
    token: 'TOKEN_TEMPORAL_DESDE_TU_SERVIDOR',
    layout: '${embedLayout}',
    accentColor: '${org.accentColor}',
    onEvent: (ev, data) => console.log('Odisea:', ev, data)
  });
</script>`;

  const siteDomain = org.allowedDomains.find((domain) => domain && !domain.startsWith('*.'));
  const embedRequest = embedSessionRequest(embedRoomCode || 'TU-CODIGO', `https://${siteDomain || 'campus.tu-dominio.com'}`);

  const webhookVerifySnippets: Record<'php' | 'node', string> = {
    php: `<?php
// Verificar firma HMAC-SHA256 en tu endpoint webhook PHP
$rawBody = file_get_contents('php://input');
$sigHeader = $_SERVER['HTTP_X_ODISEA_SIGNATURE'] ?? '';
parse_str(str_replace(',', '&', $sigHeader), $parts);
$expected = hash_hmac('sha256', ($parts['t'] ?? '') . '.' . $rawBody, getenv('ODISEA_WEBHOOK_SECRET'));
if (!isset($parts['v1']) || !hash_equals($expected, $parts['v1'])) {
  http_response_code(401);
  exit('Firma inválida');
}
$event = json_decode($rawBody, true);`,
    node: `// Verificar firma HMAC-SHA256 en Node.js / Express
import crypto from 'node:crypto';
const sigHeader = String(req.headers['x-odisea-signature'] || '');
const parts = Object.fromEntries(sigHeader.split(',').map((p) => p.split('=')));
const expected = crypto
  .createHmac('sha256', process.env.ODISEA_WEBHOOK_SECRET)
  .update(\`\${parts.t}.\${rawBody}\`)
  .digest('hex');
const valid = parts.v1 && crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(parts.v1, 'hex'));`,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink dark:text-white">
          Integraciones y API
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Prueba una petición, copia el código o elige cómo conectar tus salas.
        </p>
      </div>

      <nav aria-label="Herramientas de integración" className="flex flex-wrap gap-x-2 gap-y-1 border-b border-line dark:border-night-line pb-1">
        {(
          [
            { id: 'api', label: 'API REST', icon: Terminal },
            { id: 'embed', label: 'Insertar sala', icon: Code2 },
            { id: 'wordpress', label: 'WordPress', icon: LayoutTemplate },
            { id: 'webhooks', label: 'Webhooks', icon: Webhook },
            { id: 'lti', label: 'Simulador LTI', icon: BookOpen },
            { id: 'android', label: 'Android', icon: Smartphone },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              aria-current={subTab === t.id ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-md text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-brand-soft dark:bg-night-3 text-brand dark:text-brand-sky'
                  : 'text-body dark:text-slate-300 hover:text-ink dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      <div hidden={subTab !== 'api'}>
        <DeveloperApiPanel rooms={rooms} canManageKeys={canManageKeys} />
      </div>

      {subTab === 'wordpress' && (
        <section className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-1 p-5 sm:p-6 space-y-4">
          <h2 className="text-xl font-bold">Añade una sala a WordPress</h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-body dark:text-slate-300 marker:font-semibold">
            <li>Descarga el plugin. En WordPress, abre Plugins → Añadir nuevo → Subir plugin, selecciona el ZIP y actívalo.</li>
            <li>En esta consola, <button type="button" onClick={() => setSubTab('api')} className="font-semibold text-brand dark:text-brand-sky hover:underline">crea una clave de API</button> y <button type="button" onClick={() => setSubTab('embed')} className="font-semibold text-brand dark:text-brand-sky hover:underline">autoriza el dominio</button> de tu sitio.</li>
            <li>Guarda la clave en los ajustes de Odisea Live en WordPress. Añade el bloque «Clase en vivo Odisea» a tu lección y elige la sala.</li>
          </ol>
          <a href={WORDPRESS_PLUGIN_URL} download className="inline-flex items-center gap-2 rounded-lg bg-brand hover:bg-brand-hover px-4 py-2.5 text-sm font-semibold text-white"><Download className="size-4" />Descargar plugin (.zip)</a>
          <CodeBlock title="Shortcode para el editor de WordPress" code={`[odisea_live code="${embedRoomCode || 'TU-CODIGO'}"]`} />
        </section>
      )}

      {/* EMBED PLAYGROUND + ALLOWED DOMAINS */}
      {subTab === 'embed' && (
        <div className="space-y-6">
          {/* Allowed Domains Control */}
          <form
            onSubmit={handleSaveDomains}
            className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Globe className="w-4 h-4 text-brand dark:text-brand-sky" />
                <span>Autoriza el dominio de tu web</span>
              </h2>
              {domainSaved && <span className="text-xs text-emerald-500 font-medium">Dominios actualizados</span>}
            </div>
            <p className="text-xs text-slate-500">
              Escribe los dominios separados por comas, por ejemplo campus.tu-dominio.com o *.tu-dominio.com.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                aria-label="Dominios permitidos separados por coma"
                value={domainsText}
                onChange={(e) => { setDomainsText(e.target.value); setDomainSaved(false); }}
                placeholder="campus.tu-dominio.com"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={savingDomains}
                className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
              >
                {savingDomains ? 'Guardando…' : 'Guardar dominios'}
              </button>
            </div>
            {domainError && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{domainError}</p>}
          </form>

          {/* Interactive Host App Simulator */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 min-w-0 space-y-4">
              <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Elige tu sala y su diseño
                </h2>
                <div>
                  <label htmlFor="emb-room" className="block text-slate-600 dark:text-slate-300 mb-1">
                    Sala a incrustar
                  </label>
                  <select
                    id="emb-room"
                    value={embedRoomCode}
                    onChange={(e) => setEmbedRoomCode(e.target.value)}
                    disabled={rooms.length === 0}
                    className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 font-mono"
                  >
                    {rooms.length === 0 ? (
                      <option value="">Crea una sala primero</option>
                    ) : (
                      rooms.map((r) => (
                        <option key={r.id} value={r.code}>
                          {r.code} — {r.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label htmlFor="emb-layout" className="block text-slate-600 dark:text-slate-300 mb-1">
                    Diseño del componente
                  </label>
                  <select
                    id="emb-layout"
                    value={embedLayout}
                    onChange={(e) => setEmbedLayout(e.target.value as EmbedLayout)}
                    className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1"
                  >
                    <option value="full">Completo (Video + Panel)</option>
                    <option value="sidebar">Barra lateral</option>
                    <option value="video">Solo video</option>
                    <option value="chat">Solo chat</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!embedRoomCode}
                    onClick={() => setEmbedActive(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-50 text-white font-semibold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" /> Abrir vista previa
                  </button>
                  {embedActive && (
                    <>
                      <button
                        type="button"
                        onClick={() => sendEmbedCommand('mute', { muted: true })}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                      >
                        Silenciar micrófono
                      </button>
                      <button
                        type="button"
                        onClick={() => sendEmbedCommand('toggleChat')}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                      >
                        Alternar chat
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmbedActive(false)}
                        className="px-3 py-2 rounded-lg border border-red-500/30 text-red-500 cursor-pointer"
                      >
                        Cerrar vista previa
                      </button>
                    </>
                  )}
                </div>

                {embedEvents.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-slate-950 text-cyan-300 font-mono text-[12px] space-y-1 max-h-28 overflow-y-auto">
                    {embedEvents.map((ev, i) => (
                      <div key={i}>{ev}</div>
                    ))}
                  </div>
                )}
              </div>

            </div>
            <div className="lg:col-span-7 min-w-0 space-y-4">
              <div>
                <h2 className="text-lg font-bold">Pide un acceso desde tu servidor</h2>
                <p className="mt-1 mb-3 text-sm text-body dark:text-slate-300">Usa tu clave en <code>ODISEA_API_KEY</code> y el origen de tu web en <code>origin</code>. La respuesta incluye <code>data.token</code>.</p>
                <RequestExample request={embedRequest} />
              </div>
              <div>
                <h2 className="text-lg font-bold">Inserta la sala en tu página</h2>
                <p className="mt-1 mb-3 text-sm text-body dark:text-slate-300">Sustituye el token del ejemplo por el que generó tu servidor para esa persona.</p>
                <CodeBlock title="HTML · SDK de Odisea" code={embedSnippet} />
              </div>
            </div>
          </div>
          {embedActive && embedRoomCode && (
                <iframe
                  ref={iframeRef}
                  title="Vista previa sala embebida Odisea Live"
                  src={`/embed/${encodeURIComponent(embedRoomCode)}?layout=${embedLayout}&parentOrigin=${encodeURIComponent(window.location.origin)}&guest=${encodeURIComponent('Usuario Embebido')}`}
                  allow="camera; microphone; display-capture; fullscreen"
                  className="h-[580px] w-full rounded-xl border border-line dark:border-night-line"
                />
          )}
        </div>
      )}

      {/* WEBHOOKS */}
      {subTab === 'webhooks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 min-w-0 space-y-4">
            <form
              onSubmit={handleCreateWebhook}
              className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
            >
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Recibe eventos en tu servidor
              </h2>
              {whError && <p className="text-xs text-red-500">{whError}</p>}
              <input
                aria-label="URL del webhook"
                type="url"
                required
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://tu-servidor.pe/webhooks/odisea"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
              >
                Suscribir webhook
              </button>
            </form>

            {signingSecret && (
              <div className="rounded-lg border border-line p-4 space-y-2">
                <p className="text-sm">Guarda este secreto en <code>ODISEA_WEBHOOK_SECRET</code> para verificar los eventos.</p>
                <CodeBlock title="Secreto del webhook" code={signingSecret} />
                <button type="button" onClick={() => setSigningSecret('')} className="text-sm font-semibold text-brand dark:text-brand-sky">Ya lo guardé</button>
              </div>
            )}
            <div className="border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 divide-y divide-line-soft dark:divide-night-line">
              {webhooks.length === 0 ? (
                <p className="p-5 text-xs text-muted dark:text-slate-400">No hay webhooks registrados aún.</p>
              ) : (
                webhooks.map((wh) => (
                  <div key={wh.id} className="p-4 text-xs space-y-1">
                    <p className="font-mono font-semibold text-ink dark:text-white break-all">{wh.url}</p>
                    <p className="text-muted dark:text-slate-400">{wh.events.join(' · ')}</p>
                  </div>
                ))
              )}
            </div>

            <div className="min-w-0">
              <CodeBlock title="Verificar firma del webhook" code={webhookVerifySnippets[webhookLang]} controls={
                <select aria-label="Lenguaje de verificación" value={webhookLang} onChange={(e) => setWebhookLang(e.target.value as 'php' | 'node')} className="ml-auto rounded bg-night-3 p-1 text-white">
                  <option value="php">PHP</option><option value="node">Node.js</option>
                </select>
              } />
            </div>
          </div>

          <div className="lg:col-span-7 min-w-0 border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line-soft dark:border-night-line text-sm font-bold text-ink dark:text-white">
              Registro de entregas y reintentos
            </div>
            <div className="divide-y divide-line-soft dark:divide-night-line">
              {deliveries.length === 0 ? (
                <p className="p-5 text-xs text-muted dark:text-slate-400">Aún no hay entregas de webhook registradas.</p>
              ) : (
                deliveries.map((d) => (
                  <div key={d.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-ink dark:text-white">
                        {d.event} · HTTP {d.statusCode}
                      </p>
                      <p className="font-mono text-[12px] text-muted dark:text-slate-400 truncate">{d.payloadPreview}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRetryDelivery(d.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line dark:border-night-line-strong text-xs shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Reenviar
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* LTI 1.3 CANVAS / MOODLE */}
      {subTab === 'lti' && (
        <div className="p-6 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-2 space-y-5 text-xs">
          <h2 className="font-display text-base font-bold text-ink dark:text-white">
            Simula el acceso desde tu campus
          </h2>
          <p className="text-body dark:text-slate-300">
            Elige un curso y un rol para ver cómo entraría un docente o un estudiante.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="lti-course" className="block font-medium mb-1">
                Código del curso LMS
              </label>
              <input
                id="lti-course"
                type="text"
                value={ltiCourse}
                onChange={(e) => setLtiCourse(e.target.value)}
                placeholder="Ej. CURSO-101"
                className="w-full px-3 py-2 rounded-lg border border-line dark:border-night-line-strong bg-canvas dark:bg-night-1 font-mono"
              />
            </div>
            <div>
              <label htmlFor="lti-role" className="block font-medium mb-1">
                Rol enviado por Canvas/Moodle
              </label>
              <select
                id="lti-role"
                value={ltiRole}
                onChange={(e) => setLtiRole(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Instructor">Instructor (Docente → Anfitrión)</option>
                <option value="Learner">Learner (Estudiante → Participante)</option>
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={handleSimulateLti}
                className="w-full py-2 px-4 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
              >
                Simular lanzamiento LTI 1.3
              </button>
            </div>
          </div>

          {ltiResult && (
            <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/40 space-y-1">
              <p className="font-semibold text-emerald-600 dark:text-emerald-300">
                Lanzamiento LTI 1.3 validado — Rol asignado: {ltiResult.assignedRole}
              </p>
              <p className="font-mono break-all text-slate-700 dark:text-slate-200">URL embebida del curso: {ltiResult.embedUrl}</p>
            </div>
          )}
        </div>
      )}

      {/* ANDROID APK */}
      {subTab === 'android' && (
        <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-xs">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Aplicación móvil Android (APK nativo Kotlin en /android)
          </h2>
          <p className="text-slate-600 dark:text-slate-300">
            El repositorio incluye el proyecto Android Studio completo en la carpeta <code className="font-mono">/android</code> con Picture-in-Picture (PiP), servicio de audio en segundo plano con pantalla apagada, reconexión Wi-Fi ↔ 4G, modo conducción y notificaciones push FCM con ingreso en un toque.
          </p>
          <div className="p-4 rounded-lg bg-slate-950 text-slate-200 font-mono space-y-1 overflow-x-auto">
            <p>cd android</p>
            <p>./gradlew assembleRelease   # Genera app/build/outputs/apk/release/app-release.apk</p>
            <p>./gradlew bundleRelease     # Genera .aab listo para Google Play Console</p>
          </div>
        </div>
      )}
    </div>
  );
}
