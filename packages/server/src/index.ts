import { createTriadServer } from './app.js';

const port = Number(process.env.PORT ?? 2567);
const server = createTriadServer();

server
  .listen(port)
  .then(({ httpUrl, wsUrl }) => {
    console.log(`[triad-front/server] Listening on ${httpUrl} (WS: ${wsUrl})`);
  })
  .catch((err) => {
    console.error('[triad-front/server] Failed to start:', err);
    process.exit(1);
  });
