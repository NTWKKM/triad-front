import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTriadServer } from './app.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(currentDir, '../../client/dist');

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
const server = createTriadServer({ clientDistDir });

server
  .listen(port, host)
  .then(({ httpUrl, wsUrl }) => {
    console.log(`[triad-front/server] Listening on ${httpUrl} (WS: ${wsUrl})`);
  })
  .catch((err) => {
    console.error('[triad-front/server] Failed to start:', err);
    process.exit(1);
  });
