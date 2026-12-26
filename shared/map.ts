import { BODY_RADIUS } from './constants';

/** What a character is visibly doing. This is all anyone is ever told about a character. */
export const Act = {
  Idle: 0,
  Walk: 1,
  Sit: 2,
  Sip: 3,
  Reach: 4,
  Toss: 5,
  Look: 6,
  Bend: 7,
  Dance: 8,
  Play: 9,
  Startled: 10,
  Cheer: 11,
  Goof: 12,
} as const;
export type Act = (typeof Act)[keyof typeof Act];

export interface KindInfo {
  /** Shown in the prompt and the objective list. */
  label: string;
  /** Short name for the on-map marker. */
  place: string;
  act: Act;
  /** Seconds until the activity counts as done. Identical for NPCs and players. */
  duration: number;
  /** Seated activities continue until the character gets up. */
  seated?: boolean;
}

export const KINDS = {
  order: { label: 'Order at the café window', place: 'Café window', act: Act.Reach, duration: 3.5 },
  coffee: { label: 'Sip a coffee at a café table', place: 'Café tables', act: Act.Sip, duration: 5, seated: true },
  bench: { label: 'Rest on a bench', place: 'Bench', act: Act.Sit, duration: 5, seated: true },
  coin: { label: 'Toss a coin in the fountain', place: 'Fountain', act: Act.Toss, duration: 3 },
  window: { label: 'Do some window-shopping', place: 'Shop window', act: Act.Look, duration: 4 },
  post: { label: 'Post a letter', place: 'Postbox', act: Act.Reach, duration: 3 },
  fruit: { label: 'Squeeze the fruit', place: 'Fruit stall', act: Act.Reach, duration: 4 },
  flowers: { label: 'Smell the flowers', place: 'Flower cart', act: Act.Bend, duration: 3.5 },
  notice: { label: 'Read the notice board', place: 'Notice board', act: Act.Look, duration: 4.5 },
  dance: { label: 'Dance by the gramophone', place: 'Gramophone', act: Act.Dance, duration: 5 },
  telescope: { label: 'Peek through a telescope', place: 'Telescope', act: Act.Bend, duration: 4 },
  ducks: { label: 'Feed the ducks', place: 'Duck pond', act: Act.Toss, duration: 4 },
  tulips: { label: 'Tend the tulips', place: 'Tulip bed', act: Act.Bend, duration: 4 },
  drink: { label: 'Take a drink of water', place: 'Water tap', act: Act.Bend, duration: 3 },
  chess: { label: 'Make a move at chess', place: 'Chess table', act: Act.Play, duration: 5, seated: true },
  icecream: { label: 'Buy an ice cream', place: 'Ice cream cart', act: Act.Reach, duration: 3.5 },
} as const satisfies Record<string, KindInfo>;
export type Kind = keyof typeof KINDS;
export const KIND_LIST = Object.keys(KINDS) as Kind[];
export const kindInfo = (k: Kind): KindInfo => KINDS[k];

/** A single place where one character at a time can do an activity. */
export interface Slot {
  id: number;
  kind: Kind;
  /** Where the character stands before starting and after finishing. Always walkable. */
  x: number;
  z: number;
  /** Where the character is while doing it (on the seat, for seated activities). */
  px: number;
  pz: number;
  /** Facing, radians: direction (cos h, sin h) in the (x, z) plane. */
  h: number;
}

export type PropType =
  | 'cafe' | 'books' | 'florist' | 'toys' | 'tower' | 'postoffice' | 'grocer' | 'cinema'
  | 'fountain' | 'bench' | 'cafeTable' | 'chessTable' | 'notice' | 'gramophone' | 'telescope'
  | 'pond' | 'tree' | 'tulips' | 'tap' | 'icecream' | 'postbox' | 'fruit' | 'flowers'
  | 'lamp' | 'hedge' | 'planter';

export interface Prop {
  type: PropType;
  x: number;
  z: number;
  /** Quarter turns; 0 faces +z. */
  turn: number;
  w: number;
  d: number;
}

export type Collider = { x: number; z: number; w: number; d: number } | { x: number; z: number; r: number };

/** The town spans -HALF..HALF on both axes. */
export const HALF = 22;

export const PROPS: Prop[] = [];
export const COLLIDERS: Collider[] = [];
export const SLOTS: Slot[] = [];

const EAST = 0;
const WEST = Math.PI;
const NORTH = -Math.PI / 2;

function prop(type: PropType, x: number, z: number, w: number, d: number, turn = 0) {
  PROPS.push({ type, x, z, w, d, turn });
}
function box(type: PropType, x: number, z: number, w: number, d: number, turn = 0) {
  prop(type, x, z, w, d, turn);
  COLLIDERS.push({ x, z, w, d });
}
function round(type: PropType, x: number, z: number, r: number) {
  prop(type, x, z, r * 2, r * 2);
  COLLIDERS.push({ x, z, r });
}
function slot(kind: Kind, x: number, z: number, h: number, px = x, pz = z) {
  SLOTS.push({ id: SLOTS.length, kind, x, z, h, px, pz });
}
/** Slots in a ring, facing the centre. */
function ring(kind: Kind, x: number, z: number, r: number, angles: number[]) {
  for (const deg of angles) {
    const a = (deg * Math.PI) / 180;
    slot(kind, x + Math.cos(a) * r, z + Math.sin(a) * r, a + Math.PI);
  }
}
/** Two-seat bench. `turn` is the way it faces: 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
function bench(x: number, z: number, turn: number) {
  const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][turn];
  const sideways = turn % 2 === 1;
  box('bench', x, z, sideways ? 0.8 : 2.2, sideways ? 2.2 : 0.8, turn);
  for (const s of [-0.5, 0.5]) {
    const sx = x + (sideways ? 0 : s);
    const sz = z + (sideways ? s : 0);
    slot('bench', sx + fx * 0.95, sz + fz * 0.95, Math.atan2(fz, fx), sx + fx * 0.08, sz + fz * 0.08);
  }
}
/** Small table with a chair on the east and west side. */
function table(type: 'cafeTable' | 'chessTable', kind: Kind, x: number, z: number) {
  prop(type, x, z, 1, 1);
  COLLIDERS.push({ x, z, r: 0.5 });
  for (const s of [-1, 1]) {
    const cx = x + s * 0.95;
    COLLIDERS.push({ x: cx, z, r: 0.28 });
    slot(kind, cx + s * 0.25, z + 0.85, s < 0 ? EAST : WEST, cx, z);
  }
}

// --- Buildings: along the two far edges, so they never hide anybody from the camera. ---
box('tower', -19.5, -19.5, 5, 5);
box('cafe', -11, -19.5, 10, 5);
box('books', -1, -19.5, 8, 5);
box('florist', 7.5, -19.5, 7, 5);
box('toys', 16.5, -19.5, 8, 5);
box('postoffice', -19.5, -11, 5, 8, 1);
box('grocer', -19.5, -1, 5, 8, 1);
box('cinema', -19.5, 9, 5, 8, 1);
slot('order', -13.4, -16.3, NORTH);
slot('order', -11.9, -16.3, NORTH);
for (const x of [-2.9, 0.9, 14.6, 18.4]) slot('window', x, -16.3, NORTH);
for (const z of [6.8, 11.2]) slot('window', -16.3, z, WEST);

// --- Café terrace ---
table('cafeTable', 'coffee', -14, -12.4);
table('cafeTable', 'coffee', -9.8, -12.4);
table('cafeTable', 'coffee', -5.6, -12.4);

// --- Shopfronts ---
for (const z of [-13.4, -8.6]) {
  round('postbox', -16.3, z, 0.4);
  slot('post', -15.3, z, WEST);
}
box('fruit', -15.8, -1, 1.2, 4.4, 1);
for (const z of [-2.4, -1, 0.4]) slot('fruit', -14.7, z, WEST);
box('flowers', 7.5, -14.2, 2.8, 1.1);
for (const x of [6.8, 8.2]) slot('flowers', x, -13.2, NORTH);

// --- Plaza ---
round('fountain', 0, 0, 2.5);
ring('coin', 0, 0, 3.2, [20, 75, 130, 195, 250, 320]);
bench(-4.5, -8, 0);
bench(4.5, -8, 0);
bench(-8.5, 1.5, 1);
bench(8.5, -2, 3);
box('notice', -6, 7, 2.6, 0.4);
for (const x of [-6.7, -5.3]) slot('notice', x, 7.95, NORTH);
round('gramophone', 14, -8, 0.9);
ring('dance', 14, -8, 2.3, [10, 70, 130, 190, 250, 310]);
for (const z of [-3, 0.5]) {
  round('telescope', 20.95, z, 0.35);
  slot('telescope', 20.05, z, EAST);
}
round('tap', 3.4, 9, 0.35);
slot('drink', 2.5, 9, EAST);
slot('drink', 3.4, 9.9, NORTH);
box('icecream', -12.5, 6, 2, 1.1);
for (const x of [-13.1, -11.9]) slot('icecream', x, 7.05, NORTH);

// --- Garden and chess corner ---
for (const z of [13.2, 17.8]) {
  box('tulips', -2, z, 4.4, 1.4);
  slot('tulips', -3.2, z + 1.2, NORTH);
  slot('tulips', -0.8, z + 1.2, NORTH);
}
table('chessTable', 'chess', -11, 13);
table('chessTable', 'chess', -11, 17.4);

// --- Park ---
round('pond', 13.5, 14, 3.4);
ring('ducks', 13.5, 14, 4.1, [30, 100, 160, 215, 300]);
bench(7.2, 14, 1);
bench(14.5, 7.8, 0);
bench(20.2, 15, 3);
for (const [x, z] of [[6.8, 8.2], [8.2, 19.6], [19.4, 20], [19.8, 8.6], [-16, 19.5], [-6.3, 20.2], [-15.6, 14.8]]) {
  round('tree', x, z, 0.4);
}

// --- Street furniture. Planters stand flush with the walls: a gap narrower than a person is a trap. ---
for (const [x, z] of [[-7.5, -5], [7.5, -5.5], [-7.5, 10.5], [5, 5], [11, -13], [-13.2, -4.4], [3.6, 16.5], [17.2, 4.6]]) {
  round('lamp', x, z, 0.2);
}
for (const [x, z] of [[2.5, -16.4], [-16.4, 3.8], [12, -16.4], [-16.4, -6]]) box('planter', x, z, 1.2, 1.2);
for (let v = -18; v <= 20; v += 4) {
  if (v < 20) box('hedge', v + 2, HALF - 0.3, 3.7, 0.8);
  if (v > -18) box('hedge', HALF - 0.3, v, 0.8, 3.7);
}

export const OBJECTIVE_KINDS = KIND_LIST.filter((k) => SLOTS.some((s) => s.kind === k));

/** True when a circle at (x, z) touches nothing solid. */
export function isFree(x: number, z: number, radius = BODY_RADIUS): boolean {
  const lim = HALF - radius;
  if (Math.abs(x) > lim || Math.abs(z) > lim) return false;
  for (const c of COLLIDERS) {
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
