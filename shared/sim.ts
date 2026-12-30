import { CARRY_PACE, DOWN_SECONDS, DT, HEADINGS, RECHARGE_SECONDS, RUN_SPEED, SECOND_WIND, SPRINT_SECONDS, STAMINA, VENT_SECONDS, WALK_SPEED } from './constants';
import { Act, kindInfo } from './map';
import type { World } from './world';

export const Stage = { Free: 0, Approach: 1, Acting: 2, Vent: 3, Held: 4, Fly: 5, Down: 6 } as const;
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
  runSpeed: number;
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
  /** Seconds of running away left. Free, after goofing off or breaking out. */
  sprint: number;
  /** Seconds of running left in the bar. */
  stamina: number;
  /** The bar ran out and is still catching up. */
  winded: boolean;
  /** Ran on this tick, for whichever reason. */
  running: boolean;
  /** The vent being crawled to. */
  exit: number;
  /** Whoever is held overhead, or -1. */
  carrying: number;
  /** Seconds until these arms can lift somebody again. */
  arms: number;
  /** In flight: height of the feet above street level, and speed in each direction. */
  y: number;
  vx: number;
  vy: number;
  vz: number;
}

export function makeBody(x: number, z: number, h: number, speed = WALK_SPEED, runSpeed = RUN_SPEED): Body {
  return { x, z, h, speed, runSpeed, moving: false, stage: Stage.Free, slot: -1, t: 0, armed: true, daze: 0, goof: 0, sprint: 0, stamina: STAMINA, winded: false, running: false, exit: -1, carrying: -1, arms: 0, y: 0, vx: 0, vy: 0, vz: 0 };
}

/** Direction input: 0 is "none", 1..HEADINGS are even steps from +x towards +z. */
export type Dir = number;
export const DIR_ANGLE = Array.from({ length: HEADINGS + 1 }, (_, k) => (Math.max(0, k - 1) * Math.PI * 2) / HEADINGS);
/** The direction input nearest to an angle. */
export const dirOf = (angle: number): Dir => 1 + (((Math.round((angle * HEADINGS) / (Math.PI * 2)) % HEADINGS) + HEADINGS) % HEADINGS);
/** The same angle, between -π and π. */
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const DIR_X = DIR_ANGLE.map(Math.cos);
const DIR_Z = DIR_ANGLE.map(Math.sin);

/** Ends whatever the body is doing and puts it back on its feet. */
export function release(world: World, b: Body) {
  if (b.stage === Stage.Acting) {
    b.x = world.slots[b.slot].x;
    b.z = world.slots[b.slot].z;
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

/** Climbs into a vent, to come out of another one. */
export function crawl(b: Body, exit: number) {
  b.stage = Stage.Vent;
  b.exit = exit;
  b.t = 0;
}

/** Advances one tick. Returns true on the tick an activity is completed. */
export function stepBody(world: World, b: Body, dir: Dir, run = false): boolean {
  b.moving = b.running = false;
  const laden = b.carrying >= 0;
  const spend = run && dir !== 0 && !laden && !b.winded && b.stage === Stage.Free && b.sprint <= 0 && b.daze <= 0 && b.goof <= 0;
  if (spend) {
    b.stamina = Math.max(0, b.stamina - DT);
    if (b.stamina === 0) b.winded = true;
  } else {
    b.stamina = Math.min(STAMINA, b.stamina + (DT * STAMINA) / RECHARGE_SECONDS);
    if (b.stamina >= STAMINA * SECOND_WIND) b.winded = false;
  }
  // Somebody else decides where these go.
  if (b.stage === Stage.Held || b.stage === Stage.Fly) return false;
  if (b.stage === Stage.Down) {
    b.t += DT;
    if (b.t >= DOWN_SECONDS) release(world, b);
    return false;
  }
  if (b.stage === Stage.Vent) {
    const half = b.t < VENT_SECONDS / 2;
    b.t += DT;
    if (half && b.t >= VENT_SECONDS / 2) {
      b.x = world.vents[b.exit].x;
      b.z = world.vents[b.exit].z;
    }
    if (b.t >= VENT_SECONDS) release(world, b);
    return false;
  }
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
    else if (b.armed) release(world, b);
  }

  if (b.stage === Stage.Approach) {
    const s = world.slots[b.slot];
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
      release(world, b);
    } else {
      const { x, z } = b;
      b.x += (dx / dist) * step;
      b.z += (dz / dist) * step;
      b.h = Math.atan2(dz, dx);
      b.moving = true;
      world.settle(b, x, z);
    }
    return false;
  }

  if (b.stage === Stage.Acting) {
    const k = kindInfo(world.slots[b.slot].kind);
    const before = b.t;
    b.t += DT;
    const done = before < k.duration && b.t >= k.duration;
    if (done && !k.seated) release(world, b);
    return done;
  }

  if (dir !== 0) {
    const { x, z } = b;
    const fast = !laden && (spend || b.sprint > 0);
    const step = (fast ? b.runSpeed : laden ? b.speed * CARRY_PACE : b.speed) * DT;
    b.x += DIR_X[dir] * step;
    b.z += DIR_Z[dir] * step;
    b.h = DIR_ANGLE[dir];
    world.settle(b, x, z);
    // Pushing against a wall reads as standing still.
    b.moving = Math.hypot(b.x - x, b.z - z) > step * 0.3;
    b.running = fast && b.moving;
  }
  return false;
}

export function visibleAct(world: World, b: Body): Act {
  if (b.stage === Stage.Vent) return Act.Vent;
  if (b.stage === Stage.Held) return Act.Held;
  if (b.stage === Stage.Fly) return Act.Fly;
  if (b.stage === Stage.Down) return Act.Down;
  if (b.carrying >= 0) return b.moving ? Act.Haul : Act.Carry;
  if (b.daze > 0) return Act.Startled;
  if (b.goof > 0) return Act.Goof;
  if (b.stage === Stage.Acting) return kindInfo(world.slots[b.slot].kind).act;
  return b.moving ? (b.running ? Act.Run : Act.Walk) : Act.Idle;
}
