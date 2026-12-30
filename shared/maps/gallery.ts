import type { Kind } from '../map';
import { World } from '../world';
import { EAST, NORTH, Plan, rows, SOUTH, WEST } from './plan';

/*
 * The Grand Gallery, on two floors. A balcony runs around three sides of a sunken gallery, and
 * every room upstairs (^) looks down on something. No floor lies above another.
 *
 *        washrooms^ │   north balcony^        │ storage^
 *        ───  ──────┤ ┌─ stairs ────────┐    ├─────────
 *        │ Renais-  │ │                 │    │ holding cell
 *        │ sance      │  sunken gallery  │    ├─ bars ──
 *        │ Hall^    │ │                 │      security
 *           ────────┤ └──────── stairs ─┘    │
 *        bar^       │   south balcony^        │
 *                   └─────  ─────────────────┤
 *        disco^          stairs   entrance      cloakroom
 */
const HALF = 22;
const WALL = 0.4;
/** Height of the upper floor, and of the ceiling above everything. */
export const UP = 3.4;
export const TOP = 7.6;
/** Rooms on the lower floor that have a ceiling of their own. */
export const LOW = 3.2;
/** The walls west and south of the balcony, and the one that the sunken gallery shares with security. */
export const WEST_WALL = -8;
export const SOUTH_WALL = 7;
export const EAST_WALL = 13;
/** The sunken gallery, within the balcony. */
export const PIT = { x0: -3.5, x1: EAST_WALL, z0: -16.5, z1: 2 };
/** Where the disco stops and the entrance hall begins. */
export const LEDGE = -1;
const HALL = { x: -18.6, z0: -14, z1: -4.5 };
const RAIL = 0.2;
const p = new Plan(TOP);

// --- Upstairs ---
p.raise(-HALF, -HALF, PIT.x0, SOUTH_WALL, UP);
p.raise(PIT.x0, -HALF, EAST_WALL, PIT.z0, UP);
p.raise(PIT.x0, PIT.z1, EAST_WALL, SOUTH_WALL, UP);
p.raise(EAST_WALL, -HALF, HALF, -13, UP);
p.raise(-HALF, SOUTH_WALL, LEDGE, HALF, UP);
// Up to the west balcony, along the northern side of the gallery.
p.stairs(PIT.x0, PIT.z0, 4.5, -13.9, 'x', UP, 0);
// Up to the south balcony, in front of the yellow wall.
p.stairs(2.5, -0.6, 10.5, PIT.z1, 'x', 0, UP);
p.raise(10.5, -0.6, EAST_WALL, PIT.z1, UP);
// Down from the disco to the entrance hall.
p.stairs(LEDGE, SOUTH_WALL, 7, 9.8, 'x', UP, 0);

// --- Glass railings. Low enough to be thrown over. ---
const railX = (z: number, from: number, to: number) => p.box('rail', (from + to) / 2, z, to - from, RAIL);
const railZ = (x: number, from: number, to: number) => p.box('rail', x, (from + to) / 2, RAIL, to - from);
railZ(PIT.x0, -13.9, PIT.z1);
railX(PIT.z0, PIT.x0, EAST_WALL - 0.2);
railX(PIT.z1, PIT.x0, 10.5);
railX(-13.9, PIT.x0, 4.5);
railX(-0.6, 2.5, EAST_WALL - 0.2);
railZ(LEDGE, 9.8, HALF);
railX(9.8, LEDGE, 7);

// --- Walls ---
p.wallZ(WEST_WALL, -HALF, HALL.z0 - 0.2, WALL, [[-20.6, -18.2]]);
p.doorway = 'arch';
p.wallZ(WEST_WALL, HALL.z0 - 0.2, SOUTH_WALL + 0.2, WALL, [[-11.4, -7]]);
p.wallZ(HALL.x, HALL.z0 + 0.2, HALL.z1 - 0.2, WALL, [[-11.4, -7]]);
p.doorway = 'lintel';
p.wallX(HALL.z0, -HALF, WEST_WALL - 0.2, WALL, [[-21.5, -19.1]]);
p.wallX(HALL.z1, HALL.x - 0.2, WEST_WALL - 0.2, WALL);
p.wallX(SOUTH_WALL, WEST_WALL + 0.2, EAST_WALL - 0.2, WALL, [[-3.4, -1.2]]);
p.wallZ(EAST_WALL, -HALF, HALF, WALL, [[-20.4, -18.2], [-4.8, -2.4], [10.6, 13], [16.6, 20.4]]);
p.wallX(-13, EAST_WALL + 0.2, HALF, WALL);
p.wallX(15, EAST_WALL + 0.2, HALF, WALL);
// The ceilings of the low rooms.
p.block((EAST_WALL + HALF) / 2, (HALF - 13) / 2, HALF - EAST_WALL, HALF + 13, LOW, TOP);

const FACING = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** A picture on the wall at (x, z). `turn` is the way it faces: 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
function picture(kind: Kind, x: number, z: number, turn: number, w: number, back = 1.7) {
  const [fx, fz] = FACING[turn];
  p.prop('picture', x + fx * 0.05, z + fz * 0.05, turn % 2 ? 0.1 : w, turn % 2 ? w : 0.1, turn);
  // Wide ones have room for two.
  for (const s of w > 2.6 ? [-0.75, 0.75] : [0]) p.slot(kind, x + fx * back + fz * s, z + fz * back + fx * s, Math.atan2(-fz, -fx));
}
const face = (at: number, way: 1 | -1) => at + (way * WALL) / 2;

// --- The balcony. The skyline hangs at the top of the stairs, next to the way into Renaissance Hall. ---
picture('modern', face(WEST_WALL, 1), -14.9, 1, 4.4);
picture('modern', face(WEST_WALL, 1), -4.4, 1, 2.3);
picture('modern', face(WEST_WALL, 1), 0.2, 1, 2.6);
p.round('discus', -5.4, 3.7, 1);
p.ring('discus', -5.4, 3.7, 1.9, [250, 320, 30]);
p.bench(-6.5, 6.4, 2);
picture('modern', 1.6, face(SOUTH_WALL, -1), 2, 3);
picture('portrait', 5.6, face(SOUTH_WALL, -1), 2, 1.9);
picture('portrait', 8.8, face(SOUTH_WALL, -1), 2, 1.9);
picture('modern', face(EAST_WALL, -1), 4.6, 3, 2.2);
picture('modern', -3.6, -HALF, 0, 3.2);
picture('modern', 2.4, -HALF, 0, 2.2);
p.round('bronze', 9.4, -20.3, 0.85);
p.ring('bronze', 9.4, -20.3, 1.75, [30, 90, 150]);
for (const x of [5.2, 6.3]) {
  p.round('tap', x, -21.4, 0.35);
  p.slot('drink', x, -20.5, NORTH);
}
p.round('plant', 12.2, 6.2, 0.45);
p.round('plant', -7.2, -21.3, 0.45);

// --- Sunken gallery: walls to hang things on, on a green carpet. ---
p.prop('rug', 6, -7.2, 10.4, 8.4);
for (const [x, z] of [[4.4, -8.4], [8, -6.4]]) {
  p.box('partition', x, z, 0.3, 3.6);
  for (const s of [-1, 1]) {
    picture('modern', x + s * 0.15, z - 0.9, s > 0 ? 1 : 3, 1.3, 1.4);
    picture('modern', x + s * 0.15, z + 0.9, s > 0 ? 1 : 3, 1.3, 1.4);
  }
}
p.bench(5.6, -2.9, 2);
p.bench(10.2, -9.6, 3);
p.bench(1.6, -7.4, 1);
p.bench(6.2, -10.8, 0);
p.round('giant', -0.6, -3.4, 1.25);
p.ring('giant', -0.6, -3.4, 2.15, [340, 40, 90, 240]);
p.round('marble', 7.4, -14, 1.15);
p.ring('statue', 7.4, -14, 2.05, [40, 90, 140]);
for (const z of [-13.4, -10.8, -7.4]) picture('modern', face(EAST_WALL, -1), z, 3, 1.8);
picture('modern', PIT.x0, -9.6, 1, 2.6);

// --- Renaissance Hall ---
for (const x of [-16.6, -14, -10.4]) picture('masters', x, face(HALL.z0, 1), 0, 1.7);
picture('masters', -15.6, face(HALL.z1, -1), 2, 1.7);
picture('masters', -11.6, face(HALL.z1, -1), 2, 3.4);
picture('masters', -HALF, -9.2, 1, 1.7);
p.bench(-15.6, -9.2, 1);
p.bench(-11.2, -9.2, 3);

// --- Washrooms ---
p.box('urinals', -14, -14.45, 6.4, 0.5, 2);
for (const x of [-16.4, -14.8, -13.2, -11.6]) p.slot('urinal', x, -15.3, SOUTH);
p.box('stalls', -17.6, -21.1, 6.6, 1.8);
p.box('sinks', -11, -21.65, 3.8, 0.7);
for (const x of [-12.2, -11, -9.8]) p.slot('wash', x, -20.7, NORTH);

// --- The bar, and the disco south of it: one big dark room ---
p.box('discoBar', -13.6, -3.8, 7, 1);
for (const x of [-16.2, -14.5, -12.8, -11.1]) p.slot('bar', x, -2.5, NORTH);
for (const [x, z, h] of [[-20.6, 0.6, EAST], [-20.6, 3.2, EAST], [-9.4, 1.6, WEST], [-9.4, 4.2, WEST], [-3.2, 20.4, NORTH], [-6, 20.4, NORTH]]) {
  p.round('bananaChair', x, z, 0.5);
  p.slot('banana', x + Math.cos(h) * 1.05, z + Math.sin(h) * 1.05, h, x, z);
}
p.prop('discoFloor', -11.5, 13.6, 12, 10);
for (const [x, z, h] of [[-15.4, 10.6, SOUTH], [-12.2, 10.2, SOUTH], [-8.4, 10.8, WEST], [-16, 13.8, EAST], [-11.6, 13.6, WEST], [-7.6, 14.2, WEST], [-14.6, 16.8, NORTH], [-11, 17, NORTH], [-7.8, 17.2, NORTH]]) p.slot('disco', x, z, h);
for (const z of [8.4, 19]) p.box('speaker', -21.3, z, 1, 1);

// --- Entrance hall ---
p.box('ticketDesk', 4, 19.4, 3.6, 1, 2);
for (const x of [2.9, 4.1, 5.3]) p.slot('ticket', x, 18.2, SOUTH);
p.round('donationBox', 9.4, 16.4, 0.45);
p.ring('donate', 9.4, 16.4, 1.35, [60, 150, 240]);
p.round('guestbook', 3.2, 14.4, 0.35);
p.slot('guestbook', 3.2, 15.3, NORTH);
p.slot('guestbook', 4.1, 14.4, WEST);
picture('portrait', face(EAST_WALL, -1), 14.8, 3, 1.9);
picture('portrait', face(EAST_WALL, -1), 8.7, 3, 1.9);
p.round('plant', 0.2, 21.2, 0.45);
p.round('plant', 12.2, 21.3, 0.45);

// --- Cloakroom ---
p.box('lockers', 17.4, 21.7, 7, 0.6, 2);
for (const x of [15, 16.6, 18.2, 19.8]) p.slot('locker', x, 20.8, SOUTH);
p.bench(17.4, 15.6, 0);

// --- Security. The cell takes up its northern end; nobody walks through the gate. ---
p.box('bars', (EAST_WALL + 0.2 + HALF) / 2, -6.5, HALF - EAST_WALL - 0.2, 0.3, 2);
for (const x of [16.6, 18.4]) p.slot('holding', x, -5.4, NORTH);
p.box('cabinet', 21.6, -1.2, 0.8, 3, 3);
p.box('cabinet', 21.6, 11.6, 0.8, 3, 3);
for (const z of [-2, -0.4, 10.8, 12.4]) p.slot('files', 20.6, z, EAST);
p.box('monitors', 20.9, 5.4, 1.2, 5, 3);
for (const z of [3.8, 5.4, 7]) {
  p.colliders.push({ x: 19.7, z, r: 0.28 });
  p.slot('cctv', 18.9, z, EAST, 19.7, z);
}

// --- Storage ---
for (const [x, z] of [[15.2, -14.2], [18.4, -14.2], [20.8, -17], [20.8, -21.2], [16.6, -21]]) p.box('crate', x, z, 1.5, 1.4);
for (const [x, z, h] of [[15.2, -15.8, SOUTH], [18.4, -15.8, SOUTH], [19.2, -17, EAST], [19.2, -21, EAST], [16.6, -19.4, NORTH]]) p.slot('crate', x, z, h);

// --- Vents ---
p.vent('the balcony', 0.4, -18.6);
p.vent('Renaissance Hall', -13.4, -11);
p.vent('the bar', -15.4, 3);
p.vent('the disco', -3.6, 13.6);
p.vent('the cloakroom', 19.6, 18.2);

export const gallery = new World('gallery', 'The Grand Gallery', HALF, p, { x: 7, z: 14 }, {
  name: 'the holding cell',
  keeper: 'the night guard',
  kind: 'holding',
  door: { x: 17.5, z: -5.3 },
  cell: rows([17.5, 15.9, 19.1, 20.7], [-8.4, -9.9, -11.4]),
});
