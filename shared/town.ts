import { BODY_RADIUS, DT, INTERACT_RANGE } from './constants';
import { kindInfo, type Kind } from './map';
import { begin, DIR_ANGLE, dirOf, makeBody, release, Stage, stepBody, wrap, type Body, type Dir } from './sim';
import type { Point, World } from './world';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

const EIGHTH = Math.PI / 4;

/**
 * Decides which "keys" an NPC presses and where its imaginary camera points. It has no other
 * way to affect its body, and people have exactly the same two: that is what makes them look alike.
 */
export class Brain {
  private mode: 'idle' | 'walk' | 'busy' | 'fidget' = 'idle';
  private timer: number;
  private path: Point[] = [];
  private goal = -1;
  private dir: Dir = 0;
  private stuck = 0;
  private wantsE = false;
  /** Something it means to do as soon as it is free. Only for characters that stand in for a player. */
  wish: Kind | null = null;
  /** Wants to get away from here first. */
  private bolting = false;
  /** Seconds left of being in a hurry. */
  private hurry = 0;

  /** Where the imaginary camera looks. The keys work relative to it. */
  private view = rand(-Math.PI, Math.PI);
  /** Which way is held, in eighth turns from straight ahead. */
  private key = 0;
  /** Some steer with the mouse. Others leave it alone and get by on keys. */
  private readonly mouse = Math.random() < 0.75;
  /** Radians per second of the mouse movement in progress, or 0. */
  private sweep = 0;
  /** How far off course it has to be before anybody bothers. */
  private slack = 0.2;

  constructor(firstWait = rand(0, 5)) {
    this.timer = firstWait;
  }

  /** Whether the run key is held. Late for something, or just feeling like it. */
  runs(b: Body): boolean {
    this.hurry = Math.max(0, this.hurry - DT);
    if (this.mode !== 'walk') this.hurry = 0;
    else if (!this.hurry && !b.winded && b.stamina > 2 && Math.random() < 0.05 * DT) this.hurry = rand(0.6, 2.6);
    return this.hurry > 0;
  }

  think(b: Body, town: Town): { dir: Dir; interact: boolean } {
    if (b.goof > 0) {
      this.rest(0);
      this.bolting = true;
      return { dir: 0, interact: false };
    }
    if (b.daze > 0) {
      this.rest(rand(0.4, 2));
      return { dir: 0, interact: false };
    }
    if (b.stage !== Stage.Free) return { dir: this.busy(b, town), interact: false };
    if (this.mode === 'busy') {
      if (this.dir) {
        // Got up by pressing a direction: keep holding it for a moment.
        this.mode = 'fidget';
        this.timer = rand(0.1, 0.8);
      } else {
        this.rest(rand(0.25, 2.4));
      }
    }

    this.timer -= DT;
    if (this.mode === 'idle') {
      if (this.timer > 0) return { dir: 0, interact: false };
      if (this.wantsE) {
        this.wantsE = false;
        this.timer = rand(0.2, 1.2);
        return { dir: 0, interact: true };
      }
      if (!this.path.length) this.decide(b, town);
      else this.mode = 'walk';
    }
    if (this.mode === 'fidget') {
      if (this.timer <= 0) this.rest(rand(0.2, 3));
      return { dir: this.dir, interact: false };
    }
    if (this.mode === 'walk') return { dir: this.walk(b), interact: false };
    return { dir: 0, interact: false };
  }

  private get heading(): Dir {
    return dirOf(this.view + this.key * EIGHTH);
  }
  private anyKey(): Dir {
    this.key = Math.floor(Math.random() * 8);
    return this.heading;
  }

  private rest(seconds: number) {
    this.mode = 'idle';
    this.timer = seconds;
    this.path = [];
    this.goal = -1;
    this.dir = 0;
    this.wantsE = false;
  }

  private busy(b: Body, town: Town): Dir {
    if (this.mode !== 'busy') {
      this.mode = 'busy';
      this.path = [];
      this.wantsE = false;
      const k = b.slot >= 0 ? kindInfo(town.world.slots[b.slot].kind) : null;
      if (k?.seated) this.timer = Math.random() < 0.4 ? rand(5.2, 8) : rand(6, 19);
      else this.timer = Math.random() < 0.07 ? rand(0.8, 2.5) : Infinity;
    }
    this.timer -= DT;
    if (this.timer > 0) return 0;
    // Get up and wander off in some direction, like someone tapping a key.
    if (this.timer > -DT * 1.5) this.dir = this.anyKey();
    return this.dir;
  }

  private decide(b: Body, town: Town) {
    const { world } = town;
    const r = this.bolting ? 0.7 : this.wish ? 0 : Math.random();
    let target: Point | null = null;
    this.goal = -1;
    if (r < 0.62) {
      const kind: Kind = this.wish ?? pick(world.kinds);
      const free = world.slots.filter((s) => s.kind === kind && !town.taken(s.id));
      if (free.length) {
        const s = pick(free);
        this.goal = s.id;
        target = s;
        // People press E from wherever they happen to stop, not from the exact spot.
        for (let i = 0; i < 6; i++) {
          const a = rand(0, Math.PI * 2);
          const d = rand(0.1, INTERACT_RANGE - 0.5);
          const p = { x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d };
          if (world.clearLine(p.x, p.z, s.x, s.z)) {
            target = p;
            break;
          }
        }
      }
    } else if (r < 0.88) {
      target = world.nav.randomPoint();
      // Mostly short strolls.
      const far = (p: Point) => Math.hypot(p.x - b.x, p.z - b.z);
      for (let i = 0; i < 4 && (this.bolting ? far(target) < 9 : far(target) > 14); i++) target = world.nav.randomPoint();
      this.bolting = false;
    }
    if (!target) {
      this.mode = 'fidget';
      this.dir = this.anyKey();
      this.timer = rand(0.15, 1.1);
      return;
    }
    this.path = world.nav.findPath(b.x, b.z, target.x, target.z);
    this.stuck = 0;
    this.dir = 0;
    if (this.path.length) this.mode = 'walk';
    else this.arrive();
  }

  private arrive() {
    const goal = this.goal;
    if (goal >= 0) {
      this.wish = null;
      this.rest(rand(0.05, 0.6));
      this.wantsE = true;
    } else {
      this.rest(Math.random() < 0.12 ? rand(8, 18) : rand(0.3, 5));
    }
  }

  private walk(b: Body): Dir {
    const wp = this.path[0];
    if (!wp) {
      this.arrive();
      return 0;
    }
    const dx = wp.x - b.x;
    const dz = wp.z - b.z;
    const last = this.path.length === 1;
    const near = Math.hypot(dx, dz);
    const behind = this.dir !== 0 && dx * Math.cos(DIR_ANGLE[this.dir]) + dz * Math.sin(DIR_ANGLE[this.dir]) < 0;
    if (near < 0.16 || (behind && near < (last ? 0.5 : 0.8))) {
      this.path.shift();
      return this.dir;
    }
    // Spontaneous changes of mind: a pause that resumes, or giving up on the errand.
    const whim = Math.random();
    if (whim < 0.05 * DT) {
      this.mode = 'idle';
      this.timer = rand(0.25, 2.5);
      return 0;
    }
    if (whim < 0.075 * DT) {
      this.rest(rand(0.1, 1.2));
      return 0;
    }
    this.stuck = b.moving || this.dir === 0 ? Math.max(0, this.stuck - DT * 0.5) : this.stuck + DT;
    if (this.stuck > 0.5) {
      this.rest(rand(0.1, 0.7));
      return 0;
    }
    this.steer(Math.atan2(dz, dx));
    return this.dir;
  }

  /** Heads for an angle the way a person does: the nearest key first, then the mouse in sweeps until it is about right. */
  private steer(want: number) {
    const off = () => wrap(want - this.view - this.key * EIGHTH);
    if (!this.dir) {
      // Had a look around since the last time.
      this.view += rand(-1.2, 1.2) * (this.mouse ? 1 : 0.2);
      this.key = this.nearestKey(want);
      this.slack = 0.05;
    } else if (Math.abs(off()) > (this.mouse ? 1 : 0.52)) {
      this.key = this.nearestKey(want);
    }
    if (this.mouse) {
      if (!this.sweep && Math.abs(off()) > this.slack) this.sweep = rand(1.4, 5);
      if (this.sweep) {
        const turn = this.sweep * DT;
        this.view += Math.max(-turn, Math.min(turn, off()));
        if (Math.abs(off()) < 0.03) {
          this.sweep = 0;
          this.slack = rand(0.06, 0.32);
        }
      }
    }
    this.dir = this.heading;
  }
  private nearestKey(want: number) {
    return Math.round(wrap(want - this.view) / EIGHTH);
  }
}

/** Every character in the square, whoever is steering them. */
export class Town {
  bodies: Body[] = [];
  /** Null for bodies steered by a person. */
  brains: (Brain | null)[] = [];
  /** Called when a character without a player completes an activity. */
  onDone: (body: number, kind: Kind) => void = () => {};
  /** Bodies no longer in play. */
  gone = new Set<number>();
  private readonly owner: Int16Array;

  /** `runs`: whether anybody here ever breaks into a run. */
  constructor(readonly world: World, count: number, private readonly runs = false) {
    this.owner = new Int16Array(world.slots.length).fill(-1);
    for (let i = 0; i < count; i++) this.addNpc();
  }

  addNpc(id = this.bodies.length) {
    let p = this.world.nav.randomPoint();
    for (let tries = 0; tries < 20 && this.bodies.some((b, i) => !this.gone.has(i) && Math.hypot(b.x - p.x, b.z - p.z) < 1.2); tries++) p = this.world.nav.randomPoint();
    this.bodies[id] = makeBody(p.x, p.z, rand(0, Math.PI * 2));
    this.brains[id] = new Brain();
    this.gone.delete(id);
  }

  taken = (slot: number) => this.owner[slot] !== -1;

  interact(i: number) {
    const b = this.bodies[i];
    if (b.daze > 0 || b.goof > 0) return;
    if (b.stage !== Stage.Free) {
      this.free(i);
      return;
    }
    const s = this.world.findSlot(b.x, b.z, this.taken);
    if (!s) return;
    this.owner[s.id] = i;
    begin(b, s.id);
  }

  /** Stops the body's activity and makes its slot available again. */
  free(i: number) {
    const b = this.bodies[i];
    const { slot } = b;
    release(this.world, b);
    if (slot >= 0) this.owner[slot] = -1;
  }

  /** Moves one body. Returns the activity it completed on this tick, if any. */
  drive(i: number, dir: Dir, interact: boolean, run = false): Kind | null {
    const b = this.bodies[i];
    if (interact) this.interact(i);
    const { slot } = b;
    const done = stepBody(this.world, b, dir, run && this.runs);
    if (slot >= 0 && b.slot < 0) this.owner[slot] = -1;
    return done ? this.world.slots[slot].kind : null;
  }

  stepNpcs() {
    for (let i = 0; i < this.bodies.length; i++) {
      const brain = this.brains[i];
      if (!brain || this.gone.has(i)) continue;
      const { dir, interact } = brain.think(this.bodies[i], this);
      const done = this.drive(i, dir, interact, this.runs && brain.runs(this.bodies[i]));
      if (done) this.onDone(i, done);
    }
  }

  /** Walkers step around each other. People standing still only shuffle apart when practically inside one another. */
  separate() {
    const n = this.bodies.length;
    for (let i = 0; i < n; i++) {
      const a = this.bodies[i];
      if (a.stage !== Stage.Free || this.gone.has(i)) continue;
      const min = BODY_RADIUS * (a.moving ? 1.7 : 1.35);
      const { x, z } = a;
      let pushed = false;
      for (let j = 0; j < n; j++) {
        if (i === j || this.gone.has(j)) continue;
        const b = this.bodies[j];
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const amount = Math.min((min - d) * 0.35, a.moving ? 0.05 : 0.015);
        // A sideways component lets head-on walkers slip past each other.
        const nx = dx / d;
        const nz = dz / d;
        a.x += (nx - nz * 0.7) * amount;
        a.z += (nz + nx * 0.7) * amount;
        pushed = true;
      }
      if (pushed) this.world.settle(a, x, z);
    }
  }
}
