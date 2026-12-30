import { ASSASSIN_EYE_HEIGHT } from './constants';
import { Act } from './map';
import type { World } from './world';

export const ASSASSIN_RANGE = 18;
const CHARACTER_RADIUS = 0.42;
const CHARACTER_BOTTOM = 0.15;

interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface ShotRay extends Point3D {
  dx: number;
  dy: number;
  dz: number;
}

export interface ShotTarget {
  x: number;
  z: number;
  /** Height of the floor underfoot. */
  floor: number;
  height: number;
}

export function shotTarget(world: World, { x, z, act }: { x: number; z: number; act: Act }): ShotTarget {
  const seated = act === Act.Sit || act === Act.Sip || act === Act.Play;
  return { x, z, floor: world.floorAt(x, z), height: seated ? 1.2 : 1.75 };
}

/** The section of a ray inside a character's upright hit volume. */
export function characterHit(ray: ShotRay, target: ShotTarget): [entry: number, exit: number] | null {
  const x = target.x - ray.x;
  const z = target.z - ray.z;
  const flatSquared = ray.dx ** 2 + ray.dz ** 2;
  const distanceSquared = x ** 2 + z ** 2;
  let entry = 0;
  let exit = Infinity;
  if (flatSquared > 1e-12) {
    const along = x * ray.dx + z * ray.dz;
    const sidewaysSquared = distanceSquared - along ** 2 / flatSquared;
    if (sidewaysSquared >= CHARACTER_RADIUS ** 2) return null;
    const center = along / flatSquared;
    const half = Math.sqrt((CHARACTER_RADIUS ** 2 - sidewaysSquared) / flatSquared);
    entry = Math.max(entry, center - half);
    exit = center + half;
  } else if (distanceSquared >= CHARACTER_RADIUS ** 2) return null;

  const [feet, head] = [target.floor + CHARACTER_BOTTOM, target.floor + target.height];
  if (Math.abs(ray.dy) < 1e-6) {
    if (ray.y < feet || ray.y > head) return null;
  } else {
    const bottom = (feet - ray.y) / ray.dy;
    const top = (head - ray.y) / ray.dy;
    entry = Math.max(entry, Math.min(bottom, top));
    exit = Math.min(exit, Math.max(bottom, top));
  }
  return entry < exit ? [entry, exit] : null;
}

/** Converts the visible crosshair ray into a shot from the character's eye level. */
export function crosshairAim(world: World, view: ShotRay, shooter: { x: number; z: number }, targets: Iterable<ShotTarget>) {
  const eye: Point3D = { x: shooter.x, y: world.floorAt(shooter.x, shooter.z) + ASSASSIN_EYE_HEIGHT, z: shooter.z };
  const offset = Math.hypot(view.x - eye.x, view.y - eye.y, view.z - eye.z);
  let nearest = world.clip(view.x, view.y, view.z, view.dx, view.dy, view.dz, ASSASSIN_RANGE + offset);
  let aimAt = nearest;
  for (const target of targets) {
    const interval = characterHit(view, target);
    if (!interval || interval[0] >= nearest) continue;
    const [entry, exit] = interval;
    // Aim just inside the surface so a grazing shot still goes into the visible character.
    aimAt = entry + Math.min(0.08, (Math.min(exit, nearest) - entry) / 2);
    nearest = entry;
  }
  const dx = view.x + view.dx * aimAt - eye.x;
  const dy = view.y + view.dy * aimAt - eye.y;
  const dz = view.z + view.dz * aimAt - eye.z;
  return { yaw: Math.atan2(dz, dx), pitch: Math.atan2(-dy, Math.hypot(dx, dz)) };
}
