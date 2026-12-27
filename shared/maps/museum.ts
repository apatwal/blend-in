import type { Kind } from '../map';
import { World } from '../world';
import { EAST, NORTH, Plan, rows, SOUTH, WEST } from './plan';

/*
 * The Museum of Odd Art. Nine rooms, each its own colour, joined by wide arches. The arches in
 * the middle line up for long views; the outer ones are staggered, so going round means turning.
 *
 *        portraits  │  the mural  │ sculpture
 *        ───────  ──┴────   ─────┴──  ──────
 *        abstract      atrium       light
 *        art        │             │  room
 *        ──────  ───┴────   ─────┴───  ─────
 *        café       │  entrance   │ old bones
 */
const HALF = 22;
const WALL = 0.4;
/** Half the width of the middle row and column. */
const MID = 8;
const FACE = MID + WALL / 2;
const p = new Plan(4.8, 'arch');

p.wallX(-MID, -HALF, HALF, WALL, [[-18, -14], [-2.6, 2.6], [12, 16]]);
p.wallX(MID, -HALF, HALF, WALL, [[-15, -11], [-3, 3], [14, 18]]);
for (const [x, north, south] of [[-MID, -13, 16], [MID, -16, 13]]) {
  p.wallZ(x, -HALF, -FACE, WALL, [[north - 2, north + 2]]);
  p.wallZ(x, -FACE + WALL, FACE - WALL, WALL, [[-2.6, 2.6]]);
  p.wallZ(x, FACE, HALF, WALL, [[south - 2, south + 2]]);
}

const FACING = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** A picture on the wall at (x, z). `turn` is the way it faces: 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
function picture(kind: Kind, x: number, z: number, turn: number, w: number, back = 1.7) {
  const [fx, fz] = FACING[turn];
  p.prop('picture', x + fx * 0.05, z + fz * 0.05, turn % 2 ? 0.1 : w, turn % 2 ? w : 0.1, turn);
  // Wide ones have room for two.
  for (const s of w > 2.6 ? [-0.75, 0.75] : [0]) p.slot(kind, x + fx * back + fz * s, z + fz * back + fx * s, Math.atan2(-fz, -fx));
}

// --- Portraits ---
for (const x of [-19.2, -15, -10.8]) picture('portrait', x, -HALF, 0, 1.9);
for (const z of [-18.8, -14.6, -10.8]) picture('portrait', -HALF, z, 1, 1.9);
picture('portrait', -11, -FACE, 2, 1.9);
picture('portrait', -FACE, -18.6, 3, 1.9);
p.bench(-15, -15.8, 2);
p.bench(-15, -15, 0);
p.round('plant', -9, -21.2, 0.45);

// --- The giant mural ---
p.prop('mural', 0, -21.9, 10.4, 0.2);
for (const x of [-3.9, -1.3, 1.3, 3.9]) p.slot('mural', x, -17.6, NORTH);
p.bench(-2.6, -14.2, 2);
p.bench(2.6, -14.2, 2);
picture('portrait', -FACE + WALL, -18.8, 1, 1.9);
picture('abstract', FACE - WALL, -11.4, 3, 2.2);
p.round('plant', -7.2, -21.2, 0.45);
p.round('plant', 7.2, -21.2, 0.45);

// --- Sculpture court ---
// The display case, in the corner. Whoever is caught becomes an exhibit.
const CASE = { x: 15.6, z: -16.2 };
p.box('glass', (CASE.x + HALF) / 2, CASE.z, HALF - CASE.x, 0.3, 2);
p.box('glass', CASE.x, (CASE.z - HALF) / 2, 0.3, HALF + CASE.z);
p.prop('displayCase', (CASE.x + HALF) / 2, (CASE.z - HALF) / 2, HALF - CASE.x, HALF + CASE.z);
p.block((CASE.x + HALF) / 2, (CASE.z - HALF) / 2, HALF - CASE.x + 0.3, HALF + CASE.z + 0.3, 3.2, 3.5);
for (const x of [19.4, 20.8]) p.slot('exhibit', x, -15.25, NORTH);
p.round('statue', 11.2, -20.7, 1);
p.ring('statue', 11.2, -20.7, 1.95, [50, 130]);
for (const [x, z, a] of [[20.2, -10.2, 200], [10.6, -10.4, 330]]) {
  p.round('statue', x, z, 0.75);
  p.ring('statue', x, z, 1.6, [a, a + 70]);
}
// Easels stand between the display case and whoever is drawing what is in it.
for (const x of [15.6, 17.6]) {
  p.box('easel', x, -13.7, 0.8, 0.6);
  p.colliders.push({ x, z: -12.8, r: 0.28 });
  p.slot('sketch', x + (x < 17 ? -0.75 : 0.75), -12.6, NORTH, x, -12.8);
}
p.box('easel', 13.5, -17.6, 0.6, 0.8, 3);
p.colliders.push({ x: 12.6, z: -17.6, r: 0.28 });
p.slot('sketch', 12.4, -16.8, EAST, 12.6, -17.6);
picture('abstract', 14, -HALF, 0, 1.6);

// --- Abstract art ---
for (const z of [-5, 0, 5]) picture('abstract', -HALF, z, 1, 3, 2);
picture('abstract', -11, -FACE + WALL, 0, 2.2);
picture('abstract', -18.6, FACE - WALL, 2, 2.2);
for (const z of [-5.2, 5.2]) picture('abstract', -FACE, z, 3, 2.2);
p.bench(-15.6, -1.4, 3);
p.bench(-15.6, 1.4, 3);
p.bench(-14.8, 0, 1);
p.round('plant', -9.2, 7, 0.45);

// --- Atrium ---
p.round('knot', 0, 0, 1.9);
p.ring('statue', 0, 0, 2.8, [30, 120, 210, 300]);
for (const x of [-4.8, 4.8]) {
  for (const z of [-4.8, 4.8]) {
    p.round('column', x, z, 0.45);
    p.block(x, z, 0.75, 0.75, 0, p.ceiling);
  }
}
p.bench(-7.2, -5.4, 1);
p.bench(7.2, 5.4, 3);
for (const x of [-6.4, -5.2]) {
  p.round('tap', x, 7.4, 0.35);
  p.slot('drink', x, 6.5, SOUTH);
}
p.round('plant', 7, -7, 0.45);
p.round('plant', 7.2, 7.2, 0.45);
p.round('plant', -7.2, -7.2, 0.45);

// --- Light room ---
p.prop('lightFloor', 15.2, 0, 8, 8);
for (const [x, z, h] of [[12.8, -2.4, SOUTH], [15.2, -2.8, SOUTH], [17.6, -2, WEST], [13, 1.8, EAST], [15.6, 2.8, NORTH], [17.8, 2, NORTH], [15.2, 0, WEST]]) p.slot('lights', x, z, h);
for (const z of [-6.9, 6.9]) p.box('speaker', 21.3, z, 1, 1);
for (const z of [-3.4, 3.4]) picture('abstract', HALF, z, 3, 2.2);
p.bench(9.2, -5.4, 1);

// --- Café ---
p.box('cakeCounter', -21.45, 14.6, 1.1, 7, 1);
for (const z of [12.4, 14.6, 16.8]) p.slot('cake', -20.3, z, WEST);
for (const [x, z] of [[-16.6, 11.8], [-16.4, 15.4], [-16.8, 19.2], [-11.6, 13.2], [-11.4, 19.4]]) p.table('cafeTable', 'coffee', x, z);
p.round('plant', -21.2, 21.2, 0.45);
p.round('plant', -21.2, 9, 0.45);

// --- Entrance ---
p.box('ticketDesk', -4.9, 19.2, 3.6, 1, 2);
for (const x of [-6, -4.8, -3.6]) p.slot('ticket', x, 18, SOUTH);
p.box('giftShelf', 5.2, 21.5, 4.6, 0.9, 2);
for (const x of [3.9, 5.2, 6.5]) p.slot('gifts', x, 20.4, SOUTH);
p.round('giftTable', 4.8, 17, 0.8);
p.ring('gifts', 4.8, 17, 1.6, [70, 190, 310]);
p.round('guestbook', -5.6, 10.6, 0.35);
p.slot('guestbook', -5.6, 11.5, NORTH);
p.slot('guestbook', -4.7, 10.6, WEST);
p.round('donationBox', 5.4, 10.6, 0.45);
p.ring('donate', 5.4, 10.6, 1.35, [60, 150, 240]);
p.round('plant', -7.2, 21.2, 0.45);

// --- Old bones ---
p.box('dinosaur', 15.6, 14.2, 7.4, 2.6);
for (const x of [13.2, 15.4]) p.slot('bones', x, 12, SOUTH);
for (const x of [13.4, 15.6, 17.8]) p.slot('bones', x, 16.4, NORTH);
p.box('sarcophagus', 21, 11.8, 1.2, 2.6, 3);
for (const z of [11.2, 12.4]) p.slot('mummy', 19.9, z, EAST);
for (const x of [10.6, 14.4, 18.2]) {
  p.box('vases', x, 21.5, 2.2, 0.9, 2);
  for (const s of [-0.6, 0.6]) p.slot('vase', x + s, 20.5, SOUTH);
}
picture('portrait', 11.4, FACE, 0, 1.9);
// Flush with the wall: a gap as wide as a person is a trap.
p.bench(21.6, 17.4, 3);

// --- Vents ---
p.vent('the portraits', -12.5, -12);
p.vent('the sculptures', 10.4, -15);
p.vent('the light room', 10, 5.6);
p.vent('the café', -13.8, 16.8);
p.vent('the old bones', 10, 16.8);

export const museum = new World('museum', 'Museum of Odd Art', HALF, p, { x: 0, z: 15 }, {
  name: 'the display case',
  keeper: 'the curator',
  kind: 'exhibit',
  door: { x: 20.1, z: -15.1 },
  cell: rows([19.5, 18.1, 20.9, 16.7], [-18.9, -17.2, -20.6]),
});
