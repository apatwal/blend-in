import { BODY_RADIUS, INTERACT_RANGE } from './constants';
import { heightAt, type Block, type Collider, type Floor, type Kind, type Prop, type Slot, type Vent } from './map';
import type { Plan } from './maps/plan';
import { Nav } from './nav';

export interface Point {
  x: number;
  z: number;
}

/** A place caught players are locked up in, and can be let out of. */
export interface Jail {
  /** As it reads in the middle of a sentence. */
  name: string;
  /** Who opens the door when detectives hang around it. */
  keeper: string;
  /** Doing this at the door lets everybody out. NPCs do it too, to no effect. */
  kind: Kind;
  /** Where the detective hands people over, and where they come out. */
  door: Point;
  /** Where people are put. */
  cell: Point[];
}

/** Height of a pair of eyes, for working out who can see whom. */
const EYES = 1.4;
/** People in the air bounce off walls from this near. */
const GIRTH = 0.3;
/** Cameras keep this far away from walls. */
const CAMERA_RADIUS = 0.2;

/** Where a ray enters a block and the margin around it, in multiples of its direction. Infinity if it misses, or starts inside. */
function enters(b: Block, x: number, y: number, z: number, dx: number, dy: number, dz: number, margin = 0): number {
  let near = -Infinity;
  let far = Infinity;
  for (const [o, d, lo, hi] of [
    [x, dx, b.x - b.w / 2 - margin, b.x + b.w / 2 + margin],
    [y, dy, b.lo - margin, b.hi + margin],
    [z, dz, b.z - b.d / 2 - margin, b.z + b.d / 2 + margin],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (o <= lo || o >= hi) return Infinity;
      continue;
    }
    const a = (lo - o) / d;
    const c = (hi - o) / d;
    near = Math.max(near, Math.min(a, c));
    far = Math.min(far, Math.max(a, c));
  }
  return near > far || near < 0 ? Infinity : near;
}

/** One map: its layout, and every geometric question the game asks about it. */
export class World {
  readonly props: Prop[];
  readonly colliders: Collider[];
  readonly blocks: Block[];
  readonly slots: Slot[];
  readonly vents: Vent[];
  readonly floors: Floor[];
  /** Every kind of activity to be found here. */
  readonly kinds: Kind[];
  /** The ones that can turn up on an errand list. */
  readonly errands: Kind[];
  readonly nav: Nav;
  /** Height of the rooms, or Infinity in the open air. */
  readonly ceiling: number;

  constructor(
    readonly id: string,
    readonly name: string,
    /** The map spans -half..half on both axes. */
    readonly half: number,
    plan: Plan,
    /** Where the detective starts. */
    readonly start: Point,
    readonly jail: Jail,
  ) {
    this.props = plan.props;
    this.blocks = plan.blocks;
    this.ceiling = plan.ceiling;
    this.colliders = plan.colliders;
    this.slots = plan.slots;
    this.vents = plan.vents;
    this.floors = plan.floors;
    this.kinds = [...new Set(plan.slots.map((s) => s.kind))];
    this.errands = this.kinds.filter((k) => k !== jail.kind);
    this.nav = new Nav(this);
  }

  /** Height of the floor. */
  floorAt(x: number, z: number): number {
    return heightAt(this.floors, x, z);
  }
  /** How far apart two people are, for anything that takes being near. A storey up or down is out of reach. */
  gap(a: Point, b: Point): number {
    return Math.hypot(a.x - b.x, a.z - b.z, 2 * (this.floorAt(a.x, a.z) - this.floorAt(b.x, b.z)));
  }

  /** Whether somebody flying through this point would hit a wall. */
  solid(x: number, y: number, z: number): boolean {
    const lim = this.half - BODY_RADIUS;
    if (Math.abs(x) > lim || Math.abs(z) > lim || y > this.ceiling) return true;
    return this.blocks.some((b) => y > b.lo && y < b.hi && Math.abs(x - b.x) < b.w / 2 + GIRTH && Math.abs(z - b.z) < b.d / 2 + GIRTH);
  }
  /** The nearest place to where somebody came down that they can get up and walk away from, on the same floor and the same side of any wall. */
  footing(x: number, z: number): Point {
    const level = this.floorAt(x, z);
    const good = (p: Point) => {
      if (!this.isFree(p.x, p.z) || Math.abs(this.floorAt(p.x, p.z) - level) > 0.8 || !this.nav.isReachable(p.x, p.z)) return false;
      const n = Math.ceil(Math.hypot(p.x - x, p.z - z) / 0.2);
      for (let i = 1; i <= n; i++) if (this.blocks.some((b) => b.lo < level + 1 && b.hi > level + 1 && Math.abs(x + ((p.x - x) * i) / n - b.x) < b.w / 2 && Math.abs(z + ((p.z - z) * i) / n - b.z) < b.d / 2)) return false;
      return true;
    };
    if (good({ x, z })) return { x, z };
    for (let r = 0.15; r < 3; r += 0.15) {
      for (let a = 0; a < 16; a++) {
        const p = { x: x + Math.cos((a * Math.PI) / 8) * r, z: z + Math.sin((a * Math.PI) / 8) * r };
        if (good(p)) return p;
      }
    }
    return this.nav.nearest(x, z);
  }

  /** True when a circle at (x, z) touches nothing solid. */
  isFree(x: number, z: number, radius = BODY_RADIUS): boolean {
    const lim = this.half - radius;
    if (Math.abs(x) > lim || Math.abs(z) > lim) return false;
    for (const c of this.colliders) {
      if ('r' in c) {
        const r = c.r + radius;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 < r * r) return false;
      } else {
        const dx = Math.max(0, Math.abs(x - c.x) - c.w / 2);
        const dz = Math.max(0, Math.abs(z - c.z) - c.d / 2);
        if (dx * dx + dz * dz < radius * radius) return false;
      }
    }
    return true;
  }

  /** Ends a step that began at (x, z): slides along whatever is in the way, or stays put if there is no room at all. */
  settle(p: Point, x: number, z: number) {
    this.collide(p);
    // Corners tighter than a person would otherwise squeeze people into the furniture.
    // Somebody who is already in a bad spot must always be able to leave it, though.
    const room = BODY_RADIUS - 0.02;
    if (!this.isFree(p.x, p.z, room) && this.isFree(x, z, room)) {
      p.x = x;
      p.z = z;
    }
  }

  /** Pushes a point out of everything solid and back inside the town. */
  collide(p: { x: number; z: number }) {
    // Leaving one thing can mean entering another, so repeat until nothing pushes any more.
    for (let pass = 0; pass < 6 && this.pushOut(p); pass++);
    const lim = this.half - BODY_RADIUS;
    p.x = Math.max(-lim, Math.min(lim, p.x));
    p.z = Math.max(-lim, Math.min(lim, p.z));
  }

  private pushOut(p: { x: number; z: number }): boolean {
    let pushed = false;
    for (const c of this.colliders) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      if ('r' in c) {
        const r = c.r + BODY_RADIUS;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r - 1e-6) continue;
        const d = Math.sqrt(d2) || 1e-6;
        p.x = c.x + (dx / d) * r;
        p.z = c.z + (dz / d) * r;
        pushed = true;
        continue;
      }
      const hw = c.w / 2;
      const hd = c.d / 2;
      if (Math.abs(dx) >= hw + BODY_RADIUS || Math.abs(dz) >= hd + BODY_RADIUS) continue;
      const ox = dx - Math.max(-hw, Math.min(hw, dx));
      const oz = dz - Math.max(-hd, Math.min(hd, dz));
      if (ox === 0 && oz === 0) {
        // Centre is inside the box: leave by the nearest side.
        if (hw - Math.abs(dx) < hd - Math.abs(dz)) p.x = c.x + Math.sign(dx || 1) * (hw + BODY_RADIUS);
        else p.z = c.z + Math.sign(dz || 1) * (hd + BODY_RADIUS);
        pushed = true;
        continue;
      }
      const d2 = ox * ox + oz * oz;
      if (d2 >= BODY_RADIUS * BODY_RADIUS - 1e-6) continue;
      const push = BODY_RADIUS / Math.sqrt(d2);
      p.x += ox * push - ox;
      p.z += oz * push - oz;
      pushed = true;
    }
    return pushed;
  }

  /** Whether somebody could walk straight there. Slightly slim, so characters already touching a wall still count as clear. */
  clearLine(x0: number, z0: number, x1: number, z1: number, radius = BODY_RADIUS - 0.08): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (!this.isFree(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, radius)) return false;
    }
    return true;
  }

  /**
   * Whether two people could see each other. `lean` is how far they may lean over to look around a corner,
   * and `eye` the height that the first one looks from, if that is not where somebody's eyes would be.
   */
  sees(x0: number, z0: number, x1: number, z1: number, lean = 0, eye = this.floorAt(x0, z0) + EYES): boolean {
    const dy = this.floorAt(x1, z1) + EYES - eye;
    const [dx, dz] = [x1 - x0, z1 - z0];
    const d = Math.hypot(dx, dz) || 1;
    return (lean ? [0, lean, -lean] : [0]).some((o) => {
      const [ox, oz] = [(-dz / d) * o, (dx / d) * o];
      return !this.blocks.some((b) => !b.clear && enters(b, x0 + ox, eye, z0 + oz, dx, dy, dz) < 1);
    });
  }

  /** How far a camera can back away from a point, up to `max`, before something is in between. The direction has length 1. */
  clip(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number): number {
    let far = max;
    for (const b of this.blocks) far = Math.min(far, enters(b, x, y, z, dx, dy, dz, CAMERA_RADIUS));
    if (dy < 0) far = Math.min(far, (y - CAMERA_RADIUS) / -dy);
    if (this.ceiling < Infinity) {
      if (dy > 0) far = Math.min(far, (this.ceiling - CAMERA_RADIUS - y) / dy);
      const wall = this.half - CAMERA_RADIUS;
      if (dx) far = Math.min(far, (Math.sign(dx) * wall - x) / dx);
      if (dz) far = Math.min(far, (Math.sign(dz) * wall - z) / dz);
    }
    return Math.max(0, far);
  }

  /** The slot that pressing "interact" here would use, if any. */
  findSlot(x: number, z: number, taken: (slot: number) => boolean): Slot | null {
    let best: Slot | null = null;
    let bestDist = INTERACT_RANGE;
    for (const s of this.slots) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bestDist && !taken(s.id) && this.clearLine(x, z, s.x, s.z)) {
        best = s;
        bestDist = d;
      }
    }
    return best;
  }
}
