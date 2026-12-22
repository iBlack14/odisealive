import React, { useEffect, useRef, useState } from 'react';
import { WORDPRESS_PLUGIN_URL } from './public/types';
import { BookOpen, Check, Code2, Copy, Globe, Key, Play, RefreshCw, Smartphone, Trash2, Webhook } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { EmbedLayout, Organization, Room, WebhookConfig, WebhookDelivery } from '../shared/types';

interface ApiKeyItem {
  id: string;
  label: string;
  prefix: string;
  created_by: string;
  last_used_at: string | null;
  created_at: string;
}

interface DeveloperEmbedViewProps {
  org: Organization;
  rooms: Room[];
  onOrgUpdated: (org: Organization) => void;
}

export function DeveloperEmbedView({ org, rooms, onOrgUpdated }: DeveloperEmbedViewProps) {
  const [subTab, setSubTab] = useState<'embed' | 'api' | 'webhooks' | 'lti' | 'android'>('embed');
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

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

  // Live API v1 Interactive Tester
  const [apiPreset, setApiPreset] = useState<'list_rooms' | 'create_token' | 'get_room' | 'recordings' | 'attendance' | 'openapi'>('list_rooms');
  const [apiTestKey, setApiTestKey] = useState('');
  const [apiTestStatus, setApiTestStatus] = useState<string | null>(null);
  const [apiTestResponse, setApiTestResponse] = useState<string | null>(null);
  const [apiTesting, setApiTesting] = useState(false);
  const [serverLang, setServerLang] = useState<'php' | 'node' | 'python' | 'curl'>('php');
  const [webhookLang, setWebhookLang] = useState<'php' | 'node'>('php');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  function copySnippet(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCodeId(id);
    setTimeout(() => setCopiedCodeId((prev) => (prev === id ? null : prev)), 1800);
  }

  useEffect(() => {
    loadDevData();
  }, []);

  useEffect(() => {
    if (!embedRoomCode && rooms[0]?.code) {
      setEmbedRoomCode(rooms[0].code);
    }
  }, [rooms, embedRoomCode]);

  async function loadDevData() {
    try {
      const [kRes, wRes] = await Promise.all([
        apiFetch<{ keys: ApiKeyItem[] }>('/api/developers/keys'),
        apiFetch<{ webhooks: WebhookConfig[]; deliveries: WebhookDelivery[] }>('/api/developers/webhooks'),
      ]);
      setKeys(kRes.keys);
      setWebhooks(wRes.webhooks);
      setDeliveries(wRes.deliveries);
    } catch {
      // Ignore transient errors
    }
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

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!newKeyLabel.trim()) return;
    const res = await apiFetch<{ secretKey: string }>('/api/developers/keys', {
      method: 'POST',
      body: JSON.stringify({ label: newKeyLabel.trim() }),
    });
    setRevealedKey(res.secretKey);
    setNewKeyLabel('');
    loadDevData();
  }

  async function handleRevokeKey(id: string) {
    await apiFetch(`/api/developers/keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadDevData();
  }

  async function handleSaveDomains(e: React.FormEvent) {
    e.preventDefault();
    const list = domainsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await apiFetch<{ organization: Organization }>('/api/org/settings', {
      method: 'PUT',
      body: JSON.stringify({ allowedDomains: list }),
    });
    onOrgUpdated(res.organization);
    setDomainSaved(true);
    setTimeout(() => setDomainSaved(false), 2500);
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    setWhError(null);
    try {
      await apiFetch('/api/developers/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          url: whUrl,
          events: ['room.started', 'room.ended', 'participant.joined', 'recording.ready'],
        }),
      });
      setWhUrl('');
      loadDevData();
    } catch (err: any) {
      setWhError(err.message);
    }
  }

  async function handleRetryDelivery(id: string) {
    await apiFetch(`/api/developers/webhooks/${encodeURIComponent(id)}/retry`, { method: 'POST' });
    loadDevData();
  }

  async function handleSimulateLti() {
    const res = await apiFetch<{ embedUrl: string; assignedRole: string }>('/api/lti/1.3/simulate-launch', {
      method: 'POST',
      body: JSON.stringify({ courseCode: ltiCourse, ltiRole }),
    });
    setLtiResult(res);
  }

  async function handleRunApiTest() {
    setApiTesting(true);
    setApiTestStatus(null);
    setApiTestResponse(null);
    const activeCode = rooms[0]?.code || '';
    if ((apiPreset === 'get_room' || apiPreset === 'create_token') && !activeCode) {
      setApiTestStatus('Sin salas');
      setApiTestResponse(JSON.stringify({ error: 'Crea al menos una sala en la pestaña Salas para consultar este endpoint.' }, null, 2));
      setApiTesting(false);
      return;
    }
    const targetCode = encodeURIComponent(activeCode);
    const configMap: Record<typeof apiPreset, { method: string; path: string; body?: unknown }> = {
      list_rooms: { method: 'GET', path: '/api/v1/rooms?limit=10&offset=0' },
      get_room: { method: 'GET', path: `/api/v1/rooms/${targetCode}` },
      create_token: {
        method: 'POST',
        path: `/api/v1/rooms/${targetCode}/tokens`,
        body: { participantName: 'Usuario App', role: 'participant', ttlSec: 3600 },
      },
      recordings: { method: 'GET', path: '/api/v1/recordings?limit=5' },
      attendance: { method: 'GET', path: '/api/v1/attendance?limit=10' },
      openapi: { method: 'GET', path: '/api/v1/openapi.json' },
    };
    const spec = configMap[apiPreset];
    try {
      const headers: Record<string, string> = {};
      if (spec.body) headers['Content-Type'] = 'application/json';
      if (apiTestKey.trim()) headers['X-API-Key'] = apiTestKey.trim();

      let json: unknown;
      if (apiTestKey.trim()) {
        const res = await fetch(spec.path, {
          method: spec.method,
          headers,
          body: spec.body ? JSON.stringify(spec.body) : undefined,
        });
        setApiTestStatus(`HTTP ${res.status}`);
        json = await res.json();
      } else {
        json = await apiFetch(spec.path, {
          method: spec.method,
          body: spec.body ? JSON.stringify(spec.body) : undefined,
        });
        setApiTestStatus('HTTP 200 (Sesión actual)');
      }
      setApiTestResponse(JSON.stringify(json, null, 2));
    } catch (err: any) {
      setApiTestStatus('Error');
      setApiTestResponse(JSON.stringify({ error: err?.message || 'Error en petición' }, null, 2));
    } finally {
      setApiTesting(false);
    }
  }

  const embedSnippet = `<div id="aula-odisea" style="height: 620px;"></div>
<script src="${window.location.origin}/embed-sdk/odisea-embed.js"></script>
<script>
  const sala = new OdiseaEmbed({
    container: '#aula-odisea',
    roomCode: '${embedRoomCode}',
    token: 'TOKEN_TEMPORAL_DESDE_TU_SERVIDOR',
    layout: '${embedLayout}',
    accentColor: '${org.accentColor}',
    onEvent: (ev, data) => console.log('Odisea:', ev, data)
  });
</script>`;

  const activeRoomExample = embedRoomCode || 'API-XXXX-101';
  const serverSnippets: Record<'php' | 'node' | 'python' | 'curl', { label: string; code: string }> = {
    php: {
      label: 'PHP (Laravel / WordPress / Nativo)',
      code: `<?php
// Crear sesión embebida desde PHP (Laravel, WordPress, Moodle, etc.)
$ch = curl_init('${window.location.origin}/api/v1/embed-sessions');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    'Content-Type: application/json',
    'X-API-Key: ' . getenv('ODISEA_API_KEY'),
  ],
  CURLOPT_POSTFIELDS => json_encode([
    'roomCode' => '${activeRoomExample}',
    'participantName' => $currentUser->name,
    'role' => $currentUser->isTeacher ? 'host' : 'participant',
    'origin' => 'https://campus.tuuniversidad.edu.pe',
  ]),
]);
$result = json_decode(curl_exec($ch), true);
curl_close($ch);
// Pasa $result['data']['token'] a OdiseaEmbed en el frontend`,
    },
    node: {
      label: 'Node.js',
      code: `// Ejemplo Node.js en tu backend (Express, Next.js o NestJS)
const resp = await fetch('${window.location.origin}/api/v1/embed-sessions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-API-Key': process.env.ODISEA_API_KEY,
  },
  body: JSON.stringify({
    roomCode: '${activeRoomExample}',
    participantName: currentUser.fullName,
    role: currentUser.isTeacher ? 'host' : 'participant',
    origin: 'https://campus.tuuniversidad.edu.pe',
  }),
});
const { data } = await resp.json();
// Envía data.token al navegador para montarlo con OdiseaEmbed`,
    },
    python: {
      label: 'Python',
      code: `import os, requests

resp = requests.post(
    '${window.location.origin}/api/v1/embed-sessions',
    headers={'X-API-Key': os.environ['ODISEA_API_KEY']},
    json={
        'roomCode': '${activeRoomExample}',
        'participantName': current_user.full_name,
        'role': 'host' if current_user.is_teacher else 'participant',
        'origin': 'https://campus.tuuniversidad.edu.pe',
    },
    timeout=10,
)
data = resp.json()['data']
# Usa data['token'] o data['embedUrl'] en tu plantilla`,
    },
    curl: {
      label: 'cURL',
      code: `curl -X POST "${window.location.origin}/api/v1/embed-sessions" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: odl_live_tu_clave_privada" \\
  -d '{
    "roomCode": "${activeRoomExample}",
    "participantName": "Docente Prueba",
    "role": "host",
    "origin": "https://campus.tuuniversidad.edu.pe"
  }'`,
    },
  };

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
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Integraciones y API
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Lleva tus salas a tu web, tus cursos o tu aplicación sin sacar a nadie de tu sitio.
        </p>
      </div>

      <section className="rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-1 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="font-display text-base font-bold text-ink dark:text-white">Plugin para WordPress</h2>
          <p className="text-sm text-body dark:text-slate-300 mt-1">
            Muestra la clase dentro de tus páginas y lecciones. Necesitas una clave de API y el dominio de tu sitio en la lista de autorizados.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={WORDPRESS_PLUGIN_URL}
            download
            className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold"
          >
            Descargar plugin
          </a>
          <a
            href="/docs?topic=wordpress"
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2 rounded-lg border border-line dark:border-night-line-strong text-sm font-semibold text-ink dark:text-white hover:border-brand"
          >
            Ver guía
          </a>
        </div>
      </section>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-brand-soft dark:bg-night-1 border border-line dark:border-night-line rounded-lg w-full sm:w-fit">
        {(
          [
            { id: 'embed', label: 'SDK Embebible en vivo', icon: Code2 },
            { id: 'api', label: 'Claves y REST API v1', icon: Key },
            { id: 'webhooks', label: 'Webhooks firmados', icon: Webhook },
            { id: 'lti', label: 'Simulador LTI 1.3', icon: BookOpen },
            { id: 'android', label: 'App Android (APK)', icon: Smartphone },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-white dark:bg-night-3 text-ink dark:text-white shadow-sm'
                  : 'text-body dark:text-slate-300 hover:text-ink dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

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
                <span>Control estricto de dominios autorizados</span>
              </h2>
              {domainSaved && <span className="text-xs text-emerald-500 font-medium">Dominios actualizados</span>}
            </div>
            <p className="text-xs text-slate-500">
              Solo estos dominios pueden incrustar salas de {org.name}. Soporta subdominios con comodín (ej. *.moodlecloud.com).
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                aria-label="Dominios permitidos separados por coma"
                value={domainsText}
                onChange={(e) => setDomainsText(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
              >
                Guardar lista blanca
              </button>
            </div>
          </form>

          {/* Interactive Host App Simulator */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 min-w-0 space-y-4">
              <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Simulador de aplicación anfitriona (LMS / CRM)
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
                    <Play className="w-3.5 h-3.5" /> Montar sala embebida
                  </button>
                  {embedActive && (
                    <>
                      <button
                        type="button"
                        onClick={() => sendEmbedCommand('mute', { muted: true })}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                      >
                        SDK: mute()
                      </button>
                      <button
                        type="button"
                        onClick={() => sendEmbedCommand('toggleChat')}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                      >
                        SDK: toggleChat()
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmbedActive(false)}
                        className="px-3 py-2 rounded-lg border border-red-500/30 text-red-500 cursor-pointer"
                      >
                        Desmontar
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

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 space-y-2">
                <p className="text-xs font-semibold text-cyan-400">Ejemplo HTML / SDK (copiar y pegar)</p>
                <pre className="text-[12px] font-mono overflow-x-auto leading-relaxed">{embedSnippet}</pre>
              </div>
            </div>

            <div className="lg:col-span-7 min-w-0 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden h-[420px] sm:h-[580px] flex flex-col">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>Contenedor externo simulado (ej. Mi Campus Moodle)</span>
                <span className="font-mono truncate">/embed/{embedRoomCode || ':roomCode'}</span>
              </div>
              {embedActive && embedRoomCode ? (
                <iframe
                  ref={iframeRef}
                  title="Vista previa sala embebida Odisea Live"
                  src={`/embed/${encodeURIComponent(embedRoomCode)}?layout=${embedLayout}&parentOrigin=${encodeURIComponent(window.location.origin)}&guest=${encodeURIComponent('Usuario Embebido')}`}
                  allow="camera; microphone; display-capture; fullscreen"
                  className="w-full flex-1 border-0"
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-ink dark:text-white">
                    {rooms.length === 0
                      ? 'Crea una sala en la pestaña Salas para probar la incrustación'
                      : 'Haz clic en "Montar sala embebida" para probar el iframe en vivo'}
                  </p>
                  <p className="text-xs text-muted dark:text-slate-400 max-w-md">
                    El componente valida el dominio padre y recibe comandos en tiempo real mediante postMessage seguro.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* API KEYS & REST API V1 */}
      {subTab === 'api' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 min-w-0 space-y-4">
              <form
                onSubmit={handleCreateKey}
                className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
              >
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Claves privadas de API (solo servidor)
                </h2>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={newKeyLabel}
                    onChange={(e) => setNewKeyLabel(e.target.value)}
                    placeholder="Ej. Backend App Móvil / Moodle"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Generar clave
                  </button>
                </div>
                {revealedKey && (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-xs space-y-1">
                    <p className="font-semibold text-emerald-600 dark:text-emerald-300">
                      Copia tu clave privada ahora (no se volverá a mostrar):
                    </p>
                    <code className="block font-mono break-all text-slate-900 dark:text-white">{revealedKey}</code>
                  </div>
                )}
              </form>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
                {keys.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">Aún no has emitido claves de API.</p>
                ) : (
                  keys.map((k) => (
                    <div key={k.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">{k.label}</p>
                        <p className="font-mono text-slate-500 truncate">{k.prefix}</p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Revocar clave ${k.label}`}
                        onClick={() => handleRevokeKey(k.id)}
                        className="p-2 text-red-500 hover:bg-red-500/10 rounded-lg cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Interactive Live API v1 Tester */}
              <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Probar API v1 en vivo
                  </h2>
                  {apiTestStatus && (
                    <span className="font-mono text-[12px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      {apiTestStatus}
                    </span>
                  )}
                </div>

                <div>
                  <label htmlFor="api-preset" className="block text-slate-600 dark:text-slate-300 mb-1">
                    Endpoint a consultar
                  </label>
                  <select
                    id="api-preset"
                    value={apiPreset}
                    onChange={(e) => setApiPreset(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value="list_rooms">GET /api/v1/rooms</option>
                    <option value="get_room">GET /api/v1/rooms/:code</option>
                    <option value="create_token">POST /api/v1/rooms/:code/tokens (App / WS)</option>
                    <option value="recordings">GET /api/v1/recordings</option>
                    <option value="attendance">GET /api/v1/attendance</option>
                    <option value="openapi">GET /api/v1/openapi.json</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="api-test-key" className="block text-slate-600 dark:text-slate-300 mb-1">
                    X-API-Key (opcional: vacío usa tu sesión actual)
                  </label>
                  <input
                    id="api-test-key"
                    type="text"
                    value={apiTestKey}
                    onChange={(e) => setApiTestKey(e.target.value)}
                    placeholder="odl_live_..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>

                <button
                  type="button"
                  disabled={apiTesting}
                  onClick={handleRunApiTest}
                  className="w-full py-2 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
                >
                  {apiTesting ? 'Ejecutando petición...' : 'Enviar petición real'}
                </button>

                {apiTestResponse && (
                  <pre className="p-3 rounded-lg bg-slate-950 text-cyan-300 font-mono text-[12px] max-h-56 overflow-auto">
                    {apiTestResponse}
                  </pre>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 min-w-0 space-y-4">
              <div className="p-4 sm:p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-sm font-bold text-cyan-400">
                    Endpoints REST API v1 (Header X-API-Key o Bearer)
                  </h2>
                  <a
                    href="/api/v1/openapi.json"
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10 text-[12px] font-semibold"
                  >
                    Abrir OpenAPI 3.1 (.json)
                  </a>
                </div>
                <div className="space-y-1.5 text-xs font-mono overflow-x-auto whitespace-nowrap">
                  <p>GET    /api/v1/rooms?limit=20&amp;offset=0</p>
                  <p>POST   /api/v1/rooms</p>
                  <p>GET    /api/v1/rooms/:code</p>
                  <p>PATCH  /api/v1/rooms/:code</p>
                  <p>DELETE /api/v1/rooms/:code</p>
                  <p>GET    /api/v1/rooms/:code/participants</p>
                  <p>POST   /api/v1/rooms/:code/tokens</p>
                  <p>POST   /api/v1/rooms/:code/moderate</p>
                  <p>POST   /api/v1/embed-sessions</p>
                  <p>GET    /api/v1/recordings</p>
                  <p>GET    /api/v1/attendance</p>
                  <p>GET    /api/v1/openapi.json</p>
                </div>
                <div className="pt-3 border-t border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['php', 'node', 'python', 'curl'] as const).map((langKey) => (
                        <button
                          key={langKey}
                          type="button"
                          onClick={() => setServerLang(langKey)}
                          className={`px-2.5 py-1 rounded-md text-[12px] font-semibold cursor-pointer transition-colors ${
                            serverLang === langKey
                              ? 'bg-brand text-white'
                              : 'bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {serverSnippets[langKey].label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => copySnippet(`srv-${serverLang}`, serverSnippets[serverLang].code)}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-cyan-300 hover:text-white cursor-pointer"
                    >
                      {copiedCodeId === `srv-${serverLang}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCodeId === `srv-${serverLang}` ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre className="text-[12px] font-mono overflow-x-auto text-slate-300 leading-relaxed">
                    {serverSnippets[serverLang].code}
                  </pre>
                </div>
              </div>

              <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 text-xs">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Protocolo WebSocket en tiempo real para tu App (/ws?token=JOIN_TOKEN)
                </h2>
                <p className="text-slate-600 dark:text-slate-300">
                  Al solicitar <code className="font-mono">POST /api/v1/rooms/:code/tokens</code> obtienes <code className="font-mono">wsUrl</code> e <code className="font-mono">iceServers</code> para conectar cualquier cliente móvil (Kotlin/Swift/Flutter) o escritorio directamente a la sala:
                </p>
                <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[12px] overflow-x-auto leading-relaxed">{`// Eventos entrantes: room:init, room:participants, chat:message, rtc:offer, rtc:answer, rtc:ice
// Acciones salientes:
{ "type": "media:update", "audioEnabled": true, "videoEnabled": true, "dataSaver": false }
{ "type": "chat:send", "text": "Hola desde Android", "targetUserId": null }
{ "type": "rtc:offer", "targetId": "PARTICIPANT_ID", "payload": { "type": "offer", "sdp": "..." } }`}</pre>
              </div>
            </div>
          </div>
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
                Registrar endpoint de webhook firmado (HMAC-SHA256)
              </h2>
              {whError && <p className="text-xs text-red-500">{whError}</p>}
              <input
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

            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-cyan-400">Verificar firma X-Odisea-Signature</span>
                <div className="flex items-center gap-1">
                  {(['php', 'node'] as const).map((langKey) => (
                    <button
                      key={langKey}
                      type="button"
                      onClick={() => setWebhookLang(langKey)}
                      className={`px-2 py-0.5 rounded text-[12px] font-semibold cursor-pointer ${
                        webhookLang === langKey ? 'bg-brand text-white' : 'bg-slate-900 text-slate-300'
                      }`}
                    >
                      {langKey === 'php' ? 'PHP' : 'Node.js'}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => copySnippet(`wh-${webhookLang}`, webhookVerifySnippets[webhookLang])}
                    className="ml-1 inline-flex items-center gap-1 text-[12px] text-cyan-300 hover:text-white cursor-pointer"
                  >
                    {copiedCodeId === `wh-${webhookLang}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>
              <pre className="text-[12px] font-mono overflow-x-auto leading-relaxed text-slate-300">
                {webhookVerifySnippets[webhookLang]}
              </pre>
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
            Integración educativa estándar LTI 1.3 (Canvas, Moodle, Blackboard)
          </h2>
          <p className="text-body dark:text-slate-300">
            Mapeo automático de roles LMS (Instructor → Anfitrión, Learner → Participante), sala permanente por curso y envío de asistencia al libro de calificaciones.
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
