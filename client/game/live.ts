import { DETECTIVE_SPEED, DT, RUN_SPEED, UNDERCOVER_RUN_SPEED, VIEW_DELAY_MS, WALK_SPEED } from '../../shared/constants';
import { Act } from '../../shared/map';
import { WORLDS } from '../../shared/maps';
import { RUN, THROW, type Role, type SelfState } from '../../shared/protocol';
import { makeBody, Stage, stepBody, visibleAct, type Body, type Dir } from '../../shared/sim';
import { decodeSnapshot, type EntityState } from '../../shared/snapshot';
import type { World } from '../../shared/world';

interface Frame {
  /** Server time of the snapshot, ms. */
  time: number;
  entities: Map<number, EntityState>;
}

/**
 * The client's picture of a running round. Other characters are interpolated between
 * snapshots. The player's own character is predicted locally with the server's own
 * movement code, then corrected whenever the server disagrees.
 */
export class Live {
  timeLeft = 0;
  /** Seconds until the giggles win, or -1 when they are switched off. */
  giggle = -1;
  /** Seconds until goofing off is possible again, or for a detective using a vent. */
  rest = 0;
  /** 0 free, 1 being led to jail, 2 in jail. */
  custody: 0 | 1 | 2 = 0;
  /** Seconds until a prisoner slips away. */
  slip = 0;
  /** Seconds until loitering detectives open the jail, or -1. */
  camp = -1;
  respawn = 0;
  /** Whoever is held overhead, -1 for nobody, or -2 while the arms are too tired for it. */
  hands = -1;
  /** Somebody else has picked this character up, or thrown it. */
  aloft = false;
  /** Whether this round has sprinting. */
  sprint = false;
  world: World = WORLDS.square;
  /** The player's own character as predicted, or null when there is none. */
  me: Body | null = null;
  private frames: Frame[] = [];
  private clock = 0;
  private lastTick = -1;
  private pending: { seq: number; dir: Dir; run: boolean }[] = [];
  private seq = 0;
  private prev = { x: 0, z: 0 };
  private err = { x: 0, z: 0 };
  private carry = 0;

  constructor(private readonly send: (seq: number, dir: Dir, press: number) => void) {}

  reset() {
    this.frames = [];
    this.lastTick = -1;
    this.pending = [];
    this.me = null;
    this.err = { x: 0, z: 0 };
    this.timeLeft = this.slip = this.custody = 0;
    this.respawn = 0;
    this.hands = -1;
    this.aloft = false;
  }

  onSnapshot(data: ArrayBuffer | Uint8Array, self: SelfState | null, now: number, role: Role) {
    const snap = decodeSnapshot(data);
    if (snap.tick < this.lastTick) this.reset();
    this.lastTick = snap.tick;
    this.timeLeft = snap.timeLeft;
    const time = snap.tick * DT * 1000;
    const sample = time - now;
    if (!this.frames.length || Math.abs(sample - this.clock) > 400) this.clock = sample;
    else this.clock += (sample - this.clock) * 0.08;
    this.frames.push({ time, entities: new Map(snap.entities.map((e) => [e.id, e])) });
    if (this.frames.length > 30) this.frames.shift();
    this.reconcile(self, role);
  }

  private reconcile(self: SelfState | null, role: Role) {
    this.custody = self?.[13] ?? 0;
    this.slip = self?.[14] ?? 0;
    this.camp = self?.[17] ?? -1;
    this.respawn = self?.[19] ?? 0;
    this.hands = self?.[21] ?? -1;
    this.aloft = self?.[4] === Stage.Held || self?.[4] === Stage.Fly;
    // Somebody being led away, or carried, has no say in it, so there is nothing to predict.
    if (!self || this.custody === 1 || this.respawn > 0 || this.aloft) {
      this.me = null;
      this.pending = [];
      return;
    }
    const [ack, x, z, h, stage, slot, t, armed, daze, goof, sprint, giggle, rest, , , stamina, winded, , exit] = self;
    this.giggle = giggle;
    this.rest = rest;
    const before = this.me;
    const speed = role === 'detective' ? DETECTIVE_SPEED : WALK_SPEED;
    const runSpeed = role === 'undercover' ? UNDERCOVER_RUN_SPEED : RUN_SPEED;
    const me: Body = { ...makeBody(x, z, h, speed, runSpeed), stage: stage as Body['stage'], slot, t, armed: armed === 1, daze, goof, sprint, stamina, winded: winded === 1, exit, carrying: Math.max(-1, this.hands) };
    this.pending = this.pending.filter((p) => p.seq > ack);
    let last = { x, z };
    for (const p of this.pending) {
      last = { x: me.x, z: me.z };
      stepBody(this.world, me, p.dir, p.run);
    }
    if (before) {
      // Keep drawing from where the character was, and let the difference fade out.
      this.err.x += before.x - me.x;
      this.err.z += before.z - me.z;
      if (Math.hypot(this.err.x, this.err.z) > 3) this.err = { x: 0, z: 0 };
      this.prev.x += me.x - before.x;
      this.prev.z += me.z - before.z;
      if (!this.pending.length) {
        me.moving = before.moving && me.stage === before.stage;
        me.running = before.running && me.moving;
      }
    } else {
      this.prev = last;
      this.err = { x: 0, z: 0 };
    }
    this.me = me;
  }

  /** Runs local prediction in fixed steps, sending exactly one input per step. A throw goes the way of `aim` instead. */
  advance(dt: number, walk: Dir, runKey: boolean, takePress: () => number, aim: Dir = 0) {
    const run = runKey && this.sprint;
    this.carry = Math.min(this.carry + dt, DT * 6);
    while (this.carry >= DT) {
      this.carry -= DT;
      if (!this.me) continue;
      const seq = ++this.seq;
      const press = takePress();
      const dir = press >= THROW ? aim || walk : walk;
      this.send(seq, dir, press | (run ? RUN : 0));
      this.pending.push({ seq, dir, run });
      if (this.pending.length > 90) this.pending.shift();
      this.prev = { x: this.me.x, z: this.me.z };
      stepBody(this.world, this.me, dir, run);
      // Out of another vent: not a movement to draw.
      if (Math.hypot(this.me.x - this.prev.x, this.me.z - this.prev.z) > 3) this.prev = { x: this.me.x, z: this.me.z };
    }
    const fade = Math.exp(-dt * 11);
    this.err.x *= fade;
    this.err.z *= fade;
  }

  /** Characters as they should be drawn at this moment. */
  view(now: number, myEntity: number | null): EntityState[] {
    const { frames } = this;
    if (!frames.length) return [];
    const t = now + this.clock - VIEW_DELAY_MS;
    let i = frames.length - 1;
    while (i > 0 && frames[i].time > t) i--;
    const a = frames[i];
    const b = frames[Math.min(i + 1, frames.length - 1)];
    const k = a === b ? 0 : Math.max(0, Math.min(1, (t - a.time) / (b.time - a.time)));
    const out: EntityState[] = [];
    for (const e of a.entities.values()) {
      const n = b.entities.get(e.id);
      if (!n) continue;
      if (e.id === myEntity && (this.me || this.respawn > 0)) continue;
      const y = e.y !== undefined && n.y !== undefined ? e.y + (n.y - e.y) * k : (k > 0.5 ? n : e).y;
      out.push({ id: e.id, act: (k > 0.5 ? n.act : e.act) as Act, h: n.h, x: e.x + (n.x - e.x) * k, z: e.z + (n.z - e.z) * k, ...(y !== undefined && { y }) });
    }
    if (this.me && myEntity !== null) {
      const f = this.carry / DT;
      out.push({
        id: myEntity,
        act: visibleAct(this.world, this.me),
        h: this.me.h,
        x: this.prev.x + (this.me.x - this.prev.x) * f + this.err.x,
        z: this.prev.z + (this.me.z - this.prev.z) * f + this.err.z,
      });
      // Whoever is up there comes along right away, not when the news gets here.
      const load = this.hands >= 0 && out.find((e) => e.id === this.hands);
      if (load) {
        const { x, z, h } = out[out.length - 1];
        Object.assign(load, { act: Act.Held, x, z, h: h + Math.PI / 2, y: undefined });
      }
    }
    return out;
  }
}
