import type { Collider, Kind, Prop, PropType, Slot } from '../map';

export const EAST = 0;
export const SOUTH = Math.PI / 2;
export const WEST = Math.PI;
export const NORTH = -Math.PI / 2;

/** Collects a map's furniture, walls and activity spots while its layout is being written down. */
export class Plan {
  readonly props: Prop[] = [];
  readonly colliders: Collider[] = [];
  readonly slots: Slot[] = [];

  /** Something to look at that nobody bumps into. */
  prop(type: PropType, x: number, z: number, w: number, d: number, turn = 0) {
    this.props.push({ type, x, z, w, d, turn });
  }
  box(type: PropType, x: number, z: number, w: number, d: number, turn = 0) {
    this.prop(type, x, z, w, d, turn);
    this.colliders.push({ x, z, w, d });
  }
  round(type: PropType, x: number, z: number, r: number) {
    this.prop(type, x, z, r * 2, r * 2);
    this.colliders.push({ x, z, r });
  }
  slot(kind: Kind, x: number, z: number, h: number, px = x, pz = z) {
    this.slots.push({ id: this.slots.length, kind, x, z, h, px, pz });
  }
  /** Slots in a ring, facing the centre. */
  ring(kind: Kind, x: number, z: number, r: number, angles: number[]) {
    for (const deg of angles) {
      const a = (deg * Math.PI) / 180;
      this.slot(kind, x + Math.cos(a) * r, z + Math.sin(a) * r, a + Math.PI);
    }
  }
  /** Two-seat bench. `turn` is the way it faces: 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
  bench(x: number, z: number, turn: number) {
    const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][turn];
    const sideways = turn % 2 === 1;
    this.box('bench', x, z, sideways ? 0.8 : 2.2, sideways ? 2.2 : 0.8, turn);
    for (const s of [-0.5, 0.5]) {
      const sx = x + (sideways ? 0 : s);
      const sz = z + (sideways ? s : 0);
      this.slot('bench', sx + fx * 0.95, sz + fz * 0.95, Math.atan2(fz, fx), sx + fx * 0.08, sz + fz * 0.08);
    }
  }
  /** Small table with a chair on the east and west side. */
  table(type: PropType, kind: Kind, x: number, z: number) {
    this.prop(type, x, z, 1, 1);
    this.colliders.push({ x, z, r: 0.5 });
    for (const s of [-1, 1]) {
      const cx = x + s * 0.95;
      this.colliders.push({ x: cx, z, r: 0.28 });
      this.slot(kind, cx + s * 0.25, z + 0.85, s < 0 ? EAST : WEST, cx, z);
    }
  }
}
