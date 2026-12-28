import { randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import sirv from 'sirv';
import { Server } from 'socket.io';
import { CODE_ALPHABET, CODE_LENGTH, TICK_RATE } from '../shared/constants';
import type { ClientToServer, Result, Seat, ServerToClient } from '../shared/protocol';
import { DEFAULT_OPTIONS, Room, type GameSocket, type RoomOptions } from './room';

export interface AppOptions extends Partial<RoomOptions> {
  /** Built client to serve, if there is one. */
  staticDir?: string;
  /** Origins allowed to connect when the client is hosted elsewhere. */
  corsOrigin?: string[] | '*';
}

const MAX_ROOMS = 500;
const EMPTY_ROOM_SECONDS = 300;

export function createApp({ staticDir, corsOrigin, ...roomOptions }: AppOptions = {}) {
  const options: RoomOptions = { ...DEFAULT_OPTIONS, ...roomOptions };
  const rooms = new Map<string, Room>();
  const files = staticDir && existsSync(join(staticDir, 'index.html')) ? sirv(staticDir, {
    single: true,
    gzip: true,
    setHeaders: (res, path) => {
      // Built assets carry a content hash in their name; the page itself must stay fresh.
      res.setHeader('cache-control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }) : null;

  const http = createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    const notFound = () => {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Blend In game server is running.');
    };
    if (files) files(req, res, notFound);
    else notFound();
  });

  const io = new Server<ClientToServer, ServerToClient>(http, {
    cors: corsOrigin ? { origin: corsOrigin } : undefined,
    maxHttpBufferSize: 10_000,
    pingInterval: 5000,
    pingTimeout: 8000,
  });

  const newCode = () => {
    let code: string;
    do code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    while (rooms.has(code));
    return code;
  };

  io.on('connection', (socket: GameSocket) => {
    socket.data.room = null;
    const room = (): Room | null => socket.data.room;
    const me = (): string => socket.data.playerId;
    const leave = () => room()?.leave(me());

    // Slows down anyone guessing room codes.
    let attempts = 0;
    let since = Date.now();
    const seat = (cb: unknown, make: () => Result<Seat>) => {
      if (typeof cb !== 'function') return;
      if (Date.now() - since > 60_000) {
        attempts = 0;
        since = Date.now();
      }
      if (++attempts > 20) cb({ ok: false, error: 'Too many attempts. Wait a minute and try again.' });
      else cb(make());
    };
    const find = (code: unknown) => rooms.get(String(code ?? '').toUpperCase());

    socket.on('create', (p, cb) => seat(cb, () => {
      if (rooms.size >= MAX_ROOMS) return { ok: false, error: 'The server is full right now. Try again later.' };
      leave();
      const r = new Room(newCode(), options, p?.mode === 'assassin' ? 'assassin' : 'blend-in');
      const result = r.join(socket, p?.name);
      if (result.ok) rooms.set(r.code, r);
      return result;
    }));
    socket.on('join', (p, cb) => seat(cb, () => {
      const r = find(p?.code);
      if (!r) return { ok: false, error: 'No room with that code. Check it with your host.' };
      leave();
      return r.join(socket, p.name);
    }));
    socket.on('resume', (p, cb) => seat(cb, () => {
      const r = find(p?.code);
      return r ? r.resume(socket, p.token, p.takeover === true) : { ok: false, error: 'That room has closed.' };
    }));
    socket.on('leave', leave);
    socket.on('ready', (ready) => room()?.setReady(me(), ready === true));
    socket.on('settings', (s) => room()?.setSettings(me(), s));
    socket.on('start', (cb) => {
      if (typeof cb === 'function') cb(room()?.start(me()) ?? { ok: false, error: 'You are not in a room.' });
    });
    socket.on('practice', (as, cb) => {
      if (typeof cb !== 'function') return;
      if (as !== 'detective' && as !== 'undercover' && as !== 'explore') return cb({ ok: false, error: 'Pick a side first.' });
      cb(room()?.practice(me(), as) ?? { ok: false, error: 'You are not in a room.' });
    });
    socket.on('toLobby', () => room()?.toLobby(me()));
    socket.on('kick', (id) => room()?.kick(me(), id));
    socket.on('input', (seq, dir, press) => room()?.input(me(), seq, dir, press));
    socket.on('vent', (to, cb) => {
      if (typeof cb === 'function') cb(room()?.vent(me(), to) ?? { ok: false, error: 'You are not in a room.' });
    });
    socket.on('tag', (entity, cb) => {
      if (typeof cb === 'function') cb(room()?.tag(me(), entity) ?? { ok: false, error: 'You are not in a room.' });
    });
    socket.on('shoot', (yaw, pitch, cb) => {
      if (typeof cb === 'function') cb(room()?.shoot(me(), yaw, pitch) ?? { ok: false, error: 'You are not in a room.' });
    });
    socket.on('disconnect', () => room()?.disconnect(me(), socket));
  });

  // Fixed-rate loop. Catches up after short stalls, gives up on long ones.
  const stepMs = 1000 / TICK_RATE;
  let next = performance.now() + stepMs;
  const loop = setInterval(() => {
    const now = performance.now();
    if (now - next > 250) next = now;
    while (next <= now) {
      next += stepMs;
      for (const r of rooms.values()) r.tick();
    }
  }, stepMs / 3);
  const housekeeping = setInterval(() => {
    for (const [code, r] of rooms) {
      r.everySecond();
      if (r.players.length === 0 || r.empty > EMPTY_ROOM_SECONDS) rooms.delete(code);
    }
  }, 1000);

  return {
    http,
    io,
    rooms,
    listen: (port: number) => new Promise<number>((resolve) => {
      http.listen(port, () => resolve((http.address() as { port: number }).port));
    }),
    close: async () => {
      clearInterval(loop);
      clearInterval(housekeeping);
      await io.close();
    },
  };
}
