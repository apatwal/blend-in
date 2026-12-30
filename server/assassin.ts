import { ASSASSIN_EYE_HEIGHT, ASSASSIN_POINTS, ASSASSIN_RESPAWN, ASSASSIN_SHOT_COOLDOWN, DT, OUTFIT_COUNT, TICK_RATE, VIEW_DELAY_MS, type Settings } from '../shared/constants';
import { kindInfo } from '../shared/map';
import { worldOf } from '../shared/maps';
import { RUN, type PublicPlayer, type PublicRound, type Result, type Reveal, type SelfState, type ShotFeedback } from '../shared/protocol';
import { Stage, visibleAct, type Body } from '../shared/sim';
import { encodeSnapshot } from '../shared/snapshot';
import { Brain, Town } from '../shared/town';

const RANGE = 18;
const HEARING_RANGE = 16;
const REWIND_TICKS = Math.round(VIEW_DELAY_MS / (DT * 1000));

interface AimTarget {
  x: number;
  z: number;
  /** Height of the floor underfoot. */
  floor: number;
  height: number;
}

interface Fighter {
  playerId: string;
  entity: number;
  computer: boolean;
  left: boolean;
  away: boolean;
  spawnedAt: number;
  respawnAt: number;
  nextShot: number;
  clue: { x: number; z: number; readyAt: number; expires: number } | null;
  eliminations: number;
  misses: number;
  deaths: number;
  ack: number;
  input: { seq: number; dir: number; run: boolean } | null;
  lastInput: number;
}

const points = (p: Fighter) => p.eliminations * ASSASSIN_POINTS.elimination + p.misses * ASSASSIN_POINTS.miss;

export class AssassinRound {
  readonly mode = 'assassin';
  phase: 'playing' | 'reveal' = 'playing';
  tick = 0;
  result = false;
  readonly practice: boolean;
  readonly outfit = Math.floor(Math.random() * OUTFIT_COUNT);
  readonly town: Town;
  readonly parts = new Map<string, Fighter>();
  private readonly world;
  private readonly roundTicks;
  private readonly history: AimTarget[][] = [];
  onShot: (id: string, feedback: ShotFeedback) => void = () => {};

  constructor(readonly number: number, private readonly settings: Settings, people: string[], bots: string[]) {
    this.practice = bots.length > 0;
    this.world = worldOf(settings.map);
    this.roundTicks = Math.round(settings.duration / DT);
    this.town = new Town(this.world, settings.npcCount + people.length + bots.length, settings.sprint);
    const available = this.town.bodies.map((_, id) => id);
    for (const id of [...people, ...bots]) {
      const index = Math.floor(Math.random() * available.length);
      const [entity] = available.splice(index, 1);
      this.assign(id, entity, bots.includes(id));
    }
  }

  private assign(playerId: string, entity: number, computer: boolean) {
    const previous = this.parts.get(playerId);
    this.parts.set(playerId, {
      playerId, entity, computer, left: false, away: false, spawnedAt: this.tick, respawnAt: 0, nextShot: 0, clue: null,
      eliminations: previous?.eliminations ?? 0, misses: previous?.misses ?? 0, deaths: previous?.deaths ?? 0,
      ack: 0, input: null, lastInput: 0,
    });
    if (!computer) this.town.brains[entity] = null;
  }

  /** A player joining in progress takes over an existing character in the crowd. */
  join(playerId: string) {
    if (this.phase !== 'playing') return;
    const assigned = new Set([...this.parts.values()].filter((p) => !p.left).map((p) => p.entity));
    const available = this.town.bodies.flatMap((_, id) => assigned.has(id) || this.town.gone.has(id) ? [] : [id]);
    const entity = available[Math.floor(Math.random() * available.length)];
    this.assign(playerId, entity, false);
    const vacant = [...this.town.gone].find((id) => !assigned.has(id));
    this.town.addNpc(vacant);
  }

  input(id: string, seq: number, dir: number, keys: number) {
    const p = this.parts.get(id);
    if (!p || p.left || p.respawnAt || this.phase !== 'playing' || seq <= (p.input?.seq ?? p.ack)) return;
    p.input = { seq, dir, run: !!(keys & RUN) };
    p.lastInput = this.tick;
  }

  autopilot(id: string) {
    const p = this.parts.get(id);
    if (!p || p.left) return;
    p.away = true;
    if (!p.respawnAt) this.town.brains[p.entity] = new Brain();
  }

  takeControl(id: string) {
    const p = this.parts.get(id);
    if (!p || p.left) {
      this.join(id);
      return;
    }
    p.away = false;
    p.ack = 0;
    p.input = null;
    this.town.brains[p.entity] = null;
  }

  abandon(id: string) {
    const p = this.parts.get(id);
    if (!p || p.left) return;
    p.left = true;
    this.town.free(p.entity);
    this.town.gone.add(p.entity);
    this.town.brains[p.entity] = null;
  }

  private pose(b: Body): AimTarget {
    return {
      x: b.x, z: b.z, floor: this.world.floorAt(b.x, b.z),
      height: b.stage === Stage.Acting && kindInfo(this.world.slots[b.slot].kind).seated ? 1.2 : 1.75,
    };
  }

  private targets(): AimTarget[] {
    return this.town.bodies.map((body) => this.pose(body));
  }

  /** Ray cast from eye level. The nearest character or solid scenery stops the shot. */
  private aim(by: Fighter, yaw: number, pitch: number): number | null {
    const me = this.town.bodies[by.entity];
    const dx = Math.cos(yaw);
    const dz = Math.sin(yaw);
    const flat = Math.cos(pitch);
    const dy = -Math.sin(pitch);
    const eye = this.world.floorAt(me.x, me.z) + ASSASSIN_EYE_HEIGHT;
    let nearest = this.world.clip(me.x, eye, me.z, dx * flat, dy, dz * flat, RANGE);
    let hit: number | null = null;
    const poses = by.computer ? this.targets() : this.history[0] ?? this.targets();
    const fresh = new Set([...this.parts.values()].filter((p) => !p.left && this.tick - p.spawnedAt <= REWIND_TICKS).map((p) => p.entity));
    for (const [entity, pose] of poses.entries()) {
      if (entity === by.entity || this.town.gone.has(entity)) continue;
      const target = fresh.has(entity) ? this.pose(this.town.bodies[entity]) : pose;
      const x = target.x - me.x;
      const z = target.z - me.z;
      const ahead = x * dx + z * dz;
      const side = x * dz - z * dx;
      const half = Math.sqrt(0.42 ** 2 - side ** 2);
      if (!Number.isFinite(half)) continue;
      let entry = Math.max(0, (ahead - half) / flat);
      let exit = (ahead + half) / flat;
      if (Math.abs(dy) < 1e-6) {
        if (target.floor + target.height < eye || target.floor > eye) continue;
      } else {
        const bottom = (target.floor + 0.15 - eye) / dy;
        const top = (target.floor + target.height - eye) / dy;
        entry = Math.max(entry, Math.min(bottom, top));
        exit = Math.min(exit, Math.max(bottom, top));
      }
      if (entry >= exit || entry >= nearest) continue;
      nearest = entry;
      hit = entity;
    }
    return hit;
  }

  shoot(id: string, yaw: number, pitch: number): Result {
    const by = this.parts.get(id);
    if (this.phase !== 'playing' || !by || by.left || by.respawnAt) return { ok: false, error: 'You need to be in play to shoot.' };
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch) || Math.abs(pitch) > 1.25) return { ok: false, error: 'Invalid aim.' };
    if (by.nextShot > this.tick) return { ok: false, error: 'Wait a moment before shooting again.' };
    by.nextShot = this.tick + ASSASSIN_SHOT_COOLDOWN * TICK_RATE;
    const entity = this.aim(by, yaw, pitch);
    const victim = [...this.parts.values()].find((p) => !p.left && p.entity === entity);
    const origin = this.town.bodies[by.entity];
    if (victim) {
      by.eliminations++;
      victim.deaths++;
      victim.respawnAt = this.tick + ASSASSIN_RESPAWN * TICK_RATE;
      victim.input = null;
      victim.clue = null;
      this.town.free(victim.entity);
      this.town.gone.add(victim.entity);
    } else {
      by.misses++;
      if (entity !== null) {
        this.town.free(entity);
        this.town.bodies[entity].daze = 1;
      }
    }
    for (const p of this.parts.values()) {
      if (p.left) continue;
      const body = this.town.bodies[p.entity];
      const distance = Math.hypot(body.x - origin.x, body.z - origin.z);
      if (p.computer) {
        if (p !== by && !p.respawnAt && distance < HEARING_RANGE) {
          p.clue = { x: origin.x, z: origin.z, readyAt: this.tick + TICK_RATE / 2, expires: this.tick + TICK_RATE * 2 };
        }
      } else if (p === by || p === victim || (!p.respawnAt && distance < HEARING_RANGE)) {
        const result = p === by ? (victim ? 'elimination' : 'miss') : p === victim ? 'down' : undefined;
        this.onShot(p.playerId, { volume: Math.max(0.1, 1 - distance / HEARING_RANGE), result });
      }
    }
    return { ok: true };
  }

  private think(p: Fighter) {
    const me = this.town.bodies[p.entity];
    const clue = p.clue && p.clue.expires > this.tick ? p.clue : null;
    if (p.nextShot > this.tick || (clue ? clue.readyAt > this.tick : Math.random() >= DT / 38)) return;
    let best = Infinity;
    let target: AimTarget | null = null;
    for (const [id, t] of this.targets().entries()) {
      if (id === p.entity || this.town.gone.has(id)) continue;
      const dx = t.x - me.x;
      const dz = t.z - me.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 1.2 || distance > RANGE) continue;
      const score = clue ? Math.hypot(t.x - clue.x, t.z - clue.z) : distance;
      if (score >= best || (clue ? score > 4 : dx * Math.cos(me.h) + dz * Math.sin(me.h) < distance * 0.65)) continue;
      if (!this.world.sees(me.x, me.z, t.x, t.z)) continue;
      best = score;
      target = t;
    }
    if (!target) return;
    p.clue = null;
    this.shoot(p.playerId, Math.atan2(target.z - me.z, target.x - me.x), Math.atan2(this.world.floorAt(me.x, me.z) + ASSASSIN_EYE_HEIGHT - target.floor - target.height * 0.7, Math.hypot(target.x - me.x, target.z - me.z)));
  }

  step() {
    this.tick++;
    if (this.phase === 'reveal') return;
    if (this.tick >= this.roundTicks) {
      this.result = true;
      this.phase = 'reveal';
      return;
    }
    for (const p of this.parts.values()) {
      if (p.left) continue;
      if (p.respawnAt) {
        if (this.tick < p.respawnAt) continue;
        this.town.addNpc(p.entity);
        if (!p.computer && !p.away) this.town.brains[p.entity] = null;
        p.respawnAt = 0;
        p.spawnedAt = this.tick;
      }
      if (p.computer) this.think(p);
      else if (!p.away) {
        const cmd = p.input;
        if (cmd) p.ack = cmd.seq;
        const moving = cmd && this.tick - p.lastInput < 8;
        this.town.drive(p.entity, moving ? cmd.dir : 0, false, !!moving && cmd.run);
      }
    }
    this.town.stepNpcs();
    this.town.separate();
    this.history.push(this.targets());
    if (this.history.length > REWIND_TICKS + 1) this.history.shift();
  }

  snapshot() {
    const entities = this.town.bodies.flatMap((b, id) => this.town.gone.has(id) ? [] : [{ id, x: b.x, z: b.z, h: b.h, act: visibleAct(this.world, b) }]);
    return encodeSnapshot({ tick: this.tick, timeLeft: Math.max(0, (this.roundTicks - this.tick) * DT), entities });
  }

  self(id: string): SelfState | null {
    const p = this.parts.get(id);
    if (!p || p.left || this.phase === 'reveal') return null;
    const b = this.town.bodies[p.entity];
    return [p.ack, b.x, b.z, b.h, b.stage, b.slot, b.t, b.armed ? 1 : 0, b.daze, b.goof, b.sprint, -1, 0, 0, 0, b.stamina, b.winded ? 1 : 0, -1, -1, Math.max(0, (p.respawnAt - this.tick) * DT), points(p)];
  }

  statusOf(p: Fighter): PublicPlayer['status'] {
    return p.left ? 'spectating' : 'assassin';
  }

  publicState(nameOf: (id: string) => string): PublicRound {
    return {
      number: this.number, practice: this.practice, map: this.settings.map, outfit: this.outfit,
      computers: [...this.parts.values()].filter((p) => p.computer).map((p) => ({ id: p.playerId, name: nameOf(p.playerId), status: this.statusOf(p) })),
      detectives: [], guessesLeft: 0, undercoverLeft: 0, cleared: [], prisoners: [],
    };
  }

  reveal(nameOf: (id: string) => string): Reveal {
    const ranked = [...this.parts.values()].filter((p) => !p.left).sort((a, b) => points(b) - points(a));
    return {
      roundNumber: this.number, outcome: this.mode, reason: 'assassin-time',
      players: ranked.map((p) => ({
        id: p.playerId, name: nameOf(p.playerId), entity: p.entity, role: this.mode, fate: 'survived', caughtAt: null,
        objectivesDone: 0, objectivesTotal: 0, goofs: 0, points: points(p), award: null,
        assassin: { eliminations: p.eliminations, misses: p.misses, deaths: p.deaths },
      })),
    };
  }
}
