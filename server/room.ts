import { randomBytes, randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io';
import {
  COMPUTER_FRIENDS, COMPUTER_HIDERS, DEFAULT_SETTINGS, detectivesFor, HEADINGS, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, SETTING_LIMITS, SNAPSHOT_EVERY, SWITCHES,
  type GameMode, type SettingLimits, type Settings,
} from '../shared/constants';
import { WORLDS } from '../shared/maps';
import { FULL_FORCE, Press, THROW } from '../shared/protocol';
import type {
  ClientToServer, GameEvent, Phase, PracticeRole, PrivateRole, PublicPlayer, Result, Reveal, RoomState, Seat, ServerToClient,
} from '../shared/protocol';
import { Round } from './round';
import { AssassinRound } from './assassin';

export type GameSocket = Socket<ClientToServer, ServerToClient>;

export interface RoomOptions {
  minPlayers: number;
  limits: SettingLimits;
  countdown?: number;
  /** Seconds a player may be disconnected mid-round before their character is given up. */
  roundGrace: number;
  /** Seconds a disconnected player keeps their place in the lobby. */
  lobbyGrace: number;
}
export const DEFAULT_OPTIONS: RoomOptions = { minPlayers: MIN_PLAYERS, limits: SETTING_LIMITS, roundGrace: 30, lobbyGrace: 60 };

interface Player {
  id: string;
  token: string;
  name: string;
  socket: GameSocket | null;
  ready: boolean;
  score: number;
  detectiveCount: number;
  /** Seconds since the connection dropped. */
  away: number;
}

const HIDERS = ['Beep', 'Boop', 'Bop'];
const DETECTIVES = ['Inspector Clank', 'Sergeant Sprocket', 'Constable Cog', 'Officer Bolt'];

export function cleanName(raw: unknown): string {
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

export class Room {
  readonly players: Player[] = [];
  settings: Settings;
  /** Seconds with nobody connected. */
  empty = 0;
  private hostId = '';
  private round: Round | AssassinRound | null = null;
  private roundNumber = 0;
  private lastReveal: Reveal | null = null;

  constructor(readonly code: string, private readonly options: RoomOptions, readonly mode: GameMode = 'blend-in') {
    this.settings = { ...DEFAULT_SETTINGS };
    this.updateSettings(DEFAULT_SETTINGS);
  }

  get phase(): Phase {
    return this.round ? this.round.phase : 'lobby';
  }

  // ---- Joining, leaving, reconnecting ----

  join(socket: GameSocket, rawName: unknown): Result<Seat> {
    const base = cleanName(rawName);
    if (!base) return { ok: false, error: 'Pick a nickname first.' };
    if (this.players.length >= MAX_PLAYERS) return { ok: false, error: `That room is full (${MAX_PLAYERS} players).` };
    let name = base;
    for (let n = 2; this.players.some((p) => p.name.toLowerCase() === name.toLowerCase()); n++) {
      name = `${base.slice(0, NAME_MAX - 1 - String(n).length)} ${n}`;
    }
    const player: Player = {
      id: randomUUID().slice(0, 8), token: randomBytes(18).toString('base64url'), name,
      socket: null, ready: false, score: 0, detectiveCount: 0, away: 0,
    };
    this.players.push(player);
    if (!this.hostId) this.hostId = player.id;
    if (this.round?.mode === 'assassin') this.round.join(player.id);
    this.attach(player, socket);
    return { ok: true, code: this.code, token: player.token, playerId: player.id };
  }

  resume(socket: GameSocket, token: unknown, takeover: boolean): Result<Seat> {
    const player = this.players.find((p) => p.token === token);
    if (!player) return { ok: false, error: 'Your seat in that room has expired.' };
    if (player.socket && player.socket !== socket) {
      if (!takeover) return { ok: false, error: 'You are already in that room in another tab.' };
      const old = player.socket;
      player.socket = null;
      old.data.room = null;
      old.emit('closed', 'You joined from another tab.');
    }
    this.attach(player, socket);
    this.round?.takeControl(player.id);
    return { ok: true, code: this.code, token: player.token, playerId: player.id };
  }

  private attach(player: Player, socket: GameSocket) {
    player.socket = socket;
    player.away = 0;
    socket.data.room = this;
    socket.data.playerId = player.id;
    this.empty = 0;
    if (!this.players.find((p) => p.id === this.hostId)?.socket) this.hostId = player.id;
    // The state goes out after the join acknowledgement so the client knows who it is first.
    queueMicrotask(() => {
      if (player.socket !== socket) return;
      this.sendRole(player);
      if (this.lastReveal) socket.emit('reveal', this.lastReveal);
      this.broadcast();
    });
  }

  disconnect(playerId: string, socket: GameSocket) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player || player.socket !== socket) return;
    player.socket = null;
    player.away = 0;
    player.ready = false;
    this.round?.autopilot(player.id);
    if (this.round?.mode === 'blend-in' && this.round.phase !== 'reveal' && this.round.detectives.some((d) => d.playerId === player.id && !d.left)) {
      this.event({ type: 'notice', text: `${player.name}, a detective, lost connection. Waiting up to ${this.options.roundGrace} seconds.` });
    }
    this.migrateHost();
    this.broadcast();
  }

  leave(playerId: string) {
    const i = this.players.findIndex((p) => p.id === playerId);
    if (i < 0) return;
    const [player] = this.players.splice(i, 1);
    if (player.socket) player.socket.data.room = null;
    this.names.set(player.id, player.name);
    this.dropFromRound(player);
    this.migrateHost();
    this.broadcast();
  }

  kick(byId: string, playerId: string) {
    if (byId !== this.hostId || playerId === byId) return;
    this.players.find((p) => p.id === playerId)?.socket?.emit('closed', 'The host removed you from the room.');
    this.leave(playerId);
  }

  private readonly names = new Map<string, string>();
  private readonly nameOf = (id: string) => this.players.find((p) => p.id === id)?.name ?? this.names.get(id) ?? 'Someone';
  /** Something public changed during a tick and has not been sent out yet. */
  private stale = false;

  private dropFromRound(player: Player) {
    const round = this.round;
    if (round?.mode === 'assassin') {
      if (round.phase === 'playing') round.abandon(player.id);
      return;
    }
    const part = round?.parts.get(player.id);
    if (!round || !part || part.left || round.phase === 'reveal') return;
    const prisoner = part.custody !== null;
    round.abandon(player.id);
    this.event({ type: 'notice', text: part.detective ? `${player.name}, a detective, left the round.` : prisoner ? `${player.name} left.` : `${player.name} left. Their character is now a genuine NPC.` });
    // Whoever they were hiding with has one friend fewer in the crowd.
    if (!part.detective) for (const p of this.players) this.sendRole(p);
    this.settleRound();
  }

  private migrateHost() {
    if (this.players.find((p) => p.id === this.hostId)?.socket) return;
    const next = this.players.find((p) => p.socket) ?? this.players[0];
    if (next) this.hostId = next.id;
  }

  // ---- Lobby ----

  setReady(playerId: string, ready: boolean) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || (this.phase !== 'lobby' && this.phase !== 'reveal')) return;
    p.ready = ready;
    this.broadcast();
  }

  setSettings(playerId: string, patch: Partial<Settings>) {
    if (playerId !== this.hostId || (this.phase !== 'lobby' && this.phase !== 'reveal')) return;
    this.updateSettings(patch);
    this.broadcast();
  }

  private updateSettings(patch: Partial<Settings>) {
    if (typeof patch?.map === 'string' && Object.hasOwn(WORLDS, patch.map)) this.settings.map = patch.map;
    for (const key of SWITCHES) if (typeof patch?.[key] === 'boolean') this.settings[key] = patch[key];
    for (const key of ['duration', 'npcCount', 'guesses', 'giggles', 'detectives', 'camping'] as const) {
      const v: unknown = patch?.[key];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const { min, max, step } = this.options.limits[key];
      this.settings[key] = Math.max(min, Math.min(max, min + Math.round((v - min) / step) * step));
    }
  }

  start(playerId: string): Result {
    if (playerId !== this.hostId) return { ok: false, error: 'Only the host can start.' };
    if (this.phase !== 'lobby' && this.phase !== 'reveal') return { ok: false, error: 'A round is already running.' };
    const here = this.players.filter((p) => p.socket);
    if (here.length < this.minPlayers) return { ok: false, error: `You need at least ${this.minPlayers} players.` };
    // Between rounds the host simply carries on; readying up is for the lobby.
    const waiting = here.filter((p) => !p.ready && p.id !== this.hostId);
    if (this.phase === 'lobby' && waiting.length) return { ok: false, error: `Waiting for ${waiting.map((p) => p.name).join(', ')}.` };

    if (this.mode === 'assassin') {
      const bots = here.length === 1 ? this.hire('assassin', HIDERS, COMPUTER_HIDERS) : [];
      const round = new AssassinRound(++this.roundNumber, { ...this.settings }, here.map((p) => p.id), bots);
      round.onShot = (id, feedback) => this.players.find((p) => p.id === id)?.socket?.emit('shot', feedback);
      this.begin(round);
      return { ok: true };
    }

    if (this.settings.computer) {
      this.begin(this.arrange(this.hire('detective', DETECTIVES, this.settings.detectives), here.map((p) => p.id)));
      return { ok: true };
    }

    // Whoever has been detective least goes next; ties are drawn at random.
    const queue = here.map((p) => ({ p, order: p.detectiveCount + Math.random() * 0.9 })).sort((a, b) => a.order - b.order);
    const detectives = queue.slice(0, detectivesFor(this.settings.detectives, here.length)).map((q) => q.p);
    for (const d of detectives) d.detectiveCount++;

    this.begin(this.arrange(detectives.map((p) => p.id), here.filter((p) => !detectives.includes(p)).map((p) => p.id)));
    return { ok: true };
  }

  /** A round for one, with the computer as everybody else, or with nobody else at all. */
  practice(playerId: string, as: PracticeRole): Result {
    if (this.mode === 'assassin') return { ok: false, error: 'Start an Assassin round to play solo.' };
    if (playerId !== this.hostId) return { ok: false, error: 'Only the host can start.' };
    if (this.phase !== 'lobby' && this.phase !== 'reveal') return { ok: false, error: 'A round is already running.' };
    if (this.players.filter((p) => p.socket).length > 1) return { ok: false, error: 'You’re not alone any more. Play a real round!' };
    if (as === 'detective') this.begin(this.arrange([playerId], this.hire('hider', HIDERS, COMPUTER_HIDERS), true));
    else if (as === 'explore') this.begin(this.arrange([], [playerId], true));
    // With friends about, being caught is not the end of it.
    else this.begin(this.arrange(this.hire('detective', DETECTIVES, this.settings.detectives), [playerId, ...this.hire('hider', HIDERS, COMPUTER_FRIENDS)], true));
    return { ok: true };
  }

  /** Real people needed for a round. With the computer as the detective, two can hide together. */
  private get minPlayers(): number {
    if (this.mode === 'assassin') return 1;
    return this.settings.computer ? Math.min(2, this.options.minPlayers) : this.options.minPlayers;
  }

  /** Makes up computer players, and returns their ids. */
  private hire(job: string, names: string[], count: number): string[] {
    return names.slice(0, count).map((name, i) => {
      const id = `${job}-${i + 1}`;
      this.names.set(id, name);
      return id;
    });
  }
  private arrange(detectives: string[], undercover: string[], practice = false): Round {
    const round = new Round(++this.roundNumber, this.settings, detectives, undercover, this.options.countdown, practice);
    for (const id of [...detectives, ...undercover]) if (!this.players.some((p) => p.id === id)) round.computerise(id);
    return round;
  }

  private begin(round: Round | AssassinRound) {
    round.onObjective = (id, index) => this.players.find((p) => p.id === id)?.socket?.emit('objective', index);
    if (round.mode === 'blend-in') this.connectBlendInEvents(round);
    else round.onGoof = (id, x, z, points, witnesses) => {
      for (const p of this.players) {
        if (p.id === id) p.socket?.emit('goofed', points);
        else if (witnesses.includes(p.id)) p.socket?.emit('event', { type: 'goof', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
      }
    };
    this.round = round;
    this.lastReveal = null;
    for (const p of this.players) {
      p.ready = false;
      p.socket?.emit('reveal', null);
      this.sendRole(p);
    }
    this.broadcast();
  }

  private connectBlendInEvents(round: Round) {
    round.onGoof = (id, x, z, points) => {
      this.event({ type: 'goof', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
      this.players.find((p) => p.id === id)?.socket?.emit('goofed', points);
    };
    round.onCustody = ({ type, how, players, rescuer, points, x, z }) => {
      const names = players.map(this.nameOf);
      if (type === 'jailed') this.event({ type, names });
      // Who did the rescuing is between them and their conscience.
      else this.event({ type, names, how: how ?? 'slipped', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
      if (rescuer) this.players.find((p) => p.id === rescuer)?.socket?.emit('rescued', points);
      this.stale = true;
    };
    round.onTag = ({ by, entity, caught }) => {
      this.event(caught ? { type: 'tag', entity, hit: true, by, name: this.nameOf(caught.playerId) } : { type: 'tag', entity, hit: false, by });
      const victim = caught && this.players.find((p) => p.id === caught.playerId);
      if (victim) this.sendRole(victim);
      this.stale = true;
    };
    round.onVent = (from, to) => this.event({ type: 'vent', from, to });
  }

  toLobby(playerId: string) {
    if (playerId !== this.hostId || this.phase !== 'reveal') return;
    this.round = null;
    this.lastReveal = null;
    for (const p of this.players) {
      p.socket?.emit('reveal', null);
      this.sendRole(p);
    }
    this.broadcast();
  }

  // ---- Play ----

  input(playerId: string, seq: unknown, dir: unknown, press: unknown) {
    if (!Number.isSafeInteger(seq) || !Number.isInteger(dir) || (dir as number) < 0 || (dir as number) > HEADINGS) return;
    this.round?.input(playerId, seq as number, dir as number, Number.isInteger(press) && (press as number) >= 0 && (press as number) < THROW * (FULL_FORCE + 1) ? (press as number) : Press.None);
  }

  tag(playerId: string, entity: number): Result {
    if (this.round?.mode !== 'blend-in') return { ok: false, error: 'Tagging is only available in Blend In.' };
    const r = this.round.tag(playerId, entity);
    if ('error' in r) return { ok: false, error: r.error };
    this.settleRound();
    this.broadcast();
    return { ok: true };
  }

  vent(playerId: string, to: number): Result {
    if (this.round?.mode !== 'blend-in') return { ok: false, error: 'Vents are only available in Blend In.' };
    const r = this.round.vent(playerId, to);
    return 'error' in r ? { ok: false, error: r.error } : { ok: true };
  }

  shoot(playerId: string, yaw: number, pitch: number): Result {
    if (this.round?.mode !== 'assassin') return { ok: false, error: 'Shooting is only available in Assassin.' };
    return this.round.shoot(playerId, yaw, pitch);
  }

  /** Publishes the results once the round has ended. */
  private settleRound() {
    const round = this.round;
    if (!round?.result || this.lastReveal) return;
    this.lastReveal = round.reveal(this.nameOf);
    for (const r of this.lastReveal.players) {
      const p = this.players.find((x) => x.id === r.id);
      if (p && !round.practice) p.score += r.points;
    }
    for (const p of this.players) p.socket?.emit('reveal', this.lastReveal);
  }

  tick() {
    const round = this.round;
    if (!round) return;
    const before = round.phase;
    round.step();
    if (round.phase !== before || this.stale) {
      this.stale = false;
      this.settleRound();
      this.broadcast();
    }
    if (round.tick % SNAPSHOT_EVERY) return;
    const shared = round.snapshot();
    const blind = round.mode === 'blend-in' && round.phase === 'countdown' ? round.blindSnapshot() : null;
    for (const p of this.players) {
      if (!p.socket) continue;
      const hidden = blind && round.mode === 'blend-in' && round.detectives.some((d) => d.playerId === p.id);
      p.socket.volatile.emit('snap', hidden ? blind : shared, round.self(p.id));
    }
  }

  /** Housekeeping, once per second. */
  everySecond() {
    this.empty = this.players.some((p) => p.socket) ? 0 : this.empty + 1;
    for (const p of [...this.players]) {
      if (p.socket) continue;
      p.away++;
      const running = this.phase === 'countdown' || this.phase === 'playing';
      if (running && p.away === this.options.roundGrace) {
        this.dropFromRound(p);
        this.broadcast();
      } else if (!running && p.away >= this.options.lobbyGrace) {
        this.leave(p.id);
      }
    }
  }

  // ---- What clients get to know ----

  private sendRole(player: Player) {
    const round = this.round;
    let role: PrivateRole = { role: 'spectator', entity: null, objectives: [], friends: [] };
    if (round?.mode === 'assassin') {
      const part = round.parts.get(player.id);
      if (part && !part.left) role = { ...role, role: 'assassin', entity: part.entity, objectives: part.objectives };
    } else if (round) {
      const part = round.parts.get(player.id);
      if (part && !part.left) role = { role: part.detective ? 'detective' : 'undercover', entity: part.entity, objectives: part.objectives, friends: round.friendsOf(part) };
    }
    player.socket?.emit('role', role);
  }

  private status(p: Player): PublicPlayer['status'] {
    const round = this.round;
    if (!round) return 'lobby';
    if (round.mode === 'assassin') {
      const part = round.parts.get(p.id);
      return part ? round.statusOf(part) : 'spectating';
    }
    const part = round.parts.get(p.id);
    return part ? round.statusOf(part) : 'spectating';
  }

  private broadcast() {
    const state: RoomState = {
      code: this.code,
      mode: this.mode,
      phase: this.phase,
      hostId: this.hostId,
      settings: this.settings,
      limits: this.options.limits,
      minPlayers: this.minPlayers,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, connected: !!p.socket, ready: p.ready, score: p.score,
        detectiveCount: p.detectiveCount, status: this.status(p),
      })),
      round: this.round?.publicState(this.nameOf) ?? null,
    };
    for (const p of this.players) p.socket?.emit('room', state);
  }

  private event(e: GameEvent) {
    for (const p of this.players) p.socket?.emit('event', e);
  }
}
