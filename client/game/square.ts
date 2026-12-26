import * as THREE from 'three';
import type { Prop } from '../../shared/map';
import { WORLDS } from '../../shared/maps';
import { bars, cellDoor } from './jail';
import { Kit } from './kit';
import { board, lettering, OUTDOORS, Scenery } from './scenery';

const HALF = WORLDS.square.half;

const C = {
  stone: '#d9c7a8', stoneDark: '#c4ae8c', stoneLight: '#e6d8bd', grout: '#b89f7c',
  grass: '#8fb65a', grassDark: '#7da24d', path: '#e2cfa4', earth: '#8a5f43', earthDark: '#6b4733',
  wood: '#a8703f', woodDark: '#7d4f2d', woodLight: '#cf9a5e', iron: '#2f4a4a', ironLight: '#4b6b69',
  leaf: '#5e9a4a', leafLight: '#7db554', leafDark: '#47803f', water: '#58b8c4', waterLight: '#a6e0df',
  cream: '#f7ecd4', tomato: '#e4553a', marigold: '#ffb52e', teal: '#1f8a7d', pink: '#ee8fa5', plum: '#6b4168',
  glass: '#7fa9ad', brick: '#c66a4a',
};

interface Look {
  wall: string; trim: string; roof: string; awning: [string, string];
  height: number; style: 'gable' | 'flat' | 'hip'; sign: string; signBg: string;
}
const BUILDINGS: Partial<Record<Prop['type'], Look>> = {
  cafe: { wall: '#f2c879', trim: '#fff3d9', roof: '#b5533c', awning: ['#e4553a', '#fff3d9'], height: 4.6, style: 'gable', sign: 'The Idle Cup', signBg: '#7a2f22' },
  books: { wall: '#7fa7a3', trim: '#f4ead2', roof: '#3f5d63', awning: ['#2f5a5e', '#dcebe4'], height: 5.8, style: 'hip', sign: 'Dog-Ear Books', signBg: '#24464b' },
  florist: { wall: '#f0a9a0', trim: '#fff1e6', roof: '#8d5a78', awning: ['#7a9c4b', '#fff1e6'], height: 4.2, style: 'gable', sign: 'Petal & Stem', signBg: '#55703a' },
  toys: { wall: '#8cc0d6', trim: '#fff6df', roof: '#e0803d', awning: ['#ffb52e', '#e4553a'], height: 5.2, style: 'flat', sign: 'Wobbly Toys', signBg: '#a8442c' },
  postoffice: { wall: '#d9785a', trim: '#fbe9cf', roof: '#5b4a5e', awning: ['#345b8c', '#fbe9cf'], height: 5, style: 'hip', sign: 'Post Office', signBg: '#28466c' },
  grocer: { wall: '#b9cf8c', trim: '#fff7e0', roof: '#7b5a3a', awning: ['#1f8a7d', '#fff7e0'], height: 4.4, style: 'gable', sign: 'Good Pears', signBg: '#1a5f57' },
  cinema: { wall: '#9a7bb0', trim: '#ffe9c4', roof: '#54406a', awning: ['#54406a', '#ffb52e'], height: 6, style: 'flat', sign: 'The Matinee', signBg: '#3b2b4d' },
};

const jitter = (color: string, amount: number) => {
  const c = new THREE.Color(color);
  return c.offsetHSL((Math.random() - 0.5) * 0.01, 0, (Math.random() - 0.5) * amount);
};

function ground(k: Kit) {
  k.origin();
  k.box(HALF * 2 + 1.6, 0.5, HALF * 2 + 1.6, C.stoneDark, 0, -0.52, 0);
  const tile = new THREE.PlaneGeometry(1.94, 1.94);
  const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
  k.add(new THREE.PlaneGeometry(HALF * 2 + 1.6, HALF * 2 + 1.6), C.grout, { at: [0, -0.01, 0], rot: flat });
  for (let i = -11; i < 11; i++) {
    for (let j = -11; j < 11; j++) {
      k.add(tile, jitter((i + j) % 2 ? C.stone : C.stoneLight, 0.035), { at: [i * 2 + 1, 0, j * 2 + 1], rot: flat });
    }
  }
  // Round plaza with rings of paving.
  const rings: [number, string][] = [[7.2, C.stoneDark], [7, '#e9d3a7'], [5.6, '#d8b98a'], [5.3, '#f0dfba'], [3.9, C.stoneDark], [3.7, '#e3c998']];
  rings.forEach(([r, c], i) => k.disc(r, 40, c, 0, 0.012 + i * 0.008, 0));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    k.add(new THREE.PlaneGeometry(0.16, 1.4), '#c9a877', { at: [Math.cos(a) * 6.3, 0.07, Math.sin(a) * 6.3], rot: [-Math.PI / 2, 0, -a + Math.PI / 2] });
  }
  // Park lawn with rounded corners, and a path around the pond.
  const lawn = (x0: number, z0: number, x1: number, z1: number, r: number, color: string, y: number) => {
    const s = new THREE.Shape();
    s.moveTo(x0 + r, -z0).lineTo(x1 - r, -z0).quadraticCurveTo(x1, -z0, x1, -z0 - r).lineTo(x1, -z1 + r)
      .quadraticCurveTo(x1, -z1, x1 - r, -z1).lineTo(x0 + r, -z1).quadraticCurveTo(x0, -z1, x0, -z1 + r).lineTo(x0, -z0 - r).quadraticCurveTo(x0, -z0, x0 + r, -z0);
    k.add(new THREE.ShapeGeometry(s, 6), color, { at: [0, y, 0], rot: flat });
  };
  lawn(5.2, 6.2, 21.9, 21.9, 2.5, C.stoneDark, 0.012);
  lawn(5.45, 6.45, 21.9, 21.9, 2.3, C.grass, 0.022);
  k.disc(5.3, 36, C.path, 13.5, 0.032, 14);
  k.add(new THREE.PlaneGeometry(1.8, 4), C.path, { at: [11.4, 0.03, 8.45], rot: flat });
  k.add(new THREE.PlaneGeometry(4, 1.8), C.path, { at: [7.45, 0.034, 11.9], rot: flat });
  for (let i = 0; i < 60; i++) {
    const x = 6 + Math.random() * 15;
    const z = 7 + Math.random() * 14;
    if (Math.hypot(x - 13.5, z - 14) < 5.6) continue;
    k.add(new THREE.ConeGeometry(0.07, 0.22, 4), i % 6 ? C.grassDark : ['#fff3d9', C.pink, C.marigold][i % 3], { at: [x, 0.12, z] });
  }
  lawn(-5.2, 11.6, 1.2, 20.4, 1.2, C.stoneDark, 0.012);
  lawn(-5, 11.8, 1, 20.2, 1.1, C.grassDark, 0.022);
  lawn(-18, 12, -8.4, 21, 1.4, '#cdb58e', 0.012);
}

function building(k: Kit, glow: Kit, signs: THREE.Object3D, p: Prop, look: Look) {
  const turn = (p.turn * Math.PI) / 2;
  const w = p.turn % 2 ? p.d : p.w;
  const d = p.turn % 2 ? p.w : p.d;
  const H = look.height;
  k.origin(p.x, 0, p.z, turn);
  glow.origin(p.x, 0, p.z, turn);
  const f = d / 2;
  k.box(w, H, d, look.wall);
  k.box(w + 0.16, 0.5, d + 0.16, look.trim);
  k.box(w + 0.2, 0.22, d + 0.2, look.trim, 0, H - 0.1, 0);
  // Roof
  if (look.style === 'flat') {
    k.box(w + 0.3, 0.6, d + 0.3, look.roof, 0, H + 0.1, 0);
    k.box(w - 0.4, 0.62, d - 0.4, look.wall, 0, H + 0.12, 0);
    k.box(1.1, 0.9, 1.1, look.trim, w * 0.25, H + 0.6, -0.5);
  } else {
    const rh = look.style === 'gable' ? 2 : 1.7;
    const ridge = look.style === 'gable' ? w + 0.5 : w * 0.5;
    const s = new THREE.BufferGeometry();
    const [a, b, r] = [w / 2 + 0.3, d / 2 + 0.35, ridge / 2];
    const y = H + 0.1;
    const P = [[-a, y, b], [a, y, b], [a, y, -b], [-a, y, -b], [-r, y + rh, 0], [r, y + rh, 0]];
    const tri = [0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 1, 2, 5, 3, 0, 4];
    s.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((i) => P[i]), 3));
    k.add(s, look.roof);
    k.box(ridge + 0.1, 0.16, 0.22, look.trim, 0, y + rh - 0.06, 0);
    k.box(0.7, 1.5, 0.7, C.brick, w * 0.28, H + 0.7, -d * 0.2);
    k.box(0.86, 0.18, 0.86, look.trim, w * 0.28, H + 2.2, -d * 0.2);
  }
  // Shopfront: door in the middle, a display window either side.
  k.box(1.3, 2.2, 0.12, look.trim, 0, 0.1, f);
  k.box(1.02, 2, 0.16, look.roof, 0, 0.1, f + 0.02);
  glow.box(0.7, 0.8, 0.18, '#ffd98a', 0, 1.1, f + 0.03);
  const ww = w / 2 - 1.5;
  for (const s of [-1, 1]) {
    const x = s * (w / 4 + 0.35);
    k.box(ww + 0.24, 1.64, 0.14, look.trim, x, 0.62, f);
    glow.box(ww, 1.4, 0.18, '#ffcf7d', x, 0.74, f);
    k.box(0.08, 1.4, 0.22, look.trim, x, 0.74, f);
    k.box(ww + 0.4, 0.12, 0.4, look.trim, x, 0.54, f + 0.12);
    // Something on display.
    for (let i = 0; i < 3; i++) k.box(0.28, 0.25 + ((i * 7 + p.x) % 3 + 3) % 3 * 0.12, 0.05, [C.tomato, C.teal, C.marigold][i], x + (i - 1) * ww * 0.3, 0.76, f + 0.1);
  }
  // Striped awning
  const strips = Math.round(w / 0.62);
  for (let i = 0; i < strips; i++) {
    const sw = (w - 0.3) / strips;
    const x = -w / 2 + 0.15 + sw * (i + 0.5);
    k.box(sw, 0.09, 1.15, look.awning[i % 2], x, 2.42, f + 0.5, [0.38, 0, 0]);
    k.box(sw, 0.24, 0.06, look.awning[i % 2], x, 2.06, f + 1.02);
  }
  // Upstairs windows with sills and shutters
  if (H > 4.3) {
    const n = Math.max(2, Math.round(w / 2.6));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * (w - 0.8);
      const y = H - 1.12;
      k.box(0.98, 0.98, 0.1, look.trim, x, y - 0.06, f);
      glow.box(0.76, 0.8, 0.14, i % 2 ? '#ffd98a' : '#ffc46b', x, y, f);
      for (const s of [-1, 1]) k.box(0.26, 0.9, 0.12, look.roof, x + s * 0.62, y - 0.04, f);
      if (i % 2 === 0) {
        k.box(1, 0.2, 0.3, C.woodDark, x, y - 0.28, f + 0.18);
        for (let q = 0; q < 4; q++) k.ball(0.13, [C.pink, C.leaf, C.tomato, C.leafLight][q], x - 0.36 + q * 0.24, y - 0.04, f + 0.2, 1, 0);
      }
    }
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.675), new THREE.MeshBasicMaterial({ map: lettering(look.sign, look.signBg) }));
  sign.position.set(p.x + Math.sin(turn) * (f + 0.17), 2.96, p.z + Math.cos(turn) * (f + 0.17));
  sign.rotation.y = turn;
  k.box(3.76, 0.82, 0.12, look.trim, 0, 2.55, f + 0.05);
  signs.add(sign);
}

/** Houses across the street. Nobody ever gets there; they are something to look at. */
const HOUSES: Look[] = [
  { wall: '#e8b48a', trim: '#fff3d9', roof: '#8a4a3c', awning: ['#1f8a7d', '#fff3d9'], height: 5.4, style: 'gable', sign: 'Bun Intended', signBg: '#1a5f57' },
  { wall: '#93b7c9', trim: '#fff6df', roof: '#40586e', awning: ['#e4553a', '#fff3d9'], height: 6.8, style: 'flat', sign: 'Hotel Meh', signBg: '#7a2f22' },
  { wall: '#d8c17a', trim: '#fff7e0', roof: '#6f5a35', awning: ['#6b4168', '#fff3d9'], height: 4.6, style: 'gable', sign: 'Sew What', signBg: '#4b2f4a' },
  { wall: '#c98aa0', trim: '#fff1e6', roof: '#6d3f58', awning: ['#345b8c', '#fbe9cf'], height: 6, style: 'hip', sign: 'Curl Up & Dye', signBg: '#28466c' },
  { wall: '#9dbb8f', trim: '#fff7e0', roof: '#4e6b4a', awning: ['#ffb52e', '#e4553a'], height: 5.2, style: 'hip', sign: 'Knead a Hand', signBg: '#a8442c' },
];

function car(k: Kit, x: number, z: number, turn: number, color: string) {
  k.origin(x, 0, z, turn);
  k.box(3.4, 0.62, 1.5, color, 0, 0.32, 0).box(1.9, 0.6, 1.3, color, -0.15, 0.9, 0).box(1.96, 0.4, 1.1, C.glass, -0.15, 0.98, 0).box(1.6, 0.4, 1.36, C.glass, -0.15, 0.98, 0).box(3.5, 0.14, 1.56, C.cream, 0, 0.36, 0);
  for (const a of [-1.05, 1.05]) for (const b of [-0.72, 0.72]) k.cyl(0.33, 0.33, 0.2, 10, '#2b2530', a, 0.23, b, [Math.PI / 2, 0, 0]);
  for (const b of [-0.5, 0.5]) k.box(0.06, 0.18, 0.26, '#ffe2a0', 1.72, 0.62, b);
}

function surroundings(k: Kit, glow: Kit, signs: THREE.Object3D) {
  k.origin();
  const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
  k.add(new THREE.CircleGeometry(230, 40), '#9cbc70', { at: [0, -0.3, 0], rot: flat });
  // A street along the south and east, with a pavement on the far side.
  const strip = (from: number, to: number, color: string, y: number, length = 150) => {
    const mid = (from + to) / 2;
    k.add(new THREE.PlaneGeometry(length, to - from), color, { at: [0, y, mid], rot: flat }).add(new THREE.PlaneGeometry(to - from, length), color, { at: [mid, y, 0], rot: flat });
  };
  strip(22.8, 31, '#77707e', -0.16);
  strip(31, 40, C.stone, -0.1);
  strip(31, 31.3, C.stoneDark, -0.08);
  for (let v = -70; v < 22; v += 3.4) {
    k.add(new THREE.PlaneGeometry(1.7, 0.16), C.cream, { at: [v, -0.13, 26.9], rot: flat }).add(new THREE.PlaneGeometry(0.16, 1.7), C.cream, { at: [26.9, -0.13, v], rot: flat });
  }
  car(k, -9, 29.6, 0, '#e4684a');
  car(k, 9.5, 24.4, Math.PI, '#3fa08f');
  car(k, 29.6, -7, Math.PI / 2, '#f0b93a');
  car(k, 24.4, 12, -Math.PI / 2, '#8f79c4');
  const row = (turn: number, count: number, first: number) => {
    let at = first;
    for (let i = 0; i < count; i++) {
      const w = 7.5 + ((i * 5) % 3) * 1.4;
      const c = at + w / 2;
      const p: Prop = turn === 2 ? { type: 'cafe', x: c, z: 37, turn, w, d: 6 } : { type: 'cafe', x: 37, z: c, turn, w: 6, d: w };
      building(k, glow, signs, p, HOUSES[(i * 2 + turn) % HOUSES.length]);
      at += w + 0.6;
    }
  };
  row(2, 8, -40);
  row(3, 8, -40);
  // Behind the shops: back gardens, then hills.
  for (let i = 0; i < 26; i++) tree(k, i % 2 ? -28 - ((i * 7) % 11) : -40 + i * 3.1, i % 2 ? -40 + i * 3 : -28 - ((i * 5) % 9), i);
  k.origin();
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const r = 105 + ((i * 37) % 40);
    k.ball(24 + ((i * 13) % 16), ['#7fa860', '#8cb36b', '#74a066'][i % 3], Math.cos(a) * r, -8, Math.sin(a) * r, [1.6, 0.8 + (i % 4) * 0.12, 1.6], 2);
  }
}

function tree(k: Kit, x: number, z: number, i: number) {
  k.origin(x, 0, z, i * 1.3);
  const s = 0.85 + (i % 3) * 0.12;
  k.cyl(0.5, 0.5, 0.12, 8, C.earthDark);
  k.cyl(0.2, 0.12, 1.7 * s, 6, C.woodDark);
  k.ball(0.95 * s, C.leafDark, 0, 2.1 * s, 0, [1, 0.85, 1]);
  k.ball(0.75 * s, C.leaf, 0.35, 2.7 * s, 0.1, [1, 0.9, 1]);
  k.ball(0.55 * s, C.leafLight, -0.25, 3.1 * s, -0.1);
}

/** The floor, and a roof of bare ribs, so that whoever is held inside can be seen from any side. */
function bandstand(k: Kit, half: number) {
  for (let i = 0; i < 12; i++) k.box((half * 2) / 12 - 0.03, 0.04, half * 2, jitter(C.woodLight, 0.05), -half + ((i + 0.5) * half * 2) / 12, 0, 0);
  for (const x of [-half, half]) {
    for (const z of [-half, half]) k.box(0.5, 0.5, 0.5, C.stoneDark, x, 0, z).cyl(0.17, 0.13, 2.6, 8, C.cream, x, 0.5, z).ball(0.2, C.marigold, x, 3.5, z);
  }
  // A striped valance along the edge.
  const n = 12;
  for (const s of [-half, half]) {
    k.box(half * 2 + 0.3, 0.12, 0.3, C.cream, 0, 3.24, s).box(0.3, 0.12, half * 2 + 0.3, C.cream, s, 3.24, 0);
    for (let i = 0; i < n; i++) {
      const o = -half + ((i + 0.5) * half * 2) / n;
      k.box((half * 2) / n, 0.26, 0.2, i % 2 ? C.cream : C.tomato, o, 3, s).box(0.2, 0.26, (half * 2) / n, i % 2 ? C.cream : C.tomato, s, 3, o);
    }
  }
  const rise = 1.7;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const run = i % 2 ? half * Math.SQRT2 : half;
    k.add(new THREE.BoxGeometry(Math.hypot(run, rise), 0.09, 0.12), C.teal, { at: [(Math.cos(a) * run) / 2, 3.36 + rise / 2, (Math.sin(a) * run) / 2], rot: [0, -a, -Math.atan2(rise, run)] });
  }
  k.cyl(0.3, 0.2, 0.4, 8, C.cream, 0, 3.36 + rise - 0.15, 0);
  // On top, a note.
  k.ball(0.17, C.marigold, -0.08, 5.45, 0, [1.25, 0.9, 0.8]).box(0.05, 0.7, 0.05, C.marigold, 0.08, 5.45, 0).box(0.28, 0.1, 0.05, C.marigold, 0.2, 6.05, 0);
}

function prop(k: Kit, glow: Kit, p: Prop, i: number) {
  const turn = (p.turn * Math.PI) / 2;
  k.origin(p.x, 0, p.z, turn);
  glow.origin(p.x, 0, p.z, turn);
  switch (p.type) {
    case 'fountain':
      k.cyl(2.5, 2.5, 0.16, 16, C.stoneDark);
      k.cyl(2.4, 2.3, 0.62, 16, C.stoneLight);
      k.cyl(2.5, 2.5, 0.14, 16, C.cream, 0, 0.6, 0);
      k.disc(2.12, 16, C.stoneDark, 0, 0.745, 0);
      k.cyl(0.42, 0.3, 1.5, 8, C.stoneLight, 0, 0.3, 0);
      k.cyl(0.3, 1.15, 0.36, 12, C.cream, 0, 1.7, 0);
      k.cyl(0.18, 0.13, 0.7, 8, C.stoneLight, 0, 2.0, 0);
      k.ball(0.24, C.marigold, 0, 2.82, 0);
      break;
    case 'bench':
      for (const x of [-0.85, 0.85]) {
        k.box(0.1, 0.46, 0.55, C.iron, x, 0, 0);
        k.box(0.1, 0.62, 0.08, C.iron, x, 0.42, -0.28);
      }
      for (let q = 0; q < 3; q++) k.box(2.1, 0.07, 0.17, C.wood, 0, 0.44, -0.19 + q * 0.2);
      for (let q = 0; q < 2; q++) k.box(2.1, 0.16, 0.06, C.woodLight, 0, 0.64 + q * 0.21, -0.31);
      break;
    case 'cafeTable':
    case 'chessTable': {
      const chess = p.type === 'chessTable';
      k.cyl(0.26, 0.2, 0.05, 8, C.iron);
      k.cyl(0.06, 0.06, 0.7, 6, C.iron);
      k.cyl(0.52, 0.52, 0.07, chess ? 4 : 12, chess ? C.woodDark : C.cream, 0, 0.7, 0, [0, chess ? Math.PI / 4 : 0, 0]);
      if (chess) {
        for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) k.box(0.1, 0.02, 0.1, (a + b) % 2 ? C.cream : '#3d2b22', (a - 2.5) * 0.1, 0.77, (b - 2.5) * 0.1);
        for (let q = 0; q < 7; q++) k.cyl(0.035, 0.02, 0.14, 5, q % 2 ? '#fff6df' : '#2b1d18', ((q * 5) % 6 - 2.5) * 0.1, 0.79, ((q * 3) % 6 - 2.5) * 0.1);
      } else {
        k.cyl(0.07, 0.05, 0.12, 6, C.tomato, 0.14, 0.77, 0.1);
        k.ball(0.09, C.pink, 0, 0.86, -0.05, 1, 0);
      }
      for (const s of [-1, 1]) {
        k.box(0.46, 0.07, 0.46, chess ? C.wood : C.teal, s * 0.95, 0.44, 0);
        k.box(0.07, 0.55, 0.46, chess ? C.wood : C.teal, s * 1.17, 0.48, 0);
        for (const a of [-0.17, 0.17]) for (const b of [-0.17, 0.17]) k.box(0.05, 0.44, 0.05, C.iron, s * 0.95 + a, 0, b);
      }
      break;
    }
    case 'notice':
      for (const x of [-1.1, 1.1]) k.box(0.14, 2, 0.14, C.woodDark, x, 0, 0);
      k.box(2.4, 1.15, 0.12, C.wood, 0, 0.75, 0);
      k.box(2.7, 0.12, 0.5, C.tomato, 0, 2.02, 0.05, [0.2, 0, 0]);
      [[-0.8, 1.15, C.cream], [-0.25, 1.3, '#ffe08a'], [0.3, 1.1, '#bfe3df'], [0.82, 1.28, C.cream], [-0.5, 0.88, '#f6c1b4'], [0.62, 0.86, '#ffe08a']].forEach(([x, y, c], q) =>
        k.box(0.42, 0.34, 0.03, c as string, x as number, y as number, 0.075, [0, 0, (q % 3 - 1) * 0.09]));
      break;
    case 'gramophone':
      k.cyl(0.9, 0.9, 0.2, 10, C.woodDark);
      k.cyl(0.8, 0.8, 0.1, 10, C.woodLight, 0, 0.2, 0);
      k.box(0.8, 0.55, 0.8, C.wood, 0, 0.3, 0);
      k.box(0.9, 0.08, 0.9, C.marigold, 0, 0.85, 0);
      k.cyl(0.32, 0.32, 0.05, 14, '#2b2233', 0, 0.94, 0.02);
      k.cyl(0.1, 0.1, 0.06, 8, C.tomato, 0, 0.95, 0.02);
      k.cyl(0.05, 0.05, 0.9, 6, C.marigold, -0.28, 0.9, -0.28);
      k.add(new THREE.CylinderGeometry(0.72, 0.09, 1.05, 10, 1, true), C.marigold, { at: [0.02, 2.05, 0.02], rot: [0.75, Math.PI / 4, 0] });
      k.add(new THREE.CylinderGeometry(0.6, 0.05, 0.9, 10), '#c97f16', { at: [0.02, 2.05, 0.02], rot: [0.75, Math.PI / 4, 0] });
      break;
    case 'telescope':
      k.cyl(0.36, 0.3, 0.14, 8, C.stoneDark);
      k.cyl(0.09, 0.07, 1.1, 6, C.iron, 0, 0.1, 0);
      k.cyl(0.13, 0.2, 0.95, 8, C.teal, 0.12, 0.85, 0, [0, 0, -1.25]);
      k.cyl(0.08, 0.1, 0.25, 8, C.marigold, -0.42, 1.03, 0, [0, 0, -1.25]);
      break;
    case 'pond':
      k.cyl(3.5, 3.4, 0.16, 20, C.stoneDark);
      k.disc(3.1, 20, C.earth, 0, 0.165, 0);
      for (let q = 0; q < 20; q++) {
        const a = (q / 20) * Math.PI * 2;
        k.ball(0.3 + (q % 3) * 0.05, q % 2 ? '#b9ad9a' : '#a1957f', Math.cos(a) * 3.25, 0.16, Math.sin(a) * 3.25, [1, 0.7, 1], 0);
      }
      for (const [x, z, s] of [[-1.6, 1.4, 1], [-2, 0.5, 0.7], [1.5, -1.8, 0.9]]) {
        k.cyl(0.4 * s, 0.4 * s, 0.04, 7, C.leaf, x, 0.27, z);
        k.ball(0.12 * s, C.pink, x, 0.36, z, 1, 0);
      }
      for (let q = 0; q < 5; q++) {
        k.cyl(0.03, 0.02, 0.9 + q * 0.08, 4, C.leafDark, 2.3 + (q % 2) * 0.2, 0.15, -1.3 + q * 0.16);
        k.cyl(0.06, 0.06, 0.24, 5, C.woodDark, 2.3 + (q % 2) * 0.2, 0.95 + q * 0.08, -1.3 + q * 0.16);
      }
      break;
    case 'tree':
      tree(k, p.x, p.z, i);
      break;
    case 'tulips':
      k.box(p.w, 0.34, p.d, C.woodDark);
      k.box(p.w - 0.2, 0.36, p.d - 0.2, C.earthDark);
      for (let a = 0; a < 11; a++) {
        for (let b = 0; b < 3; b++) {
          const x = -p.w / 2 + 0.35 + a * 0.37;
          const z = -0.42 + b * 0.42;
          k.cyl(0.025, 0.025, 0.3, 4, C.leafDark, x, 0.34, z);
          k.cyl(0.05, 0.1, 0.17, 5, [C.tomato, C.marigold, C.pink][(b + (p.z > 15 ? 1 : 0)) % 3], x, 0.62, z);
        }
      }
      break;
    case 'tap':
      k.cyl(0.36, 0.3, 0.12, 8, C.stoneDark);
      k.cyl(0.22, 0.18, 0.75, 8, C.teal, 0, 0.1, 0);
      k.cyl(0.2, 0.38, 0.16, 10, C.cream, 0, 0.82, 0);
      k.disc(0.3, 10, C.waterLight, 0, 0.99, 0);
      k.box(0.06, 0.24, 0.06, C.marigold, 0, 0.98, -0.2);
      break;
    case 'icecream':
      k.box(1.9, 0.75, 0.95, C.cream, 0, 0.3, 0);
      k.box(1.94, 0.18, 0.99, C.pink, 0, 0.62, 0);
      k.box(2, 0.08, 1.05, C.woodLight, 0, 1.05, 0);
      for (const x of [-0.7, 0.7]) k.cyl(0.3, 0.3, 0.1, 10, C.iron, x, 0.25, 0.48, [Math.PI / 2, 0, 0]);
      ['#f6c1b4', '#fff6df', '#9fd4b5', '#a8683f'].forEach((c, q) => k.ball(0.15, c, -0.55 + q * 0.36, 1.17, 0.12));
      for (const x of [-0.85, 0.85]) k.cyl(0.035, 0.035, 1.2, 5, C.iron, x, 1.1, -0.35);
      for (let q = 0; q < 6; q++) k.box(0.36, 0.07, 1.1, q % 2 ? C.cream : C.pink, -0.9 + q * 0.36, 2.28, -0.1, [0.14, 0, 0]);
      k.add(new THREE.ConeGeometry(0.17, 0.5, 7), C.woodLight, { at: [0, 2.65, -0.1], rot: [Math.PI, 0, 0] });
      k.ball(0.22, C.pink, 0, 3, -0.1);
      break;
    case 'postbox':
      k.cyl(0.36, 0.36, 0.16, 10, '#3b2420');
      k.cyl(0.31, 0.31, 1.15, 10, '#d2402c', 0, 0.14, 0);
      k.cyl(0.38, 0.38, 0.1, 10, '#a92f1f', 0, 1.27, 0);
      k.ball(0.33, '#d2402c', 0, 1.35, 0, [1, 0.5, 1]);
      k.box(0.06, 0.06, 0.34, '#2b1512', 0.3, 1.02, 0);
      k.box(0.03, 0.24, 0.24, C.cream, 0.31, 0.66, 0);
      break;
    case 'fruit': {
      k.box(4.2, 0.7, 0.9, C.wood);
      const fruit = [C.tomato, '#ff9b38', '#c9d64f', '#8c5a94', C.marigold];
      fruit.forEach((c, q) => {
        k.box(0.76, 0.26, 1, C.woodLight, -1.64 + q * 0.82, 0.66, 0.1, [0.22, 0, 0]);
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) k.ball(0.115, c, -1.87 + q * 0.82 + a * 0.23, 1.0 - b * 0.06, -0.18 + b * 0.25, 1, 0);
      });
      break;
    }
    case 'flowers':
      k.box(2.6, 0.5, 0.9, C.woodLight, 0, 0.4, 0);
      for (const x of [-0.95, 0.95]) k.cyl(0.38, 0.38, 0.1, 10, C.woodDark, x, 0.33, 0.45, [Math.PI / 2, 0, 0]);
      for (let a = 0; a < 7; a++) {
        for (let b = 0; b < 3; b++) {
          k.ball(0.19, [C.leaf, C.leafLight][(a + b) % 2], -1.1 + a * 0.36, 0.96 + (2 - b) * 0.08, -0.3 + b * 0.28, 1, 0);
          k.ball(0.13, [C.pink, C.cream, C.marigold, C.tomato, '#b48ad0'][(a * 2 + b) % 5], -1.1 + a * 0.36, 1.13 + (2 - b) * 0.08, -0.27 + b * 0.28, 1, 0);
        }
      }
      break;
    case 'lamp':
      k.cyl(0.2, 0.14, 0.3, 8, C.iron);
      k.cyl(0.07, 0.05, 3, 6, C.iron, 0, 0.2, 0);
      k.box(0.7, 0.06, 0.06, C.iron, 0, 3.05, 0);
      glow.ball(0.22, '#ffe2a0', 0, 3.38, 0);
      k.cyl(0.26, 0.06, 0.18, 8, C.iron, 0, 3.54, 0);
      break;
    case 'bars':
      bars(k, p.w, p.d, { base: C.cream, trim: C.marigold, metal: C.teal });
      if (p.turn === 2) cellDoor(k, glow, { frame: C.cream, leaf: C.tomato, metal: C.iron, knob: C.marigold });
      break;
    case 'bandstand':
      bandstand(k, p.w / 2);
      break;
    case 'planter':
      k.box(1.1, 0.5, 1.1, C.brick);
      k.box(1.2, 0.12, 1.2, C.cream, 0, 0.46, 0);
      k.ball(0.55, C.leafDark, 0, 0.95, 0);
      k.ball(0.36, C.leafLight, 0.1, 1.42, 0.05);
      break;
    case 'hedge':
      k.box(p.w, 0.62, p.d, C.leafDark);
      k.box(p.w - 0.16, 0.12, p.d - 0.16, C.leaf, 0, 0.6, 0);
      break;
    case 'tower': {
      k.box(4.6, 9, 4.6, '#dcb887');
      k.box(5, 0.8, 5, C.stoneDark);
      for (const y of [3.4, 6.4, 8.8]) k.box(4.9, 0.24, 4.9, C.cream, 0, y, 0);
      for (const [x, z, r] of [[0, 2.32, 0], [2.32, 0, Math.PI / 2]] as const) {
        k.box(1.3, 2.3, 0.1, C.woodDark, x, 0, z, [0, r, 0]);
        glow.box(0.7, 1.2, 0.12, '#ffd98a', x, 4.4, z, [0, r, 0]);
      }
      k.cyl(3.5, 0.1, 3, 4, '#3f7a78', 0, 9.1, 0, [0, Math.PI / 4, 0]);
      k.ball(0.22, C.marigold, 0, 12.2, 0);
      break;
    }
  }
}

export class SquareScenery extends Scenery {
  private readonly hands: THREE.Object3D[] = [];
  private readonly drops: THREE.InstancedMesh;
  private readonly ducks: THREE.Object3D[] = [];
  private readonly notes: THREE.Object3D[] = [];
  private readonly o = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    super(scene, WORLDS.square, [[-7.5, -5], [7.5, -5.5], [-7.5, 10.5], [11, 9]], OUTDOORS);
    const k = new Kit();
    const glow = new Kit();
    const signs = new THREE.Group();
    ground(k);
    surroundings(k, glow, signs);
    this.world.props.forEach((p, i) => {
      const look = BUILDINGS[p.type];
      if (look) building(k, glow, signs, p, look);
      else prop(k, glow, p, i);
    });
    this.bunting(k);
    this.build(k, glow);
    const { x, z, w } = this.world.props.find((p) => p.type === 'bandstand')!;
    const band = board(lettering('NO ENCORES', '#1a5f57', '#fff3d9', 768, 128, 82), 3, 0.5);
    band.position.set(x, 2.62, z + w / 2 + 0.18);
    this.group.add(signs, band);
    this.group.add(this.clouds());

    // Water
    const water = new THREE.MeshLambertMaterial({ color: C.water, flatShading: true, emissive: '#1d5560', emissiveIntensity: 0.35 });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3.05, 24).rotateX(-Math.PI / 2), water);
    pool.position.set(13.5, 0.24, 14);
    const basin = new THREE.Mesh(new THREE.CircleGeometry(2.14, 16).rotateX(-Math.PI / 2), water);
    basin.position.y = 0.77;
    const bowl = new THREE.Mesh(new THREE.CircleGeometry(1.04, 12).rotateX(-Math.PI / 2), water);
    bowl.position.y = 2.08;
    this.group.add(pool, basin, bowl);
    this.drops = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 0), new THREE.MeshLambertMaterial({ color: '#dff7f5', emissive: '#5fb7bf', emissiveIntensity: 0.4 }), 84);
    this.drops.frustumCulled = false;
    this.group.add(this.drops);

    // Ducks
    const duck = new Kit()
      .ball(0.24, '#fff6df', 0, 0.12, 0, [0.8, 0.7, 1.15]).ball(0.14, '#fff6df', 0, 0.36, 0.2)
      .box(0.1, 0.05, 0.14, '#ff9b38', 0, 0.32, 0.36).ball(0.12, '#fff6df', 0, 0.2, -0.28, [0.7, 0.7, 1]).build();
    for (let i = 0; i < 5; i++) {
      const d = new THREE.Mesh(duck, this.plain);
      d.scale.setScalar(i ? (i > 2 ? 0.7 : 1) : 1.15);
      d.castShadow = true;
      this.ducks.push(d);
      this.group.add(d);
    }

    // Notes floating out of the gramophone
    const note = new Kit().ball(0.09, '#3b2b4d', 0, 0, 0, [1.2, 0.9, 0.8]).box(0.03, 0.34, 0.03, '#3b2b4d', 0.09, 0, 0).box(0.13, 0.05, 0.03, '#3b2b4d', 0.15, 0.3, 0).build();
    for (let i = 0; i < 4; i++) {
      const n = new THREE.Mesh(note, this.plain);
      n.rotation.y = Math.PI / 4;
      this.notes.push(n);
      this.group.add(n);
    }

    // The tower clock shows how much of the round is left.
    const face = new Kit().cyl(1.25, 1.25, 0.08, 20, C.woodDark).cyl(1.1, 1.1, 0.12, 20, '#fff6df');
    for (let i = 0; i < 12; i++) face.box(0.08, 0.14, i % 3 ? 0.14 : 0.26, '#3b2b4d', Math.sin((i * Math.PI) / 6) * 0.92, 0, Math.cos((i * Math.PI) / 6) * 0.92, [0, (i * Math.PI) / 6, 0]);
    const faceGeo = face.build().rotateX(Math.PI / 2);
    const hand = new THREE.BoxGeometry(0.1, 0.85, 0.05).translate(0, 0.36, 0);
    for (const [x, z, r] of [[0, 2.34, 0], [2.34, 0, Math.PI / 2]]) {
      const g = new THREE.Group();
      g.position.set(-19.5 + x, 7.6, -19.5 + z);
      g.rotation.y = r;
      const h = new THREE.Mesh(hand, new THREE.MeshBasicMaterial({ color: '#c33d25' }));
      h.position.z = 0.16;
      g.add(new THREE.Mesh(faceGeo, this.plain), h);
      this.hands.push(h);
      this.group.add(g);
    }
  }

  private clouds() {
    const k = new Kit();
    for (let i = 0; i < 11; i++) {
      const a = i * 2.1;
      const r = 90 + ((i * 53) % 70);
      k.origin(Math.cos(a) * r, 46 + ((i * 17) % 24), Math.sin(a) * r, -a);
      for (let q = 0; q < 4; q++) k.ball(7 + ((q * 5 + i) % 4) * 1.6, '#ffffff', 0, (q % 2) * 2, (q - 1.5) * 9, [0.9, 0.5, 1.25], 1);
    }
    this.sky = new THREE.Mesh(k.build(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false, emissive: '#ffffff', emissiveIntensity: 0.25 }));
    return this.sky;
  }
  private sky!: THREE.Mesh;

  private bunting(k: Kit) {
    k.origin();
    const colors = [C.tomato, C.marigold, C.teal, C.cream, C.pink];
    const flag = new THREE.BufferGeometry();
    flag.setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.4, 0], 3));
    const string = (x0: number, z0: number, x1: number, z1: number, y0 = 3.1, y1 = 3.1) => {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.62);
      const turn = -Math.atan2(z1 - z0, x1 - x0);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const y = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 0.7;
        const at: [number, number, number] = [x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t];
        k.add(flag, colors[i % 5], { at, rot: [0, turn, 0] });
        k.box(0.64, 0.02, 0.02, C.cream, at[0], at[1], at[2], [0, turn, 0]);
      }
    };
    string(-7.5, -5, 7.5, -5.5);
    string(-7.5, -5, -7.5, -17, 3.1, 4.2);
    string(7.5, -5.5, 11, -13);
    string(-13.2, -4.4, -7.5, -5);
  }

  /** `left` is the fraction of the round remaining. */
  animate(t: number, left: number) {
    for (const h of this.hands) h.rotation.z = left * Math.PI * 2;
    this.sky.rotation.y = t * 0.004;
    const { o } = this;
    for (let i = 0; i < this.drops.count; i++) {
      const top = i % 3 === 0;
      // Scattered phases: evenly spaced ones line up into spirals.
      const p = (t * (top ? 0.9 : 0.75) + ((Math.sin(i * 127.1) * 43758.5) % 1) + 1) % 1;
      const a = i * 2.4;
      if (top) {
        const r = p * 0.75;
        o.position.set(Math.cos(a) * r, 2.85 + p * 1.5 - p * p * 2.3, Math.sin(a) * r);
      } else {
        const r = 1.1 + p * 0.55;
        o.position.set(Math.cos(a) * r, 2.05 + p * 0.3 - p * p * 1.6, Math.sin(a) * r);
      }
      o.scale.setScalar(1.1 - p * 0.4);
      o.updateMatrix();
      this.drops.setMatrixAt(i, o.matrix);
    }
    this.drops.instanceMatrix.needsUpdate = true;
    this.ducks.forEach((d, i) => {
      const s = (i % 2 ? -1 : 1) * (0.16 + i * 0.02);
      const a = t * s + i * 1.7;
      const r = 1 + ((i * 0.37) % 1) * 1.1 + Math.sin(t * 0.3 + i) * 0.25;
      d.position.set(13.5 + Math.cos(a) * r, 0.24 + Math.sin(t * 2 + i) * 0.02, 14 + Math.sin(a) * r);
      d.rotation.y = -a + (s < 0 ? Math.PI : 0);
    });
    this.notes.forEach((n, i) => {
      const p = (t * 0.28 + i / 4) % 1;
      n.position.set(14.4 + Math.sin(t * 1.6 + i * 2) * 0.35 + p * 0.5, 2.3 + p * 2, -7.6 + p * 0.5);
      n.scale.setScalar(Math.sin(p * Math.PI) * 1.2 + 0.001);
    });
  }
}
