import { fileURLToPath } from 'node:url';
import { MIN_PLAYERS } from '../shared/constants';
import { createApp } from './app';

const port = Number(process.env.PORT) || 3001;
const origins = process.env.CLIENT_ORIGIN?.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

const app = createApp({
  // Next to dist/server/index.js once built. In development Vite serves the client instead.
  staticDir: fileURLToPath(new URL('../client', import.meta.url)),
  corsOrigin: origins?.includes('*') ? '*' : origins,
  minPlayers: Math.max(2, Number(process.env.MIN_PLAYERS) || MIN_PLAYERS),
});
await app.listen(port);
console.log(`Blend In server listening on http://localhost:${port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)));
}
