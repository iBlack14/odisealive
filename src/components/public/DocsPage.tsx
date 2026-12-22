import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Code2, Download, ExternalLink, GraduationCap, LayoutTemplate, Lock, Rocket, Webhook } from 'lucide-react';
import type { Locale } from '../../lib/i18n';
import { CodeBlock } from './CodeBlock';
import { WORDPRESS_PLUGIN_URL, type DocTopic, type PublicPageId } from './types';

interface DocsPageProps {
  topic: DocTopic;
  locale: Locale;
  onSelectTopic: (topic: DocTopic) => void;
  onNavigate: (page: PublicPageId, topic?: DocTopic) => void;
  onOpenAuth: (tab: 'login' | 'guest' | 'register') => void;
}

type ApiLang = 'php' | 'node' | 'python' | 'curl';

const H3 = ({ children }: { children: React.ReactNode }) => (
  <h3 className="font-display text-lg font-bold text-ink dark:text-white pt-3">{children}</h3>
);
const C = ({ children }: { children: React.ReactNode }) => (
  <code className="px-1.5 py-0.5 rounded bg-canvas dark:bg-night font-mono text-[0.85em] text-ink dark:text-slate-100 break-words">{children}</code>
);
const Steps = ({ items }: { items: React.ReactNode[] }) => (
  <ol className="list-decimal pl-5 space-y-2.5 marker:font-semibold marker:text-brand dark:marker:text-brand-sky">
    {items.map((item, i) => (
      <li key={i} className="pl-1.5">{item}</li>
    ))}
  </ol>
);
const Note = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-lg border border-brand-line dark:border-night-line-strong bg-brand-soft dark:bg-night-3 px-4 py-3 text-sm text-ink dark:text-slate-200">{children}</p>
);
const Table = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
  <div tabIndex={0} className="border border-line dark:border-night-line rounded-lg overflow-x-auto">
    <table className="w-full min-w-[480px] text-left text-sm">
      <thead className="bg-canvas dark:bg-night text-ink dark:text-white">
        <tr>{head.map((h) => <th key={h} className="py-2.5 px-4 font-semibold">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-line-soft dark:divide-night-line">
        {rows.map((row, i) => (
          <tr key={i}>{row.map((cell, j) => <td key={j} className="py-2.5 px-4 align-top">{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
  </div>
);

export function DocsPage({ topic, locale, onSelectTopic, onNavigate, onOpenAuth }: DocsPageProps) {
  const isEn = locale === 'en';
  const t = (es: string, en: string) => (isEn ? en : es);
  const [apiLang, setApiLang] = useState<ApiLang>('php');
  const origin = window.location.origin;

  const topics: Array<{ id: DocTopic; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'quickstart', label: t('Inicio rápido', 'Quickstart'), icon: Rocket },
    { id: 'wordpress', label: t('Plugin para WordPress', 'WordPress plugin'), icon: LayoutTemplate },
    { id: 'embed', label: t('SDK para tu web', 'Web SDK'), icon: Code2 },
    { id: 'api', label: 'REST API v1', icon: BookOpen },
    { id: 'webhooks', label: 'Webhooks', icon: Webhook },
    { id: 'lti', label: t('Moodle, Canvas y otros LMS', 'Moodle, Canvas & other LMS'), icon: GraduationCap },
    { id: 'security', label: t('Seguridad', 'Security'), icon: Lock },
  ];
  const index = topics.findIndex((item) => item.id === topic);
  const current = topics[index];

  function select(id: DocTopic) {
    onSelectTopic(id);
    window.scrollTo({ top: 0 });
  }

  const embedCode = `<div id="odisea-room" style="height: 640px"></div>
<script src="${origin}/embed-sdk/odisea-embed.js"></script>
<script>
  const sala = new OdiseaEmbed({
    container: '#odisea-room',
    roomCode: 'TU-CODIGO',
    token: 'TOKEN_DE_TU_SERVIDOR',
    layout: 'full'
  });

  sala.on('ready', ({ role }) => console.log('Dentro como', role));
  sala.on('left', () => sala.destroy());
</script>`;

  const apiExamples: Record<ApiLang, { label: string; code: string }> = {
    php: {
      label: 'PHP',
      code: `<?php
$ch = curl_init('${origin}/api/v1/embed-sessions');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_POST => true,
  CURLOPT_HTTPHEADER => [
    'Content-Type: application/json',
    'X-API-Key: ' . getenv('ODISEA_API_KEY'),
  ],
  CURLOPT_POSTFIELDS => json_encode([
    'roomCode' => 'TU-CODIGO',
    'participantName' => 'Camila Torres',
    'role' => 'participant',
    'origin' => 'https://campus.tu-dominio.com',
  ]),
]);
$session = json_decode(curl_exec($ch), true)['data'];
// $session['token'], $session['embedUrl']`,
    },
    node: {
      label: 'Node.js',
      code: `const res = await fetch('${origin}/api/v1/embed-sessions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-API-Key': process.env.ODISEA_API_KEY,
  },
  body: JSON.stringify({
    roomCode: 'TU-CODIGO',
    participantName: 'Camila Torres',
    role: 'participant',
    origin: 'https://campus.tu-dominio.com',
  }),
});
const { data } = await res.json();
// data.token, data.embedUrl`,
    },
    python: {
      label: 'Python',
      code: `import os, requests

res = requests.post(
    '${origin}/api/v1/embed-sessions',
    headers={'X-API-Key': os.environ['ODISEA_API_KEY']},
    json={
        'roomCode': 'TU-CODIGO',
        'participantName': 'Camila Torres',
        'role': 'participant',
        'origin': 'https://campus.tu-dominio.com',
    },
    timeout=10,
)
session = res.json()['data']  # token, embedUrl`,
    },
    curl: {
      label: 'cURL',
      code: `curl -X POST "${origin}/api/v1/embed-sessions" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: $ODISEA_API_KEY" \\
  -d '{
    "roomCode": "TU-CODIGO",
    "participantName": "Camila Torres",
    "role": "participant",
    "origin": "https://campus.tu-dominio.com"
  }'`,
    },
  };

  const webhookCode = `import crypto from 'node:crypto';

// rawBody: el cuerpo tal como llegó, antes de convertirlo a JSON
function esValido(rawBody, headers, secreto) {
  const ts = headers['x-odisea-timestamp'];
  const firma = headers['x-odisea-signature'].split('v1=')[1] ?? '';
  const esperada = crypto
    .createHmac('sha256', secreto)
    .update(ts + '.' + rawBody)
    .digest('hex');
  return firma.length === esperada.length
    && crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada));
}`;

  const content: Record<DocTopic, { intro: string; body: React.ReactNode }> = {
    quickstart: {
      intro: t('Crea tu organización y abre tu primera sala.', 'Create your organization and open your first room.'),
      body: (
        <>
          <Steps
            items={[
              t('Crea tu cuenta con Google o con tu correo.', 'Create your account with Google or email.'),
              t('Pulsa “Sala instantánea” o programa una sala. Cada sala tiene su código y su clave.', 'Start an instant room or schedule one. Each room has its own code and passcode.'),
              t('Comparte el código y la clave. Cada persona prueba su cámara y micrófono antes de entrar.', 'Share the code and passcode. Everyone checks camera and microphone before joining.'),
            ]}
          />
          <H3>{t('Elige cómo integrarla', 'Choose how to integrate it')}</H3>
          <Table
            head={[t('Tu caso', 'Your case'), t('Usa', 'Use')]}
            rows={(
              [
                [t('Tu web o cursos están en WordPress', 'Your site or courses run on WordPress'), 'wordpress'],
                [t('Tienes una web o aplicación propia', 'You have your own site or app'), 'embed'],
                [t('Quieres crear salas desde tu sistema', 'You want to create rooms from your system'), 'api'],
                [t('Usas Moodle, Canvas u otro LMS', 'You use Moodle, Canvas or another LMS'), 'lti'],
              ] as Array<[string, DocTopic]>
            ).map(([label, id]) => [
              label,
              <button type="button" onClick={() => select(id)} className="font-semibold text-brand dark:text-brand-sky hover:underline cursor-pointer">
                {topics.find((item) => item.id === id)!.label}
              </button>,
            ])}
          />
        </>
      ),
    },
    wordpress: {
      intro: t(
        'Tus alumnos entran a la clase en la misma página de la lección, con su cuenta de WordPress.',
        'Your students join the class on the lesson page itself, with their WordPress account.',
      ),
      body: (
        <>
          <a
            href={WORDPRESS_PLUGIN_URL}
            download
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-sm font-semibold"
          >
            <Download className="w-4 h-4" />
            {t('Descargar plugin (.zip)', 'Download plugin (.zip)')}
          </a>
          <H3>{t('Instalación', 'Installation')}</H3>
          <Steps
            items={[
              t('En WordPress, abre Plugins > Añadir nuevo > Subir plugin, elige el .zip y actívalo.', 'In WordPress, open Plugins > Add New > Upload Plugin, choose the .zip and activate it.'),
              t('En tu consola de Odisea Live, abre “API y Embed”, agrega el dominio de tu sitio y crea una clave de API.', 'In your Odisea Live console, open “API y Embed”, add your site domain and create an API key.'),
              t('En WordPress, abre “Odisea Live”, pega la clave y guarda. Verás el estado “Conectado”.', 'In WordPress, open “Odisea Live”, paste the key and save. You will see the “Connected” status.'),
              t('Crea una sala ahí mismo y añádela a tu lección.', 'Create a room right there and add it to your lesson.'),
            ]}
          />
          <H3>{t('Añadir la clase a una lección', 'Add the class to a lesson')}</H3>
          <p>{t('En el editor de bloques, busca “Clase en vivo Odisea” y elige la sala. En otros editores, pega el shortcode:', 'In the block editor, search for “Clase en vivo Odisea” and pick the room. In other editors, paste the shortcode:')}</p>
          <CodeBlock isEn={isEn} title="Shortcode" code={'[odisea_live code="TU-CODIGO" title="Matemática I" description="Martes, 7:00 p. m."]'} />
          <Table
            head={[t('Atributo', 'Attribute'), t('Qué hace', 'What it does')]}
            rows={[
              [<C>code</C>, t('Código de la sala. Obligatorio.', 'Room code. Required.')],
              [<C>title</C>, t('Título de la tarjeta.', 'Card title.')],
              [<C>description</C>, t('Texto breve, por ejemplo el horario.', 'Short text, such as the schedule.')],
              [<C>layout</C>, <><C>full</C> <C>sidebar</C> <C>video</C> <C>chat</C></>],
              [<C>height</C>, t('Alto en píxeles, de 420 a 1200.', 'Height in pixels, 420 to 1200.')],
            ]}
          />
          <H3>{t('Quién entra y con qué rol', 'Who joins and with which role')}</H3>
          <p>
            {t(
              'Entra como anfitrión quien tenga uno de los roles que marques en los ajustes y además pueda editar esa lección. Los demás entran como participantes. El acceso solo se entrega cuando WordPress muestra el contenido, así que se respetan las restricciones de tu LMS.',
              'People join as host when they have one of the roles selected in the settings and can also edit that lesson. Everyone else joins as a participant. Access is only issued when WordPress shows the content, so your LMS restrictions apply.',
            )}
          </p>
          <H3>{t('Compatibilidad', 'Compatibility')}</H3>
          <p>
            {t(
              'Funciona donde se puedan usar bloques o shortcodes. LearnDash, Tutor LMS, LearnPress, LifterLMS y Sensei los admiten en el contenido de sus lecciones. Requiere WordPress 6.0, PHP 7.4 y HTTPS.',
              'It works wherever blocks or shortcodes are allowed. LearnDash, Tutor LMS, LearnPress, LifterLMS and Sensei support them in lesson content. Requires WordPress 6.0, PHP 7.4 and HTTPS.',
            )}
          </p>
          <H3>{t('Clave fuera de la base de datos', 'Keep the key out of the database')}</H3>
          <CodeBlock isEn={isEn} title="wp-config.php" code={"define( 'ODISEA_LIVE_API_KEY', 'odl_live_...' );"} />
        </>
      ),
    },
    embed: {
      intro: t('Muestra una sala dentro de cualquier web con unas líneas de código.', 'Show a room inside any website with a few lines of code.'),
      body: (
        <>
          <Steps
            items={[
              t('Agrega el dominio de tu web en “API y Embed” de la consola.', 'Add your site domain under “API y Embed” in the console.'),
              <>{t('Pide un token desde tu servidor con ', 'Request a token from your server with ')}<C>POST /api/v1/embed-sessions</C>.</>,
              t('Inserta la sala en tu página con ese token.', 'Insert the room in your page with that token.'),
            ]}
          />
          <CodeBlock isEn={isEn} title="HTML" code={embedCode} />
          <Note>{t('El token dura 2 horas y es para una sola persona. Nunca pongas la clave de API en el navegador.', 'The token lasts 2 hours and is for one person. Never put the API key in the browser.')}</Note>
          <H3>{t('Diseños', 'Layouts')}</H3>
          <Table
            head={['layout', t('Qué muestra', 'What it shows')]}
            rows={[
              [<C>full</C>, t('Sala completa.', 'Full room.')],
              [<C>sidebar</C>, t('Vídeo con el panel lateral abierto.', 'Video with the side panel open.')],
              [<C>video</C>, t('Solo vídeo.', 'Video only.')],
              [<C>chat</C>, t('Solo chat, sin cámara ni micrófono.', 'Chat only, no camera or microphone.')],
            ]}
          />
          <H3>{t('Métodos', 'Methods')}</H3>
          <Table
            head={[t('Método', 'Method'), t('Acción', 'Action')]}
            rows={[
              [<C>sala.mute(true)</C>, t('Silencia o activa el micrófono.', 'Mutes or unmutes the microphone.')],
              [<C>sala.toggleChat()</C>, t('Abre o cierra el panel.', 'Opens or closes the panel.')],
              [<C>sala.setLayout('video')</C>, t('Cambia el diseño.', 'Changes the layout.')],
              [<C>sala.leave()</C>, t('Sale de la sala.', 'Leaves the room.')],
              [<C>sala.destroy()</C>, t('Quita la sala de la página.', 'Removes the room from the page.')],
            ]}
          />
          <H3>{t('Eventos', 'Events')}</H3>
          <Table
            head={[t('Evento', 'Event'), t('Datos', 'Data')]}
            rows={[
              [<C>ready</C>, <C>{'{ roomCode, role }'}</C>],
              [<C>recording_started</C>, <C>{'{ actor }'}</C>],
              [<C>left</C>, <C>{'{ roomCode }'}</C>],
            ]}
          />
        </>
      ),
    },
    api: {
      intro: t('Crea salas y accesos desde tu propio sistema, en cualquier lenguaje.', 'Create rooms and access from your own system, in any language.'),
      body: (
        <>
          <p>
            {t('Envía tu clave en la cabecera ', 'Send your key in the ')}<C>X-API-Key</C>
            {t(', siempre desde tu servidor. Este ejemplo pide el acceso de una persona a una sala:', ' header, always from your server. This example requests one person’s access to a room:')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(apiExamples) as ApiLang[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={apiLang === key}
                onClick={() => setApiLang(key)}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold border cursor-pointer ${
                  apiLang === key
                    ? 'bg-brand border-brand text-white'
                    : 'border-line dark:border-night-line-strong text-body dark:text-slate-300 hover:border-brand'
                }`}
              >
                {apiExamples[key].label}
              </button>
            ))}
          </div>
          <CodeBlock isEn={isEn} title="POST /api/v1/embed-sessions" code={apiExamples[apiLang].code} />
          <H3>{t('Rutas', 'Endpoints')}</H3>
          <Table
            head={[t('Ruta', 'Endpoint'), t('Para qué sirve', 'What it does')]}
            rows={[
              [<C>GET /rooms</C>, t('Lista tus salas.', 'Lists your rooms.')],
              [<C>POST /rooms</C>, t('Crea una sala y devuelve su clave.', 'Creates a room and returns its passcode.')],
              [<C>GET · PATCH · DELETE /rooms/:code</C>, t('Consulta, cambia o elimina una sala.', 'Reads, updates or deletes a room.')],
              [<C>POST /embed-sessions</C>, t('Acceso para incrustar la sala en un dominio autorizado.', 'Access to embed the room on an allowed domain.')],
              [<C>POST /rooms/:code/tokens</C>, t('Acceso para web o Android, de 5 minutos a 24 horas.', 'Access for web or Android, 5 minutes to 24 hours.')],
              [<C>GET /rooms/:code/participants</C>, t('Personas conectadas ahora.', 'People connected right now.')],
              [<C>POST /rooms/:code/moderate</C>, t('Silencia, expulsa o cambia roles.', 'Mutes, removes or changes roles.')],
              [<C>GET /attendance</C>, t('Asistencia registrada.', 'Recorded attendance.')],
              [<C>GET /recordings</C>, t('Grabaciones.', 'Recordings.')],
            ]}
          />
          <p>{t('Todas empiezan por ', 'All start with ')}<C>/api/v1</C>. {t('Roles disponibles: ', 'Available roles: ')}<C>host</C> <C>cohost</C> <C>panelist</C> <C>participant</C> <C>viewer</C> <C>interpreter</C></p>
          <H3>{t('Errores', 'Errors')}</H3>
          <Table
            head={[t('Código', 'Code'), t('Causa', 'Cause')]}
            rows={[
              ['401', t('Clave de API incorrecta o revocada.', 'Wrong or revoked API key.')],
              ['403', t('Dominio no autorizado.', 'Domain not allowed.')],
              ['404', t('La sala no existe en tu organización.', 'The room does not exist in your organization.')],
              ['429', t('Demasiadas solicitudes. Espera unos segundos y reintenta.', 'Too many requests. Wait a few seconds and retry.')],
            ]}
          />
        </>
      ),
    },
    webhooks: {
      intro: t('Recibe un aviso en tu servidor cuando algo pasa en una sala.', 'Get notified on your server when something happens in a room.'),
      body: (
        <>
          <Table
            head={[t('Evento', 'Event'), t('Cuándo se envía', 'When it is sent')]}
            rows={[
              [<C>room.started</C>, t('Entra la primera persona.', 'The first person joins.')],
              [<C>room.ended</C>, t('Sale la última persona.', 'The last person leaves.')],
              [<C>participant.joined</C>, t('Entra una persona.', 'Someone joins.')],
              [<C>participant.left</C>, t('Sale una persona, con su duración.', 'Someone leaves, with their duration.')],
              [<C>hand.raised</C>, t('Alguien levanta la mano.', 'Someone raises a hand.')],
              [<C>poll.ended</C>, t('Termina una encuesta.', 'A poll ends.')],
              [<C>recording.ready</C>, t('Hay una grabación disponible.', 'A recording is available.')],
            ]}
          />
          <H3>{t('Comprueba la firma', 'Verify the signature')}</H3>
          <p>
            {t('Cada aviso llega con ', 'Each notification arrives with ')}<C>X-Odisea-Timestamp</C> {t('y', 'and')} <C>X-Odisea-Signature</C>
            {t('. Compruébalas antes de usar los datos:', '. Check them before using the data:')}
          </p>
          <CodeBlock isEn={isEn} title="Node.js" code={webhookCode} />
        </>
      ),
    },
    lti: {
      intro: t('Qué camino usar según tu campus virtual.', 'Which path to use for your virtual campus.'),
      body: (
        <>
          <Table
            head={['LMS', t('Cómo integrarlo', 'How to integrate it')]}
            rows={[
              [t('LMS en WordPress', 'WordPress LMS'), t('Con el plugin: la clase se abre dentro de la lección.', 'With the plugin: the class opens inside the lesson.')],
              [t('LMS propio o a medida', 'Custom LMS'), t('Con el SDK y la API: tu servidor pide el acceso de cada alumno.', 'With the SDK and API: your server requests each student’s access.')],
              ['Moodle, Canvas', t('Agrega el enlace de la sala como actividad de tipo URL. Cada alumno escribe su nombre y la clave.', 'Add the room link as a URL activity. Each student enters their name and the passcode.')],
            ]}
          />
          <div className="flex flex-wrap gap-3">
            {(['wordpress', 'embed'] as const).map((id) => (
              <button key={id} type="button" onClick={() => select(id)} className="px-4 py-2 rounded-lg border border-line dark:border-night-line-strong text-sm font-semibold text-brand dark:text-brand-sky hover:border-brand cursor-pointer">
                {topics.find((item) => item.id === id)!.label}
              </button>
            ))}
          </div>
          <H3>LTI 1.3</H3>
          <p>
            {t(
              'La consola incluye un simulador para ver cómo se asignan los roles de docente y estudiante. El lanzamiento directo desde Moodle o Canvas todavía no está disponible.',
              'The console includes a simulator that shows how teacher and student roles are assigned. Direct launch from Moodle or Canvas is not available yet.',
            )}
          </p>
        </>
      ),
    },
    security: {
      intro: t('Cómo se protegen tus salas y tus datos.', 'How your rooms and data are protected.'),
      body: (
        <>
          <Table
            head={[t('Protección', 'Protection'), t('Cómo funciona', 'How it works')]}
            rows={[
              [t('Clave de sala', 'Room passcode'), t('Se guarda cifrada con scrypt y se pide a quien entra desde fuera.', 'Stored hashed with scrypt and required from external guests.')],
              [t('Organizaciones separadas', 'Separate organizations'), t('Salas, grabaciones, asistencia y claves pertenecen a una sola organización.', 'Rooms, recordings, attendance and keys belong to a single organization.')],
              [t('Dominios autorizados', 'Allowed domains'), t('Solo se emiten accesos para incrustar en los dominios de tu lista.', 'Embed access is only issued for the domains on your list.')],
              [t('Accesos temporales', 'Temporary access'), t('Cada token está firmado, caduca y sirve para una sala y un rol.', 'Each token is signed, expires and is valid for one room and role.')],
              ['Webhooks', t('Firmados con HMAC-SHA256. No se envían a redes privadas.', 'Signed with HMAC-SHA256. Never sent to private networks.')],
            ]}
          />
          <button type="button" onClick={() => onNavigate('seguridad')} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand dark:text-brand-sky hover:underline cursor-pointer">
            {t('Ver la página de seguridad', 'See the security page')}
            <ArrowRight className="w-4 h-4" />
          </button>
        </>
      ),
    },
  };

  const previous = topics[index - 1];
  const next = topics[index + 1];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-6 lg:gap-14 items-start">
      <aside className="min-w-0 lg:sticky lg:top-24">
        <p className="hidden lg:block px-3 pb-3 font-display text-base font-bold text-ink dark:text-white">{t('Documentación', 'Documentation')}</p>
        <label className="lg:hidden block">
          <span className="block pb-1.5 text-sm font-semibold text-ink dark:text-white">{t('Documentación', 'Documentation')}</span>
          <select
            value={topic}
            onChange={(e) => select(e.target.value as DocTopic)}
            className="w-full px-3 py-2.5 rounded-lg border border-line dark:border-night-line-strong bg-white dark:bg-night-2 text-sm text-ink dark:text-white"
          >
            {topics.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <nav aria-label={t('Temas', 'Topics')} className="hidden lg:block space-y-0.5">
          {topics.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={topic === id ? 'page' : undefined}
              onClick={() => select(id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-left transition-colors cursor-pointer ${
                topic === id
                  ? 'bg-brand-soft dark:bg-night-3 text-brand dark:text-brand-sky'
                  : 'text-body dark:text-slate-300 hover:bg-white dark:hover:bg-night-2 hover:text-ink dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </button>
          ))}
        </nav>
        <div className="hidden lg:block mt-5 pt-5 px-3 space-y-3 border-t border-line dark:border-night-line text-sm font-semibold">
          <button type="button" onClick={() => onOpenAuth('register')} className="flex items-center gap-2 text-brand dark:text-brand-sky hover:underline cursor-pointer">
            {t('Obtener clave de API', 'Get an API key')}
            <ArrowRight className="w-4 h-4" />
          </button>
          <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="flex items-center gap-2 text-body dark:text-slate-300 hover:text-brand">
            OpenAPI (.json)
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </aside>

      <article className="min-w-0 max-w-3xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-ink dark:text-white [text-wrap:balance]">{current.label}</h1>
        <p className="mt-3 text-lg text-body dark:text-slate-300">{content[topic].intro}</p>
        <div className="mt-8 space-y-5 text-[15px] leading-relaxed text-body dark:text-slate-300">{content[topic].body}</div>

        <nav aria-label={t('Página anterior y siguiente', 'Previous and next page')} className="mt-12 pt-6 border-t border-line dark:border-night-line flex flex-wrap justify-between gap-3 text-sm font-semibold text-brand dark:text-brand-sky">
          {previous ? (
            <button type="button" onClick={() => select(previous.id)} className="inline-flex items-center gap-2 hover:underline cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
              {previous.label}
            </button>
          ) : <span />}
          {next && (
            <button type="button" onClick={() => select(next.id)} className="inline-flex items-center gap-2 hover:underline cursor-pointer">
              {next.label}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </nav>
      </article>
    </div>
  );
}
