/** Starts a real server for each test and connects headless players to it over WebSockets. */
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, expect } from 'vitest';
import { SETTING_LIMITS, type GameMode } from '../shared/constants';
import type { ClientToServer, GameEvent, PracticeRole, PrivateRole, Result, Reveal, RoomState, Seat, ServerToClient } from '../shared/protocol';
import { decodeSnapshot, type Snapshot } from '../shared/snapshot';
import { dirOf } from '../shared/sim';
import { worldOf } from '../shared/maps';
import { createApp } from '../server/app';
import type { Round } from '../server/round';

type Sock = Socket<ServerToClient, ClientToServer>;
let app: ReturnType<typeof createApp>;
let port: number;
let clients: Client[] = [];

/** A headless player that talks to the server over a genuine WebSocket. */
export class Client {
  sock: Sock;
  seat!: Seat;
  room!: RoomState;
  role!: PrivateRole;
  snap: Snapshot | null = null;
  self: unknown = null;
  reveal: Reveal | null = null;
  events: GameEvent[] = [];
  closed = '';
  /** Every message received, for checking what leaks. */
  log: [string, unknown][] = [];
  seq = 0;

  constructor(readonly name: string) {
    this.sock = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.sock.onAny((name, data) => { if (name !== 'snap') this.log.push([name, data]); });
    this.sock.on('room', (r) => { this.room = r; });
    this.sock.on('role', (r) => { this.role = r; });
    this.sock.on('snap', (d, self) => { this.snap = decodeSnapshot(d); this.self = self; });
    this.sock.on('reveal', (r) => { this.reveal = r; });
    this.sock.on('event', (e) => this.events.push(e));
    this.sock.on('closed', (r) => { this.closed = r; });
    clients.push(this);
  }
  private keep(r: Result<Seat>) { if (r.ok) this.seat = r; return r; }
  create = async (mode?: GameMode) => this.keep(await this.sock.emitWithAck('create', { name: this.name, mode }));
  join = async (code: string) => this.keep(await this.sock.emitWithAck('join', { name: this.name, code }));
  resume = async (seat: Seat, takeover = true) => this.keep(await this.sock.emitWithAck('resume', { ...seat, takeover }));
  start = () => this.sock.emitWithAck('start');
  practice = (as: PracticeRole) => this.sock.emitWithAck('practice', as);
  at(entity: number) { return this.snap!.entities.find((e) => e.id === entity); }

  /** Walks to a character with ordinary inputs, one per tick, and tags it. */
  async hunt(entity: number): Promise<Result> {
    for (let i = 0; i < 1200; i++) {
      const me = this.at(this.role.entity!);
      const target = this.at(entity);
      if (me && target) {
        if (Math.hypot(me.x - target.x, me.z - target.z) < 2.5) {
          const r = await this.sock.emitWithAck('tag', entity);
          if (r.ok || !r.error.startsWith('Catch')) return r;
        }
        const wp = worldOf(this.room.round!.map).nav.findPath(me.x, me.z, target.x, target.z)[0] ?? target;
        this.sock.emit('input', ++this.seq, dirOf(Math.atan2(wp.z - me.z, wp.x - me.x)), 0);
      }
      await sleep(33);
    }
    throw new Error('never reached the target');
  }
}

/** Peeks at the server for the characters of computer players, which clients are never told. */
export const computers = (code: string) => {
  const { round } = app.rooms.get(code) as unknown as { round: Round };
  return [...round.parts.values()].filter((p) => p.computer).map((p) => p.entity);
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(test: () => unknown, what: string, ms = 8000) {
  const end = Date.now() + ms;
  while (!test()) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await sleep(10);
  }
}
export async function lobby(names: string[]) {
  const list = names.map((n) => new Client(n));
  const r = await list[0].create();
  if (!r.ok) throw new Error(r.error);
  for (const c of list.slice(1)) {
    expect(await c.join(r.code)).toMatchObject({ ok: true });
    c.sock.emit('ready', true);
  }
  await until(() => list.every((c) => c.room?.players.length === names.length && c.room.players.filter((p) => p.ready).length === names.length - 1), 'everyone in the lobby');
  return list;
}
export async function playing(names: string[]) {
  const list = await lobby(names);
  expect(await list[0].start()).toEqual({ ok: true });
  await until(() => list.every((c) => c.room.phase === 'playing' && c.snap?.entities.length), 'the round to start');
  return { list, det: list.find((c) => c.role.role === 'detective')!, under: list.filter((c) => c.role.role === 'undercover') };
}

beforeEach(async () => {
  app = createApp({
    countdown: 0.5, roundGrace: 2, lobbyGrace: 2,
    limits: { ...SETTING_LIMITS, duration: { min: 3, max: 600, step: 1 } },
  });
  port = await app.listen(0);
});
afterEach(async () => {
  for (const c of clients) c.sock.disconnect();
  clients = [];
  await app.close();
});
