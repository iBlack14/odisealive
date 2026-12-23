import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Copy, KeyRound, Play, Trash2 } from 'lucide-react';
import { apiFetch, resolveAccessToken } from '../lib/api';
import { copyTextToClipboard } from '../lib/clipboard';
import { roomListRequest, type ExampleRequest } from '../lib/developerRequests';
import type { Room } from '../shared/types';
import { RequestExample } from './RequestExample';

const operations = {
  rooms: 'Listar salas',
  room: 'Consultar una sala',
  token: 'Crear un acceso a una sala',
  recordings: 'Listar grabaciones',
  attendance: 'Consultar asistencia',
  openapi: 'Consultar la especificación OpenAPI',
};
type Operation = keyof typeof operations;

function getRequest(operation: Operation, roomCode: string): ExampleRequest {
  const roomPath = '/api/v1/rooms/' + encodeURIComponent(roomCode || 'TU-CODIGO');
  switch (operation) {
    case 'rooms': return roomListRequest;
    case 'room': return { method: 'GET', path: roomPath };
    case 'token': return { method: 'POST', path: roomPath + '/tokens', body: { participantName: 'Usuario App', role: 'participant', ttlSec: 3600 } };
    case 'recordings': return { method: 'GET', path: '/api/v1/recordings?limit=5' };
    case 'attendance': return { method: 'GET', path: '/api/v1/attendance?limit=10' };
    case 'openapi': return { method: 'GET', path: '/api/v1/openapi.json', public: true };
  }
}

interface ApiKeyItem { id: string; label: string; prefix: string }
interface TestResult { ok: boolean; status: number | null; text: string }
const field = 'w-full min-w-0 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 px-3 py-2.5 text-sm text-ink dark:text-white';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-brand hover:bg-brand-hover px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50 disabled:cursor-default';

export function DeveloperApiPanel({ rooms, canManageKeys }: { rooms: Room[]; canManageKeys: boolean }) {
  const [operation, setOperation] = useState<Operation>('rooms');
  const [selectedCode, setSelectedCode] = useState('');
  const [testKey, setTestKey] = useState('');
  const [useKey, setUseKey] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const roomCode = rooms.find((room) => room.code === selectedCode)?.code ?? rooms[0]?.code ?? '';
  const request = getRequest(operation, roomCode);
  const needsRoom = operation === 'room' || operation === 'token';

  async function runRequest() {
    setRunning(true);
    setResult(null);
    try {
      const headers = new Headers();
      if (!request.public) {
        if (useKey) headers.set('X-API-Key', testKey.trim());
        else {
          const token = await resolveAccessToken();
          if (token) headers.set('Authorization', 'Bearer ' + token);
        }
      }
      if (request.body) headers.set('Content-Type', 'application/json');
      const response = await fetch(request.path, { method: request.method, headers, body: JSON.stringify(request.body) });
      const raw = await response.text();
      let formatted = raw;
      try { formatted = JSON.stringify(JSON.parse(raw), null, 2); } catch { /* Keep non-JSON server responses readable. */ }
      setResult({ ok: response.ok, status: response.status, text: formatted });
    } catch {
      setResult({ ok: false, status: null, text: 'No se pudo conectar. Revisa la conexión y vuelve a enviar la petición.' });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-1">
        <div className="grid lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)]">
          <div className="space-y-4 p-5 sm:p-6">
            <h2 className="text-xl font-bold tracking-tight">Prueba la API</h2>
            <label className="block text-sm font-semibold">
              Operación
              <select value={operation} disabled={running} onChange={(e) => { setOperation(e.target.value as Operation); setResult(null); }} className={field + ' mt-1.5 font-normal'}>
                {Object.entries(operations).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
              </select>
            </label>
            {needsRoom && (roomCode ? (
              <label className="block text-sm font-semibold">
                Sala
                <select value={roomCode} disabled={running} onChange={(e) => { setSelectedCode(e.target.value); setResult(null); }} className={field + ' mt-1.5 font-normal'}>
                  {rooms.map((room) => <option key={room.id} value={room.code}>{room.title} · {room.code}</option>)}
                </select>
              </label>
            ) : <p className="text-sm text-body dark:text-slate-300">Crea una sala en la sección Salas para probar esta operación.</p>)}
            {request.public ? <p className="text-sm text-muted dark:text-slate-400">Esta consulta es pública.</p> : (
              <div className="space-y-2 text-sm">
                <label className="block font-semibold">
                  Autenticación
                  <select value={useKey ? 'key' : 'session'} disabled={running} onChange={(e) => { setUseKey(e.target.value === 'key'); setTestKey(''); setResult(null); }} className={field + ' mt-1.5 font-normal'}>
                    <option value="session">Mi sesión actual</option>
                    <option value="key">Clave de API</option>
                  </select>
                </label>
                {useKey && <input aria-label="Clave para la prueba" autoComplete="off" spellCheck={false} type="password" value={testKey} disabled={running} onChange={(e) => { setTestKey(e.target.value); setResult(null); }} placeholder="odl_live_…" className={field + ' font-mono'} />}
              </div>
            )}
            <button type="button" disabled={running || (needsRoom && !roomCode) || (!request.public && useKey && !testKey.trim())} onClick={runRequest} className={primary}>
              <Play className="size-4" />{running ? 'Enviando…' : 'Enviar petición'}
            </button>
          </div>

          <div className="min-w-0 border-t lg:border-t-0 lg:border-l border-line dark:border-night-line bg-canvas dark:bg-night-2 p-5 sm:p-6">
            <h2 className="text-lg font-bold">Código para tu servidor</h2>
            <p className="mt-1 mb-4 text-sm text-body dark:text-slate-300">
              {request.public ? 'Copia el ejemplo y ejecútalo desde tu servidor.' : <>Guarda tu clave en la variable de entorno <code className="text-xs font-semibold">ODISEA_API_KEY</code> y ejecuta este ejemplo.</>}
            </p>
            <RequestExample request={request} />
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand dark:text-brand-sky hover:underline">
              Ver todas las rutas en OpenAPI <ArrowUpRight className="size-4" />
            </a>
          </div>
        </div>
        {result && (
          <div className="border-t border-line dark:border-night-line p-5 sm:px-6">
            <div role="status" className="mb-2 flex items-center gap-3 text-sm font-bold">
              Respuesta
              <span className={result.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>{result.status ? 'HTTP ' + result.status : 'Error de conexión'}</span>
            </div>
            <pre tabIndex={0} aria-label="Respuesta de la API" className="max-h-64 overflow-auto rounded-lg bg-night p-4 text-xs leading-relaxed text-slate-200">{result.text}</pre>
          </div>
        )}
      </section>
      <ApiKeys canManage={canManageKeys} />
    </div>
  );
}

function ApiKeys({ canManage }: { canManage: boolean }) {
  const [keys, setKeys] = useState<ApiKeyItem[] | null>(null);
  const [label, setLabel] = useState('');
  const [revealed, setRevealed] = useState<{ id: string; secretKey: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function loadKeys() {
    const data = await apiFetch<{ keys: ApiKeyItem[] }>('/api/developers/keys');
    setKeys(data.keys);
  }
  useEffect(() => { loadKeys().catch((err: Error) => setError(err.message)); }, []);

  async function createKey(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await apiFetch<ApiKeyItem & { secretKey: string }>('/api/developers/keys', { method: 'POST', body: JSON.stringify({ label: label.trim() }) });
      setRevealed({ id: data.id, secretKey: data.secretKey });
      setCopied(false);
      setLabel('');
      await loadKeys();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  async function revoke(key: ApiKeyItem) {
    if (!window.confirm(`¿Revocar «${key.label}»? Las aplicaciones que usan esta clave perderán el acceso.`)) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch('/api/developers/keys/' + encodeURIComponent(key.id), { method: 'DELETE' });
      if (revealed?.id === key.id) setRevealed(null);
      setKeys((current) => current?.filter((item) => item.id !== key.id) ?? null);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <section id="claves-api" className="scroll-mt-20 rounded-xl border border-line dark:border-night-line bg-white dark:bg-night-1 p-5 sm:p-6">
      <div className="flex items-center gap-2"><KeyRound className="size-5 text-brand dark:text-brand-sky" /><h2 className="text-lg font-bold">Claves de API</h2></div>
      <p className="mt-1 text-sm text-body dark:text-slate-300">{canManage ? 'Crea una clave para identificar tu aplicación cuando llame a la API.' : 'Pide a un administrador de tu organización una clave para tu servidor.'}</p>
      {canManage && !revealed && (
        <form onSubmit={createKey} className="mt-4 flex max-w-2xl flex-wrap items-end gap-2">
          <label className="min-w-[160px] flex-1 text-sm font-semibold">Nombre de la clave
            <input required maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ej. Campus virtual" className={field + ' mt-1.5 font-normal'} />
          </label>
          <button type="submit" disabled={busy || !label.trim()} className={primary}>Crear clave</button>
        </form>
      )}
      {revealed && (
        <div className="mt-4 space-y-2 rounded-lg border border-brand-line dark:border-night-line-strong bg-brand-soft dark:bg-night-3 p-4 text-sm">
          <p className="font-semibold">Guarda tu clave ahora. Solo se muestra una vez.</p>
          <code className="block select-all break-all">{revealed.secretKey}</code>
          <div className="flex flex-wrap gap-4">
            <button type="button" className="flex items-center gap-1 font-semibold text-brand dark:text-brand-sky cursor-pointer" onClick={async () => {
              const ok = await copyTextToClipboard(revealed.secretKey);
              setCopied(ok);
              if (!ok) setError('Selecciona la clave y cópiala manualmente.');
            }}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? 'Copiada' : 'Copiar clave'}</button>
            <button type="button" className="font-semibold cursor-pointer hover:underline" onClick={() => setRevealed(null)}>Ya la guardé</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {keys && keys.length > 0 && (
        <details className="mt-4 border-t border-line dark:border-night-line pt-3 text-sm">
          <summary className="w-fit cursor-pointer font-semibold">Ver claves activas ({keys.length})</summary>
          <ul className="mt-2 divide-y divide-line dark:divide-night-line">
            {keys.map((key) => <li key={key.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 break-words">{key.label} <code className="text-xs text-muted dark:text-slate-400">{key.prefix}</code></span>
              {canManage && <button type="button" disabled={busy} aria-label={'Revocar clave ' + key.label} className="inline-flex items-center gap-1 text-sm text-red-700 dark:text-red-300 cursor-pointer" onClick={() => revoke(key)}><Trash2 className="size-4" />Revocar</button>}
            </li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
