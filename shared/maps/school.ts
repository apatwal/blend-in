import { World } from '../world';
import { EAST, NORTH, Plan, SOUTH, WEST } from './plan';

/*
 * South Brunswick High, seen with the roof off. Partition walls are waist-high so that
 * nobody disappears behind one. North and west are the far sides, so tall things go there.
 *
 *        classroom │ science lab │ library
 *                  │             │      ┌─────────
 *        ──── ─────┴──── ────────┴─ ────┤ Manny's
 *        lockers      hallway           └──door───
 *        ──── ─────┐             ┌──────── ───────
 *        cafeteria │    lobby    │ gym
 */
const HALF = 22;
const WALL = 0.3;
const p = new Plan();

/** An east-west wall at `z`, with doorways cut out of it. */
function wallX(z: number, from: number, to: number, doors: [number, number][] = []) {
  let x = from;
  for (const [a, b] of [...doors, [to, to]]) {
    if (a > x) p.box('wall', (x + a) / 2, z, a - x, WALL);
    x = b;
  }
}
/** A north-south wall at `x`. */
function wallZ(x: number, from: number, to: number, doors: [number, number][] = []) {
  let z = from;
  for (const [a, b] of [...doors, [to, to]]) {
    if (a > z) p.box('wall', x, (z + a) / 2, WALL, a - z);
    z = b;
  }
}

wallX(-4, -HALF, 14, [[-17.5, -14.5], [-5.2, -2.2], [6.5, 9.5]]);
wallZ(-9.5, -HALF, -4.15, [[-19.6, -16.6]]);
wallZ(2, -HALF, -4.15, [[-19.6, -16.6]]);
wallX(3, -HALF, -6, [[-16, -12.6]]);
wallX(3, 6, HALF, [[12, 15.4]]);
wallZ(-6, 3.15, HALF, [[10, 13.4]]);
wallZ(6, 3.15, HALF, [[10, 13.4]]);

// --- Manny's Room: bars all round. The door is there to be looked at; nobody walks through it. ---
p.box('bars', 14, -8, WALL, 8.3);
p.box('bars', 18, -12, 8, WALL);
p.box('bars', 18, -4, 8, WALL, 2);
// The side nearest the camera is the edge of the map; these bars are for show.
p.prop('bars', 21.9, -8, 0.2, 8);
p.box('couch', 20.9, -9.6, 1.1, 3, 3);
p.box('teacher', 16.2, -11, 2.2, 0.9);
p.slot('manny', 17.3, -3.05, NORTH);
p.slot('manny', 18.7, -3.05, NORTH);

// --- Hallway ---
p.box('lockers', -10, -3.55, 7, 0.6);
for (const x of [-12.6, -10.8, -9.2, -7.4]) p.slot('locker', x, -2.65, NORTH);
p.box('lockers', 2.2, -3.55, 6.4, 0.6);
for (const x of [0, 2.2, 4.4]) p.slot('locker', x, -2.65, NORTH);
p.box('lockers', -21.65, -0.5, 0.6, 5, 1);
for (const z of [-1.8, 0.8]) p.slot('locker', -20.75, z, WEST);
p.box('notice', 11.8, -3.6, 2.6, 0.4);
for (const x of [11.1, 12.5]) p.slot('notice', x, -2.75, NORTH);
for (const x of [-10.4, -8.6]) {
  p.round('tap', x, 2.5, 0.35);
  p.slot('drink', x, 1.6, SOUTH);
}
p.round('plant', 21.4, 2.3, 0.45);
p.round('plant', 21.4, -3.3, 0.45);

// --- Classroom: everybody faces the board. ---
p.prop('whiteboard', -16, -21.9, 7, 0.1);
for (const x of [-18.4, -13.6]) p.slot('board', x, -21.2, NORTH);
p.box('teacher', -16, -19.6, 2.2, 0.9);
for (const x of [-19.6, -16, -12.4]) {
  for (const z of [-16.2, -12.6, -9]) {
    p.box('desk', x, z, 1.1, 0.7);
    p.colliders.push({ x, z: z + 0.8, r: 0.28 });
    p.slot('lesson', x + 0.85, z + 0.85, NORTH, x, z + 0.78);
  }
}

// --- Science lab ---
p.box('cabinet', -3.6, -21.6, 7, 0.75);
for (const x of [-6.4, -1.2]) {
  for (const z of [-14, -8.8]) {
    p.box('labTable', x, z, 2.8, 1.2);
    for (const s of [-0.7, 0.7]) p.slot('lab', x + s, z + 1.1, NORTH);
  }
}

// --- Library ---
p.box('bookcase', 6.4, -21.55, 7.4, 0.8);
p.box('bookcase', 15.6, -21.55, 7.4, 0.8);
for (const x of [4.6, 8.2, 13.8, 17.4]) p.slot('shelf', x, -20.6, NORTH);
p.table('readingTable', 'reading', 6, -14.6);
p.table('readingTable', 'reading', 11, -14.6);
p.table('readingTable', 'reading', 5, -9);
for (const z of [-18.6, -16.4, -14.2]) {
  p.box('computer', 21.4, z, 0.9, 1.3, 3);
  p.colliders.push({ x: 20.45, z, r: 0.28 });
  p.slot('essay', 19.6, z, EAST, 20.45, z);
}

// --- Cafeteria ---
for (const z of [6.2, 8.4]) {
  p.box('vending', -21.5, z, 0.9, 1.5, 1);
  p.slot('vending', -20.4, z, WEST);
}
for (const [x, z] of [[-10.2, 7.2], [-10.2, 16.8], [-16.8, 12], [-16.8, 16.8]]) {
  p.box('lunchTable', x, z, 3.8, 2.1);
  for (const dx of [-0.95, 0.95]) {
    p.slot('lunch', x + dx, z - 1.5, SOUTH, x + dx, z - 0.82);
    p.slot('lunch', x + dx, z + 1.5, NORTH, x + dx, z + 0.82);
  }
}
p.box('counter', -14, 21.4, 7, 0.9, 2);
for (const x of [-16.4, -14, -11.6]) p.slot('lunchline', x, 20.4, SOUTH);

// --- Lobby ---
p.round('viking', 0, 7.6, 1.3);
p.ring('viking', 0, 7.6, 2.05, [20, 90, 160]);
p.box('trophyCase', -5.5, 6.4, 0.7, 4, 1);
for (const z of [5.4, 7.4]) p.slot('trophies', -4.7, z, WEST);
p.round('boombox', 0, 15.6, 0.8);
p.ring('rally', 0, 15.6, 2.1, [15, 80, 145, 210, 330]);
p.bench(-5.2, 17.6, 1);
p.bench(5.2, 17.6, 3);
p.round('plant', -5.3, 21.2, 0.45);
p.round('plant', 5.3, 21.2, 0.45);
p.round('plant', 5.4, 4, 0.45);

// --- Gym ---
// Flush with the edge: nobody fits behind them, so nobody can get stuck there.
p.round('hoop', 21.75, 11.7, 0.25);
for (const [x, z] of [[17.4, 11.7], [17.9, 9.6], [17.9, 13.8]]) p.slot('freethrow', x, z, Math.atan2(11.7 - z, 21.75 - x));
p.round('hoop', 9.4, 21.75, 0.25);
for (const x of [8.2, 10.6]) p.slot('freethrow', x, 17.6, Math.atan2(21.75 - 17.6, 9.4 - x));
p.box('bleachers', 16.8, 20.9, 8, 1.9, 2);
for (const x of [13.8, 15.8, 17.8, 19.8]) p.slot('bleachers', x, 19.5, NORTH, x, 20.25);

export const school = new World('school', 'South Brunswick High', HALF, p, { x: 0, z: 1 }, {
  name: 'Manny’s Room',
  kind: 'manny',
  door: { x: 18, z: -2.9 },
  cell: [{ x: 18, z: -6.2 }, { x: 16.2, z: -7.2 }, { x: 19, z: -8 }, { x: 17.3, z: -8.8 }, { x: 15.4, z: -5.4 }, { x: 20.4, z: -5.6 }, { x: 18.6, z: -10.2 }, { x: 15.4, z: -9.2 }, { x: 16.9, z: -5.3 }, { x: 19.4, z: -6.6 }],
});
