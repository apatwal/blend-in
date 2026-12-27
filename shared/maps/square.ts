import { World } from '../world';
import type { PropType } from '../map';
import { EAST, NORTH, Plan, rows, WEST } from './plan';

const HALF = 22;
const p = new Plan();

/** A building with an awning over its shopfront. */
function shop(type: PropType, x: number, z: number, w: number, d: number, turn = 0) {
  p.box(type, x, z, w, d, turn);
  if (turn) p.block(x + w / 2 + 0.55, z, 1.1, d, 2, 2.75);
  else p.block(x, z + d / 2 + 0.55, w, 1.1, 2, 2.75);
}

// --- Buildings along two sides. The other two look out on the street. ---
p.box('tower', -19.5, -19.5, 5, 5);
shop('cafe', -11, -19.5, 10, 5);
shop('books', -1, -19.5, 8, 5);
shop('florist', 7.5, -19.5, 7, 5);
shop('toys', 16.5, -19.5, 8, 5);
shop('postoffice', -19.5, -11, 5, 8, 1);
shop('grocer', -19.5, -1, 5, 8, 1);
shop('cinema', -19.5, 9, 5, 8, 1);
p.slot('order', -13.4, -16.3, NORTH);
p.slot('order', -11.9, -16.3, NORTH);
for (const x of [-2.9, 0.9, 14.6, 18.4]) p.slot('window', x, -16.3, NORTH);
for (const z of [6.8, 11.2]) p.slot('window', -16.3, z, WEST);

// Hedges across the alleys: anybody in there would be cornered.
for (const [x, w] of [[-16.5, 1], [-5.5, 1], [3.5, 1], [21.25, 1.5]]) p.box('hedge', x, -17.4, w, 0.8);
p.box('hedge', -17.4, -16, 0.8, 2);

// --- Café terrace ---
p.table('cafeTable', 'coffee', -14, -12.4);
p.table('cafeTable', 'coffee', -9.8, -12.4);
p.table('cafeTable', 'coffee', -5.6, -12.4);

// --- Shopfronts ---
for (const z of [-13.4, -8.6]) {
  p.round('postbox', -16.3, z, 0.4);
  p.slot('post', -15.3, z, WEST);
}
p.box('fruit', -15.8, -1, 1.2, 4.4, 1);
for (const z of [-2.4, -1, 0.4]) p.slot('fruit', -14.7, z, WEST);
p.box('flowers', 7.5, -14.2, 2.8, 1.1);
for (const x of [6.8, 8.2]) p.slot('flowers', x, -13.2, NORTH);

// --- Plaza ---
p.round('fountain', 0, 0, 2.5);
p.ring('coin', 0, 0, 3.2, [20, 75, 130, 195, 250, 320]);
p.bench(-4.5, -8, 0);
p.bench(4.5, -8, 0);
p.bench(-8.5, 1.5, 1);
p.bench(8.5, -2, 3);
p.box('notice', -6, 7, 2.6, 0.4);
for (const x of [-6.7, -5.3]) p.slot('notice', x, 7.95, NORTH);
p.round('gramophone', 14, -8, 0.9);
p.ring('dance', 14, -8, 2.3, [10, 70, 130, 190, 250, 310]);
for (const z of [-3, 0.5]) {
  p.round('telescope', 20.95, z, 0.35);
  p.slot('telescope', 20.05, z, EAST);
}
p.round('tap', 3.4, 9, 0.35);
p.slot('drink', 2.5, 9, EAST);
p.slot('drink', 3.4, 9.9, NORTH);
p.box('icecream', -12.5, 6, 2, 1.1);
for (const x of [-13.1, -11.9]) p.slot('icecream', x, 7.05, NORTH);

// --- The bandstand: bars all round, and no band. ---
const BAND = { x: 14.5, z: 0.5, size: 6 };
for (const s of [-1, 1]) {
  p.box('bars', BAND.x, BAND.z + (s * BAND.size) / 2, BAND.size, 0.3, s > 0 ? 2 : 0);
  p.box('bars', BAND.x + (s * BAND.size) / 2, BAND.z, 0.3, BAND.size);
}
p.prop('bandstand', BAND.x, BAND.z, BAND.size, BAND.size);
p.block(BAND.x, BAND.z, BAND.size + 0.8, BAND.size + 0.8, 3, 3.5);
for (const s of [-0.7, 0.7]) p.slot('bandstand', BAND.x + s, 4.45, NORTH);

// --- Garden and chess corner ---
for (const z of [13.2, 17.8]) {
  p.box('tulips', -2, z, 4.4, 1.4);
  p.slot('tulips', -3.2, z + 1.2, NORTH);
  p.slot('tulips', -0.8, z + 1.2, NORTH);
}
p.table('chessTable', 'chess', -11, 13);
p.table('chessTable', 'chess', -11, 17.4);

// --- Park ---
p.round('pond', 13.5, 14, 3.4);
p.ring('ducks', 13.5, 14, 4.1, [30, 100, 160, 215, 300]);
p.bench(7.2, 14, 1);
p.bench(14.5, 7.8, 0);
p.bench(20.9, 15, 3); // Right up against the hedge.
for (const [x, z] of [[6.8, 8.2], [8.2, 19.6], [19.4, 20], [19.8, 8.6], [-16, 19.5], [-6.3, 20.2], [-15.6, 14.8]]) {
  p.round('tree', x, z, 0.4);
  p.block(x, z, 1.3, 1.3, 1.5, 3.3);
}

// --- Street furniture. Planters stand flush with the walls: a gap narrower than a person is a trap. ---
for (const [x, z] of [[-7.5, -5], [7.5, -5.5], [-7.5, 10.5], [5, 5], [11, -13], [-13.2, -4.4], [3.6, 16.5], [18.6, 5.6]]) {
  p.round('lamp', x, z, 0.2);
}
for (const [x, z] of [[2.5, -16.4], [-16.4, 3.8], [12, -16.4], [-16.4, -6]]) p.box('planter', x, z, 1.2, 1.2);
for (let v = -18; v <= 20; v += 4) {
  if (v < 20) p.box('hedge', v + 2, HALF - 0.3, 3.7, 0.8);
  if (v > -18) p.box('hedge', HALF - 0.3, v, 0.8, 3.7);
}

// --- Vents ---
p.vent('the bookshop', -1.5, -12.5);
p.vent('the toy shop', 17, -12.8);
p.vent('the cinema', -12.5, 2.5);
p.vent('the chess tables', -7.6, 15.4);
p.vent('the duck pond', 17.6, 19.6);

export const square = new World('square', 'Town Square', HALF, p, { x: 0, z: 5 }, {
  name: 'the bandstand',
  keeper: 'the bandleader',
  kind: 'bandstand',
  door: { x: BAND.x, z: 4.6 },
  cell: rows([BAND.x - 0.7, BAND.x + 0.7, BAND.x - 2.1, BAND.x + 2.1], [BAND.z, BAND.z - 1.7, BAND.z + 1.7]),
});
