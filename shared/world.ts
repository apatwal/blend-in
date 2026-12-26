import { BODY_RADIUS, INTERACT_RANGE } from './constants';
import type { Collider, Kind, Prop, Slot } from './map';
import type { Plan } from './maps/plan';
import { Nav } from './nav';

export interface Point {
  x: number;
  z: number;
}

/** A place caught players are locked up in, and can be let out of. */
export interface Jail {
  name: string;
  /** Doing this at the door lets everybody out. NPCs do it too, to no effect. */
  kind: Kind;
  /** Where the detective hands people over, and where they come out. */
  door: Point;
  /** Where people are put. */
  cell: Point[];
}

/** One map: its layout, and every geometric question the game asks about it. */
export class World {
  readonly props: Prop[];
  readonly colliders: Collider[];
  readonly slots: Slot[];
  /** Every kind of activity to be found here. */
  readonly kinds: Kind[];
  /** The ones that can turn up on an errand list. */
  readonly errands: Kind[];
  readonly nav: Nav;

  constructor(
    readonly id: string,
    readonly name: string,
    /** The map spans -half..half on both axes. */
    readonly half: number,
    plan: Plan,
    /** Where the detective starts. */
    readonly start: Point,
    readonly jail: Jail | null = null,
  ) {
    this.props = plan.props;
    this.colliders = plan.colliders;
    this.slots = plan.slots;
    this.kinds = [...new Set(plan.slots.map((s) => s.kind))];
    this.errands = this.kinds.filter((k) => k !== jail?.kind);
    this.nav = new Nav(this);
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

  clearLine(x0: number, z0: number, x1: number, z1: number): boolean {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      // Slightly slim, so characters already touching a wall still count as clear.
      if (!this.isFree(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, BODY_RADIUS - 0.08)) return false;
    }
    return true;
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
