import type * as THREE from 'three';
import type { World } from '../../shared/world';

/** Eye level in first person, and the point the camera swings around when it hangs further back. */
const EYE = 1.42;
const PIVOT = 2.02;
/** How far the camera leans to the right, so that whoever is straight ahead is not hidden behind its owner. */
const SHOULDER = 0.5;
/** Closer than this, somebody would mostly be looking at the inside of their own hat. */
const TOO_CLOSE = 0.95;
export const FURTHEST = 8;
const NEAREST = 1.6;
export const LOWEST = -0.55;
export const STEEPEST = 1.2;

/** A camera on an invisible stick behind somebody's head. It never goes through a wall. */
export class Rig {
  /** The way it looks: an angle in the (x, z) plane, like a character's heading. */
  yaw = -Math.PI / 2;
  /** How far down it looks. */
  pitch = 0.2;
  /** Length of the stick. 0 is first person. */
  length = 4.6;
  /** Its length right now, with walls taken into account. */
  private reach = 4.6;
  private lastLength = 4.6;

  look(right: number, down: number, maxPitch = STEEPEST) {
    this.yaw = Math.atan2(Math.sin(this.yaw + right), Math.cos(this.yaw + right));
    this.pitch = Math.max(LOWEST, Math.min(maxPitch, this.pitch + down));
  }

  zoomBy(factor: number) {
    if (this.length) this.length = this.length * factor < NEAREST ? 0 : Math.min(FURTHEST, this.length * factor);
    else if (factor > 1) this.length = NEAREST;
  }
  /** Swaps between looking over a shoulder and looking through a pair of eyes. */
  toggle() {
    if (this.length) this.lastLength = this.length;
    this.length = this.length ? 0 : this.lastLength;
  }

  /** Whether the camera is so close that its owner would be in the way. */
  get inside() {
    return this.reach < TOO_CLOSE;
  }

  /** Follows somebody through the world. */
  follow(camera: THREE.PerspectiveCamera, world: World, x: number, floor: number, z: number, dt: number, length = this.length) {
    const cos = Math.cos(this.pitch);
    const [dx, dy, dz] = [-Math.cos(this.yaw) * cos, Math.sin(this.pitch), -Math.sin(this.yaw) * cos];
    const y = floor + EYE + (PIVOT - EYE) * Math.min(1, length / NEAREST);
    if (length) {
      const [rx, rz] = [-Math.sin(this.yaw), Math.cos(this.yaw)];
      const lean = world.clip(x, y, z, rx, 0, rz, SHOULDER);
      x += rx * lean;
      z += rz * lean;
    }
    const room = length ? world.clip(x, y, z, dx, dy, dz, length) : 0;
    // Jumps in front of a wall at once, but takes its time coming back out.
    this.reach = room < this.reach ? room : this.reach + (room - this.reach) * (1 - Math.exp(-dt * 7));
    this.aim(camera, x, y, z, this.reach);
  }

  /** Looks at a point from a distance, walls or no walls. */
  aim(camera: THREE.PerspectiveCamera, x: number, y: number, z: number, distance: number, yaw = this.yaw, pitch = this.pitch) {
    const cos = Math.cos(pitch);
    camera.position.set(x - Math.cos(yaw) * cos * distance, y + Math.sin(pitch) * distance, z - Math.sin(yaw) * cos * distance);
    camera.rotation.set(-pitch, -yaw - Math.PI / 2, 0, 'YXZ');
  }
}
