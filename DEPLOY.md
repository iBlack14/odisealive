# Guía de Despliegue, Red, Escalado y Operación — Odisea Live (OdiseaCloud)

## 1. Requisitos de servidor y puertos de red
- **Node.js 22+** (incluye `node:sqlite` nativo y soporte ESM/TypeScript con `tsx`).
- **Puertos TCP**:
  - `80` / `443`: Proxy inverso (Nginx / Caddy / Traefik) con TLS obligatorio para habilitar `getUserMedia` (cámara/micrófono) y WebSockets seguros (`wss://`).
  - `3000`: Servidor HTTP + WebSocket de Odisea Live (interno detrás del proxy inverso).
- **Puertos para WebRTC / Coturn (redes móviles y NAT estricto)**:
  - `3478/TCP` y `3478/UDP`: STUN/TURN.
  - `5349/TCP`: TURNS (TLS).
  - `49152-65535/UDP`: Rango de puertos de medios WebRTC.

## 2. Instalación rápida y repetible
1. Copia `.env.example` a `.env` y define `GEMINI_API_KEY`, `APP_URL`, `SESSION_SECRET`, `WEBHOOK_SIGNING_SECRET` y las credenciales de tu servidor `TURN_SERVER_URL`.
2. Instala dependencias: `npm ci`
3. Compila el frontend de producción: `npm run build`
4. Inicia el servicio en producción: `NODE_ENV=production npm start`

## 3. Entornos separados y actualizaciones sin corte
- Mantén archivos `.env.staging` y `.env.production` separados.
- Usa un balanceador con **drenaje de conexiones (graceful draining)** en dos instancias (Blue/Green): las salas activas permanecen en la instancia A hasta finalizar mientras los nuevos enlaces entran a la instancia B.

## 4. Escalado horizontal (SFU / WebSockets)
- Para superar las 500 personas simultáneas en una misma sala (modo Webinar), conecta un clúster SFU (LiveKit/Mediasoup) detrás del token de sala emitido por `/api/rooms/:code/join-token` y sincroniza el bus de eventos WebSocket mediante Redis Pub/Sub.

## 5. Copias de seguridad y recuperación ante fallos
- La base de datos SQLite en modo WAL (`data/odisea.db`) permite copias en caliente consistentes:
  `sqlite3 data/odisea.db ".backup '/backups/odisea-$(date +%F).db'"`
- Programa respaldo diario automático hacia almacenamiento compatible con S3 (ej. Cloudflare R2 o AWS S3 en `sa-east-1` / `us-east-1`).

## 6. Pruebas de carga
Ejecuta la prueba de carga WebSocket incluida para validar latencia y concurrencia:
`npx tsx scripts/load-test.ts --rooms=5 --clients=25`
