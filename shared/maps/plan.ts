import { heightAt, TALL, type Block, type Collider, type Floor, type Kind, type Prop, type PropType, type Slot, type Vent } from '../map';

export const EAST = 0;
export const SOUTH = Math.PI / 2;
export const WEST = Math.PI;
export const NORTH = -Math.PI / 2;

/** Clear height of a square doorway, and where the curve of a round one begins. */
export const DOOR_HEIGHT = 2.6;
export const ARCH_SPRING = 1.3;

/** Every combination of these, going through the first list fastest. */
export const rows = (xs: number[], zs: number[]) => zs.flatMap((z) => xs.map((x) => ({ x, z })));

/** Collects a map's furniture, walls and activity spots while its layout is being written down. */
export class Plan {
  readonly props: Prop[] = [];
  readonly blocks: Block[] = [];
  readonly colliders: Collider[] = [];
  readonly slots: Slot[] = [];
  readonly vents: Vent[] = [];
  readonly floors: Floor[] = [];

  /** `ceiling` is how high the walls go. Doorways are either square or round at the top. */
  constructor(readonly ceiling = Infinity, public doorway: 'lintel' | 'arch' = 'lintel') {}

  /** Raises a rectangle of floor. Comes before anything that stands on it. */
  raise(x0: number, z0: number, x1: number, z1: number, height: number) {
    const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    this.floors.push({ x, z, w, d, from: height, to: height, along: 'x' });
    this.block(x, z, w, d, 0, height);
  }
  /** A flight of stairs. `from` is the height at the western or northern end. */
  stairs(x0: number, z0: number, x1: number, z1: number, along: 'x' | 'z', from: number, to: number) {
    const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    this.floors.push({ x, z, w, d, from, to, along });
    const n = Math.ceil((along === 'x' ? w : d) / 0.5);
    for (let i = 0; i < n; i++) {
      const at = (i + 0.5) / n - 0.5;
      const top = Math.max(from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n);
      if (along === 'x') this.block(x + at * w, z, w / n, d, 0, top);
      else this.block(x, z + at * d, w, d / n, 0, top);
    }
  }

  /** Something to look at that nobody bumps into. */
  prop(type: PropType, x: number, z: number, w: number, d: number, turn = 0) {
    this.props.push({ type, x, z, w, d, turn });
  }
  box(type: PropType, x: number, z: number, w: number, d: number, turn = 0) {
    this.prop(type, x, z, w, d, turn);
    this.colliders.push({ x, z, w, d });
    const hi = type === 'wall' ? this.ceiling : TALL[type];
    const base = type === 'wall' ? 0 : heightAt(this.floors, x, z);
    if (hi) this.blocks.push({ x, z, w, d, lo: base, hi: base + hi, clear: type === 'bars' || type === 'glass' });
  }
  /** Something overhead or invisible that the view still stops at. */
  block(x: number, z: number, w: number, d: number, lo: number, hi: number) {
    this.blocks.push({ x, z, w, d, lo, hi });
  }
  /** An east-west wall at `z`, with doorways cut out of it. */
  wallX(z: number, from: number, to: number, thick: number, doors: [number, number][] = []) {
    this.wall(from, to, doors, (at, length, type) => (type ? this.prop(type, at, z, length, thick) : this.box('wall', at, z, length, thick)), (at, length, lo) => this.block(at, z, length, thick, heightAt(this.floors, at, z) + lo, this.ceiling));
  }
  /** A north-south wall at `x`. */
  wallZ(x: number, from: number, to: number, thick: number, doors: [number, number][] = []) {
    this.wall(from, to, doors, (at, length, type) => (type ? this.prop(type, x, at, thick, length, 1) : this.box('wall', x, at, thick, length)), (at, length, lo) => this.block(x, at, thick, length, heightAt(this.floors, x, at) + lo, this.ceiling));
  }
  private wall(from: number, to: number, doors: [number, number][], put: (at: number, length: number, type?: PropType) => void, block: (at: number, length: number, lo: number) => void) {
    let at = from;
    for (const [a, b] of doors) {
      if (a > at) put((at + a) / 2, a - at);
      put((a + b) / 2, b - a, this.doorway);
      if (this.doorway === 'lintel') block((a + b) / 2, b - a, DOOR_HEIGHT);
      else {
        // A round top, in three steps.
        const r = (b - a) / 2;
        block((a + b) / 2, r, ARCH_SPRING + r * 0.86);
        for (const s of [-0.75, 0.75]) block((a + b) / 2 + s * r, r / 2, ARCH_SPRING + r * 0.4);
      }
      at = b;
    }
    if (to > at) put((at + to) / 2, to - at);
  }
  round(type: PropType, x: number, z: number, r: number) {
    this.prop(type, x, z, r * 2, r * 2);
    this.colliders.push({ x, z, r });
    const [hi, base] = [TALL[type], heightAt(this.floors, x, z)];
    // The square that fits inside.
    if (hi) this.block(x, z, r * 1.4, r * 1.4, base, base + hi);
  }
  /** A grate in the floor. People walk right over it; only detectives know how to open one. */
  vent(name: string, x: number, z: number) {
    this.vents.push({ name, x, z });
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
