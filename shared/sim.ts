import { BODY_RADIUS, DT, INTERACT_RANGE, SPRINT_FACTOR, SPRINT_SECONDS, WALK_SPEED } from './constants';
import { Act, COLLIDERS, HALF, isFree, kindInfo, SLOTS, type Slot } from './map';

export const Stage = { Free: 0, Approach: 1, Acting: 2 } as const;
export type Stage = (typeof Stage)[keyof typeof Stage];

/**
 * A character. NPCs, undercover players and the detective all use this and are all
 * driven by the same two inputs (a direction and "interact"), so nothing about how a
 * character moves can depend on who is behind it.
 */
export interface Body {
  x: number;
  z: number;
  /** Facing, radians in the (x, z) plane. */
  h: number;
  speed: number;
  moving: boolean;
  stage: Stage;
  slot: number;
  /** Seconds spent in the current stage. */
  t: number;
  /** Direction keys were released since interacting, so pressing one now means "stop". */
  armed: boolean;
  /** Seconds of being too startled to move. */
  daze: number;
  /** Seconds of clowning around left. Only players ever do this. */
  goof: number;
  /** Seconds of running away left. */
  sprint: number;
}

export function makeBody(x: number, z: number, h: number, speed = WALK_SPEED): Body {
  return { x, z, h, speed, moving: false, stage: Stage.Free, slot: -1, t: 0, armed: true, daze: 0, goof: 0, sprint: 0 };
}

/** Direction input: 0 is "none", 1..8 are 45° steps from +x towards +z. */
export type Dir = number;
export const DIR_ANGLE = [0, 0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4);
const DIR_X = DIR_ANGLE.map(Math.cos);
const DIR_Z = DIR_ANGLE.map(Math.sin);

/** Pushes a point out of everything solid and back inside the town. */
export function collide(p: { x: number; z: number }) {
  // Leaving one thing can mean entering another, so repeat until nothing pushes any more.
  for (let pass = 0; pass < 6 && pushOut(p); pass++);
  const lim = HALF - BODY_RADIUS;
  p.x = Math.max(-lim, Math.min(lim, p.x));
  p.z = Math.max(-lim, Math.min(lim, p.z));
}

function pushOut(p: { x: number; z: number }): boolean {
  let pushed = false;
  for (const c of COLLIDERS) {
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

/** Ends whatever the body is doing and puts it back on its feet. */
export function release(b: Body) {
  if (b.stage === Stage.Acting) {
    b.x = SLOTS[b.slot].x;
    b.z = SLOTS[b.slot].z;
  }
  b.stage = Stage.Free;
  b.slot = -1;
  b.t = 0;
}

export function begin(b: Body, slot: number) {
  b.stage = Stage.Approach;
  b.slot = slot;
  b.t = 0;
  b.armed = false;
}

/** Advances one tick. Returns true on the tick an activity is completed. */
export function stepBody(b: Body, dir: Dir): boolean {
  b.moving = false;
  if (b.daze > 0) {
    b.daze -= DT;
    return false;
  }
  if (b.goof > 0) {
    b.goof -= DT;
    if (b.goof <= 0) b.sprint = SPRINT_SECONDS;
    return false;
  }
  b.sprint = Math.max(0, b.sprint - DT);
  if (b.stage !== Stage.Free) {
    if (dir === 0) b.armed = true;
    else if (b.armed) release(b);
  }

  if (b.stage === Stage.Approach) {
    const s = SLOTS[b.slot];
    const dx = s.x - b.x;
    const dz = s.z - b.z;
    const dist = Math.hypot(dx, dz);
    const step = b.speed * DT;
    b.t += DT;
    if (dist <= step) {
      b.x = s.px;
      b.z = s.pz;
      b.h = s.h;
      b.stage = Stage.Acting;
      b.t = 0;
    } else if (b.t > 1.5) {
      release(b);
    } else {
      b.x += (dx / dist) * step;
      b.z += (dz / dist) * step;
      b.h = Math.atan2(dz, dx);
      b.moving = true;
      collide(b);
    }
    return false;
  }

  if (b.stage === Stage.Acting) {
    const k = kindInfo(SLOTS[b.slot].kind);
    const before = b.t;
    b.t += DT;
    const done = before < k.duration && b.t >= k.duration;
    if (done && !k.seated) release(b);
    return done;
  }

  if (dir !== 0) {
    const { x, z } = b;
    const step = b.speed * (b.sprint > 0 ? SPRINT_FACTOR : 1) * DT;
    b.x += DIR_X[dir] * step;
    b.z += DIR_Z[dir] * step;
    b.h = DIR_ANGLE[dir];
    collide(b);
    // Pushing against a wall reads as standing still.
    b.moving = Math.hypot(b.x - x, b.z - z) > step * 0.3;
  }
  return false;
}

export function visibleAct(b: Body): Act {
  if (b.daze > 0) return Act.Startled;
  if (b.goof > 0) return Act.Goof;
  if (b.stage === Stage.Acting) return kindInfo(SLOTS[b.slot].kind).act;
  return b.moving ? Act.Walk : Act.Idle;
}

export function clearLine(x0: number, z0: number, x1: number, z1: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    // Slightly slim, so characters already touching a wall still count as clear.
    if (!isFree(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, BODY_RADIUS - 0.08)) return false;
  }
  return true;
}

/** The slot that pressing "interact" here would use, if any. */
export function findSlot(x: number, z: number, taken: (slot: number) => boolean): Slot | null {
  let best: Slot | null = null;
  let bestDist = INTERACT_RANGE;
  for (const s of SLOTS) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestDist && !taken(s.id) && clearLine(x, z, s.x, s.z)) {
      best = s;
      bestDist = d;
    }
  }
  return best;
}
