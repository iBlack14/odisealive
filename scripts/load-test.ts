import { WebSocket } from 'ws';

const baseUrl = process.env.LOAD_TEST_URL || 'http://127.0.0.1:3000';
const wsBase = baseUrl.replace(/^http/, 'ws');
const clientsCount = Number(process.argv.find((a) => a.startsWith('--clients='))?.split('=')[1] || 15);

async function runLoadTest() {
  const latencies: number[] = [];
  let connected = 0;

  // Obtain demo room join tokens
  const tokens: string[] = [];
  for (let i = 0; i < clientsCount; i++) {
    const res = await fetch(`${baseUrl}/api/rooms/ODI-CLOUD-01/join-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `LoadUser-${i + 1}` }),
    });
    if (!res.ok) throw new Error(`Failed minting token: ${res.status}`);
    const json = (await res.json()) as { joinToken: string };
    tokens.push(json.joinToken);
  }

  await Promise.all(
    tokens.map(
      (tok) =>
        new Promise<void>((resolve) => {
          const t0 = performance.now();
          const ws = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(tok)}`);
          ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'room:init') {
              latencies.push(Math.round(performance.now() - t0));
              connected += 1;
              ws.send(JSON.stringify({ type: 'ping' }));
            } else if (msg.type === 'pong') {
              ws.close();
              resolve();
            }
          });
          ws.on('error', () => resolve());
          setTimeout(() => {
            ws.close();
            resolve();
          }, 5000);
        }),
    ),
  );

  const avg = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const max = latencies.length ? Math.max(...latencies) : 0;
  console.log(
    JSON.stringify(
      {
        targetRoom: 'ODI-CLOUD-01',
        requestedClients: clientsCount,
        connectedClients: connected,
        avgHandshakeMs: avg,
        maxHandshakeMs: max,
      },
      null,
      2,
    ),
  );
}

runLoadTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
