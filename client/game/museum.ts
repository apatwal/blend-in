import * as THREE from 'three';
import type { Prop } from '../../shared/map';
import { WORLDS } from '../../shared/maps';
import { ARCH_SPRING } from '../../shared/maps/plan';
import { collection, mural } from './art';
import { Kit } from './kit';
import { board, INDOORS, lettering, Scenery } from './scenery';

const HALF = WORLDS.museum.half;
const TOP = WORLDS.museum.ceiling;
/** Where the walls between the rooms run. */
const MID = 8;
const C = {
  white: '#fbf7ee', bone: '#efe6d2', boneDark: '#cdbf9f', stone: '#dcd6ca', stoneDark: '#b3aa9b', black: '#2a2733', steel: '#9aa6a8', steelDark: '#5e6a6e',
  wood: '#b67b46', woodDark: '#7d5130', woodLight: '#d9a468', gold: '#e3b23c', goldLight: '#f4cf6b', pink: '#f07fae', pinkLight: '#f8a9c8',
  red: '#d9503a', blue: '#3f7cac', teal: '#2f9088', purple: '#7a55a8', leaf: '#5e9a4a', leafLight: '#7db554', velvet: '#8c3fae', cream: '#fff3d9', brown: '#7a4a30',
};
const TREATS = [C.pink, C.goldLight, '#8a5a3c', C.leafLight, C.red, C.cream];
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];

interface Room { name: string; wall: string; trim: string; floor: [string, string]; tile: number; sign: string; ceiling: string }
/** By row and column, from the north-west corner. */
const ROOMS: Room[][] = [
  [
    { name: 'PORTRAITS', wall: '#f0b429', trim: '#3fb2c4', floor: ['#c8a8e0', '#bd9ad8'], tile: 2, sign: '#7a4a12', ceiling: '#fbe3a4' },
    { name: 'THE BIG ONE', wall: '#7f4fbd', trim: '#f0b429', floor: ['#b9d97a', '#add06a'], tile: 2, sign: '#3d2263', ceiling: '#d9c4f0' },
    { name: 'SCULPTURE', wall: '#f3efe6', trim: '#2f9088', floor: ['#4fa58c', '#3f7cac'], tile: 0.9, sign: '#1f5f57', ceiling: '#ffffff' },
  ],
  [
    { name: 'ABSTRACT ART', wall: '#df4a40', trim: '#3fb2c4', floor: ['#f3cf52', '#eec542'], tile: 2, sign: '#7a1f22', ceiling: '#f7c3b4' },
    { name: 'ATRIUM', wall: '#f7ead0', trim: '#df4a40', floor: ['#f4f0e8', '#e2dacb'], tile: 1.6, sign: '#8a4a2c', ceiling: '#fffaf0' },
    { name: 'LIGHT ROOM', wall: '#2b3a66', trim: '#f07fae', floor: ['#39436e', '#333c64'], tile: 2, sign: '#141c38', ceiling: '#3a4a7c' },
  ],
  [
    { name: 'CAFÉ', wall: '#f28c3a', trim: '#fff3d9', floor: ['#fbf0da', '#8fcabd'], tile: 1, sign: '#7a3a12', ceiling: '#ffe0bd' },
    { name: 'ENTRANCE', wall: '#f2a3b5', trim: '#7f4fbd', floor: ['#fbeee8', '#efd3d1'], tile: 1.6, sign: '#7a2f4a', ceiling: '#fde3e6' },
    { name: 'OLD BONES', wall: '#46a878', trim: '#f0b429', floor: ['#ecc993', '#e2b980'], tile: 2, sign: '#1c5238', ceiling: '#c9ecd6' },
  ],
];
const EDGES = [-HALF, -MID, MID, HALF];
const band = (v: number) => (v < -MID ? 0 : v < MID ? 1 : 2);
const roomAt = (x: number, z: number) => ROOMS[band(z)][band(x)];
const jitter = (color: string, amount: number) => new THREE.Color(color).offsetHSL(0, 0, (Math.random() - 0.5) * amount);

/** Bare plaster in the colour of the room it faces, with a skirting board and a cornice. `x` runs along the wall. */
function face(k: Kit, room: Room, x: number, w: number, z: number, d: number) {
  k.box(w, TOP, d, room.wall, x, 0, z);
  const out = Math.sign(z) * 0.03;
  // The coping sticks out a little on top as well, for those who look from above.
  k.box(w, 0.26, d + 0.02, C.white, x, 0, z + out).box(w, 0.18, d + 0.05, C.white, x, TOP - 0.16, z + out);
}

/** Splits a stretch of wall where one room ends and the next begins. */
function stretches(from: number, to: number): [number, number][] {
  const cuts = [from, ...[-MID, MID].filter((e) => e > from + 0.01 && e < to - 0.01), to];
  return cuts.slice(1).map((b, i) => [cuts[i], b]);
}

function shell(k: Kit, glow: Kit, roof: Kit, lights: Kit) {
  k.origin();
  k.box(HALF * 2 + 1.8, 0.5, HALF * 2 + 1.8, C.stone, 0, -0.52, 0).box(HALF * 2 + 1.4, 1.6, HALF * 2 + 1.4, C.stoneDark, 0, -2.1, 0).box(HALF * 2 + 0.6, 1.1, HALF * 2 + 0.6, '#8d8475', 0, -3.2, 0);
  roof.origin();
  lights.origin();
  ROOMS.forEach((row, j) => row.forEach((room, i) => {
    const [x0, x1, z0, z1] = [EDGES[i], EDGES[i + 1], EDGES[j], EDGES[j + 1]];
    const [w, d, cx, cz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
    k.add(new THREE.PlaneGeometry(w, d), room.floor[1], { at: [cx, 0, cz], rot: FLAT });
    const nx = Math.round(w / room.tile);
    const nz = Math.round(d / room.tile);
    // The sculpture court has a mosaic; everybody else has tiles.
    const mosaic = room.tile < 1;
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const color = mosaic ? ['#4fa58c', '#3f7cac', '#8fcabd', '#f3efe6', '#2f9088'][(a * 3 + b * 5 + ((a * b) % 3)) % 5] : room.floor[(a + b) % 2];
      k.add(new THREE.PlaneGeometry(w / nx - 0.05, d / nz - 0.05), jitter(color, 0.02), { at: [x0 + ((a + 0.5) * w) / nx, 0.012, z0 + ((b + 0.5) * d) / nz], rot: mosaic ? [-Math.PI / 2, 0, ((a + b) % 2) * 0.16] : FLAT });
    }
    // Ceiling, with a skylight in the middle.
    roof.add(new THREE.PlaneGeometry(w, d), room.ceiling, { at: [cx, TOP, cz], rot: [Math.PI / 2, 0, 0] });
    const s = i === 1 && j === 1 ? 5 : 3.2;
    const dark = room.name === 'LIGHT ROOM';
    roof.box(s * 2 + 0.4, 0.12, s * 2 + 0.4, dark ? '#1c2442' : C.white, cx, TOP - 0.12, cz);
    lights.box(s * 2, 0.04, s * 2, dark ? '#7f6fe0' : '#eaf8fb', cx, TOP - 0.15, cz);
    for (let q = -1; q <= 1; q++) roof.box(0.14, 0.12, s * 2, dark ? '#1c2442' : C.white, cx + (q * s) / 1.5, TOP - 0.22, cz).box(s * 2, 0.12, 0.14, dark ? '#1c2442' : C.white, cx, TOP - 0.22, cz + (q * s) / 1.5);
    // Spotlights for the pictures.
    for (const o of [-w / 2 + 2, w / 2 - 2]) {
      roof.box(0.07, 0.07, d - 3, C.black, cx + o, TOP - 0.3, cz);
      for (let q = -2; q <= 2; q++) roof.cyl(0.09, 0.13, 0.26, 7, C.black, cx + o, TOP - 0.55, cz + q * 2.4, [0, 0, Math.sign(o) * -0.7]);
    }
  }));
  // Outside walls, each built as the north one and turned into place.
  for (let side = 0; side < 4; side++) {
    k.origin(0, 0, 0, (side * Math.PI) / 2);
    for (const [a, b] of stretches(-HALF, HALF)) {
      const c = (a + b) / 2;
      const [x, z] = [[c, -HALF + 1], [-HALF + 1, -c], [-c, HALF - 1], [HALF - 1, c]][side];
      const room = roomAt(x, z);
      k.box(b - a + 0.02, TOP, 0.5, room.wall, c, 0, -HALF - 0.25).box(b - a, 0.26, 0.06, C.white, c, 0, -HALF + 0.02).box(b - a, 0.18, 0.1, C.white, c, TOP - 0.16, -HALF + 0.03);
    }
    k.box(HALF * 2 + 1.4, 0.4, 0.8, C.stone, 0, TOP, -HALF - 0.35);
  }
  // The front doors.
  k.origin();
  glow.origin();
  k.box(4.8, 3, 0.16, C.purple, 0, 0, HALF - 0.02);
  for (const x of [-1.1, 1.1]) {
    k.box(2, 2.75, 0.22, C.gold, x, 0.05, HALF - 0.02).box(0.08, 0.6, 0.34, C.white, x * 0.22, 1, HALF - 0.04);
    glow.box(1.66, 2.1, 0.26, '#cdeaf0', x, 0.42, HALF - 0.02);
  }
  k.box(4.2, 0.03, 2.4, '#8c3f5e', 0, 0.01, HALF - 1.5);
}

/** The wall above a round doorway, half of it in the colour of each room, and the frame around the opening. */
function arch(k: Kit, p: Prop) {
  const alongX = p.turn % 2 === 0;
  const w = Math.max(p.w, p.d);
  const d = Math.min(p.w, p.d);
  const r = w / 2;
  k.origin(p.x, 0, p.z, alongX ? 0 : Math.PI / 2);
  const s = new THREE.Shape();
  s.moveTo(-r, ARCH_SPRING);
  for (let i = 1; i <= 20; i++) s.lineTo(-Math.cos((i / 20) * Math.PI) * r, ARCH_SPRING + Math.sin((i / 20) * Math.PI) * r);
  s.lineTo(r, TOP).lineTo(-r, TOP);
  const geo = new THREE.ExtrudeGeometry(s, { depth: d / 2, bevelEnabled: false });
  // Local +z is south for a wall running east, and east for one running north.
  const front = alongX ? roomAt(p.x, p.z + 1) : roomAt(p.x + 1, p.z);
  const back = alongX ? roomAt(p.x, p.z - 1) : roomAt(p.x - 1, p.z);
  k.add(geo, front.wall).add(geo, back.wall, { at: [0, 0, -d / 2] });
  const around = (radius: number) => Array.from({ length: 21 }, (_, i) => new THREE.Vector2(-Math.cos((i / 20) * Math.PI) * radius, ARCH_SPRING + Math.sin((i / 20) * Math.PI) * radius));
  const ring = new THREE.Shape([...around(r + 0.1), ...around(r - 0.13).reverse()]);
  k.add(new THREE.ExtrudeGeometry(ring, { depth: d + 0.16, bevelEnabled: false }), front.trim, { at: [0, 0, -d / 2 - 0.08] });
  for (const x of [-r, r]) k.box(0.23, ARCH_SPRING, d + 0.16, front.trim, x, 0, 0);
}

function wall(k: Kit, p: Prop) {
  const alongX = p.w > p.d;
  const [at, length] = alongX ? [p.x, p.w] : [p.z, p.d];
  const t = Math.min(p.w, p.d) / 2;
  for (const [a, b] of stretches(at - length / 2, at + length / 2)) {
    const c = (a + b) / 2;
    if (alongX) {
      k.origin(c, 0, p.z);
      face(k, roomAt(c, p.z + 1), 0, b - a, t / 2, t);
      face(k, roomAt(c, p.z - 1), 0, b - a, -t / 2, t);
    } else {
      k.origin(p.x, 0, c, Math.PI / 2);
      face(k, roomAt(p.x + 1, c), 0, b - a, t / 2, t);
      face(k, roomAt(p.x - 1, c), 0, b - a, -t / 2, t);
    }
  }
}

function statue(k: Kit, p: Prop, i: number) {
  const big = p.w > 1.8;
  const r = p.w / 2;
  const h = big ? 0.8 : 0.95;
  k.cyl(r, r, 0.14, big ? 12 : 4, C.stoneDark, 0, 0, 0, [0, Math.PI / 4, 0]).cyl(r * 0.88, r * 0.84, h, big ? 12 : 4, C.white, 0, 0.14, 0, [0, Math.PI / 4, 0]).cyl(r * 0.96, r * 0.96, 0.1, big ? 12 : 4, C.stone, 0, h + 0.12, 0, [0, Math.PI / 4, 0]);
  const y = h + 0.22;
  const [m, s] = ['#f4f1ea', '#d8d2c6'];
  if (big) {
    // The Noble Duck, marble, about 1870.
    k.ball(0.72, m, 0, y + 0.55, 0, [0.95, 0.76, 1.15], 2).ball(0.4, m, 0, y + 0.62, -0.78, [0.6, 0.7, 0.9]).cyl(0.26, 0.2, 0.6, 9, m, 0, y + 0.8, 0.5, [0.25, 0, 0]);
    k.ball(0.36, m, 0, y + 1.62, 0.6, 1, 2).box(0.32, 0.1, 0.4, s, 0, y + 1.5, 0.92).box(0.26, 0.05, 0.34, m, 0, y + 1.44, 0.9);
    for (const q of [-1, 1]) k.ball(0.055, C.black, q * 0.2, y + 1.72, 0.86, 1, 0).ball(0.42, s, q * 0.58, y + 0.62, -0.1, [0.3, 0.6, 1.15]).box(0.2, 0.22, 0.06, s, q * 0.13, y + 1.12, 0.82, [0, 0, q * 0.5]);
    return;
  }
  switch (i % 3) {
    case 0:
      // A bust of somebody in a hat.
      k.cyl(0.2, 0.28, 0.16, 8, s, 0, y, 0).cyl(0.42, 0.24, 0.46, 9, m, 0, y + 0.14, 0, undefined).cyl(0.13, 0.12, 0.2, 8, m, 0, y + 0.56, 0);
      k.ball(0.28, m, 0, y + 0.94, 0, [0.92, 1.08, 0.98], 2).ball(0.06, s, 0, y + 0.92, 0.28, 1, 0).cyl(0.42, 0.4, 0.05, 12, s, 0, y + 1.1, 0).cyl(0.28, 0.24, 0.24, 12, m, 0, y + 1.14, 0);
      break;
    case 1:
      // Stones that have found their balance.
      [[0.42, 0.28, '#e8785a'], [0.32, 0.72, '#f4cf6b'], [0.24, 1.08, '#5fb0a6'], [0.16, 1.36, '#8f79c4'], [0.1, 1.55, '#f07fae']].forEach(([q, v, c], j) => k.ball(q as number, c as string, Math.sin(j * 2) * 0.06, y + (v as number) - 0.02, Math.cos(j * 3) * 0.05, [1.15, 0.72, 1.05], 1));
      break;
    default:
      // Ring, with nothing in it.
      k.add(new THREE.TorusGeometry(0.5, 0.17, 8, 20), C.blue, { at: [0, y + 0.66, 0], rot: [0, 0.5, 0] }).ball(0.16, C.goldLight, 0, y + 0.66, 0);
  }
}

function dinosaur(k: Kit, w: number, d: number) {
  k.box(w, 0.3, d, C.white).box(w - 0.2, 0.05, d - 0.2, '#d9b981', 0, 0.3, 0);
  // Down the back, from the tip of the tail to the neck.
  const spine = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    return [-3.1 + t * 5, 1.75 + Math.sin(t * Math.PI * 0.95) * 0.35 - Math.max(0, 0.35 - t) * 1.5 + Math.max(0, t - 0.8) * 2.6] as const;
  });
  spine.forEach(([x, y], i) => {
    const s = 0.07 + Math.sin((i / 24) * Math.PI) * 0.09;
    k.ball(s, C.bone, x, y, 0, [1.3, 1, 1], 0).box(0.05, s * 2, 0.05, C.boneDark, x, y + s * 0.5, 0);
  });
  for (let i = 0; i < 8; i++) {
    const x = -0.75 + i * 0.29;
    const r = 0.42 + Math.sin(((i + 1) / 9) * Math.PI) * 0.28;
    k.add(new THREE.TorusGeometry(r, 0.035, 5, 14, Math.PI * 1.5), C.bone, { at: [x, 2.04 - r, 0], rot: [0, Math.PI / 2, Math.PI * 1.75 - Math.PI] });
  }
  const bone = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number) => {
    const from = new THREE.Vector3(x0, y0, z0);
    const way = new THREE.Vector3(x1, y1, z1).sub(from);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()));
    const mid = from.clone().addScaledVector(way, 0.5);
    k.add(new THREE.CylinderGeometry(r, r, way.length(), 6), C.bone, { at: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] });
    k.ball(r * 1.7, C.bone, x0, y0, z0, 1, 0).ball(r * 1.7, C.bone, x1, y1, z1, 1, 0);
  };
  for (const s of [-1, 1]) {
    bone(-0.9, 1.8, s * 0.2, -0.55, 1.1, s * 0.42, 0.085);
    bone(-0.55, 1.1, s * 0.42, -0.95, 0.5, s * 0.44, 0.065);
    k.box(0.5, 0.08, 0.26, C.bone, -0.78, 0.36, s * 0.44);
    bone(1.4, 1.75, s * 0.24, 1.65, 1.3, s * 0.4, 0.05);
    bone(1.65, 1.3, s * 0.4, 1.95, 1.42, s * 0.36, 0.035);
  }
  // The head, which is mostly teeth.
  k.box(0.85, 0.32, 0.42, C.bone, 2.36, 2.62, 0, [0, 0, -0.1]).box(0.72, 0.12, 0.36, C.boneDark, 2.42, 2.36, 0, [0, 0, -0.24]).ball(0.27, C.bone, 2.02, 2.78, 0, [1, 0.9, 0.85]);
  for (const s of [-1, 1]) {
    k.ball(0.075, C.black, 2.2, 2.86, s * 0.2, 1, 0);
    for (let q = 0; q < 6; q++) k.add(new THREE.ConeGeometry(0.03, 0.11, 4), C.white, { at: [2.24 + q * 0.09, 2.55 - q * 0.012, s * 0.17], rot: [Math.PI, 0, 0] });
  }
  for (const x of [-0.6, 1.5]) k.cyl(0.025, 0.025, 1.5, 5, C.steelDark, x, 0.3, 0);
}

function vase(k: Kit, x: number, y: number, z: number, s: number, color: string, stripe: string) {
  k.cyl(0.08 * s, 0.17 * s, 0.2 * s, 9, color, x, y, z).cyl(0.17 * s, 0.09 * s, 0.17 * s, 9, color, x, y + 0.2 * s, z).cyl(0.06 * s, 0.11 * s, 0.09 * s, 9, color, x, y + 0.36 * s, z).cyl(0.175 * s, 0.175 * s, 0.035 * s, 9, stripe, x, y + 0.185 * s, z);
}

function draw(k: Kit, glow: Kit, p: Prop, i: number) {
  const turn = (p.turn * Math.PI) / 2;
  const [w, d] = p.turn % 2 ? [p.d, p.w] : [p.w, p.d];
  if (p.type === 'wall') return wall(k, p);
  if (p.type === 'arch') return arch(k, p);
  k.origin(p.x, 0, p.z, turn);
  glow.origin(p.x, 0, p.z, turn);
  switch (p.type) {
    case 'bench':
      k.box(2.15, 0.16, 0.72, C.velvet, 0, 0.32, 0).box(2.05, 0.05, 0.62, '#a45ac6', 0, 0.47, 0);
      for (const x of [-0.92, 0.92]) k.box(0.1, 0.32, 0.6, C.gold, x, 0, 0);
      break;
    case 'plant':
      k.cyl(0.3, 0.42, 0.6, 9, C.white).cyl(0.44, 0.44, 0.07, 9, C.gold, 0, 0.56, 0);
      for (let q = 0; q < 9; q++) k.add(new THREE.ConeGeometry(0.15, 1.35, 4), q % 2 ? C.leaf : C.leafLight, { at: [Math.cos(q * 0.7) * 0.26, 1.18, Math.sin(q * 0.7) * 0.26], rot: [Math.sin(q * 0.7) * 0.5, 0, -Math.cos(q * 0.7) * 0.5] });
      break;
    case 'tap':
      k.cyl(0.3, 0.2, 0.82, 9, C.steel).cyl(0.22, 0.35, 0.14, 12, '#cfd8d8', 0, 0.82, 0).disc(0.27, 12, '#a6e0df', 0, 0.965, 0).cyl(0.03, 0.03, 0.14, 6, C.gold, 0.14, 0.95, 0.14);
      break;
    case 'column':
      k.cyl(0.44, 0.44, 0.2, 14, C.stone).cyl(0.36, 0.33, TOP - 0.4, 14, C.white, 0, 0.2, 0).cyl(0.34, 0.46, 0.22, 14, C.gold, 0, TOP - 0.38, 0).box(0.94, 0.16, 0.94, C.white, 0, TOP - 0.16, 0);
      break;
    case 'knot':
      k.cyl(1.9, 1.9, 0.2, 28, C.stoneDark).cyl(1.72, 1.66, 0.42, 28, C.white, 0, 0.2, 0).cyl(1.7, 1.7, 0.08, 28, C.gold, 0, 0.62, 0).cyl(0.12, 0.09, 0.5, 8, C.steel, 0, 0.7, 0);
      break;
    case 'statue':
      statue(k, p, i);
      break;
    case 'glass':
      // The panes themselves are see-through, and added later.
      k.box(w, 0.42, d, C.white).box(w + 0.06, 0.07, d + 0.06, C.gold, 0, 0.42, 0).box(w + 0.06, 0.12, d + 0.06, C.gold, 0, 3.14, 0);
      for (const s of [-1, 1]) k.box(0.16, 3.2, 0.16, C.gold, w > d ? (s * w) / 2 : 0, 0, w > d ? 0 : (s * d) / 2);
      break;
    case 'displayCase': {
      k.add(new THREE.PlaneGeometry(w, d), '#8c2f3f', { at: [0, 0.03, 0], rot: FLAT }).add(new THREE.PlaneGeometry(w - 0.7, d - 0.7), '#a63d4e', { at: [0, 0.04, 0], rot: FLAT });
      // Rails along the two walls of the building, and the door in the front.
      k.box(w, 0.12, 0.12, C.gold, 0, 3.14, -d / 2 + 0.06).box(0.12, 0.12, d, C.gold, w / 2 - 0.06, 3.14, 0);
      const { door } = WORLDS.museum.jail;
      const [x, z] = [door.x - p.x, d / 2];
      for (const o of [-0.95, 0.95]) k.box(0.12, 2.4, 0.4, C.gold, x + o, 0, z);
      k.box(2.02, 0.14, 0.4, C.gold, x, 2.32, z).box(0.06, 2.32, 0.36, C.gold, x, 0, z);
      for (const o of [-0.16, 0.16]) k.cyl(0.035, 0.035, 0.7, 6, C.black, x + o, 0.95, z + 0.24);
      break;
    }
    case 'easel':
      // The picture side is where the stool is.
      for (const x of [-0.3, 0.3]) k.box(0.05, 1.7, 0.05, C.wood, x, 0, 0.05, [-0.1, 0, x * -0.3]);
      k.box(0.05, 1.6, 0.05, C.wood, 0, 0, -0.24, [0.2, 0, 0]).box(0.8, 0.05, 0.12, C.wood, 0, 0.72, 0.12).box(0.74, 0.86, 0.05, C.white, 0, 0.77, 0.08, [-0.1, 0, 0]);
      k.ball(0.13, C.blue, -0.05, 1.12, 0.1, [1.2, 0.8, 0.2]).ball(0.08, C.blue, 0.1, 1.28, 0.085, [1, 1, 0.2]).box(0.12, 0.04, 0.02, C.gold, 0.2, 1.24, 0.1);
      k.cyl(0.23, 0.23, 0.07, 10, C.red, 0, 0.42, 0.9);
      for (let q = 0; q < 3; q++) k.cyl(0.03, 0.02, 0.44, 5, C.woodDark, Math.cos(q * 2.1) * 0.15, 0, 0.9 + Math.sin(q * 2.1) * 0.15);
      break;
    case 'lightFloor':
      k.box(w + 0.3, 0.03, 0.15, C.pink, 0, 0, d / 2 + 0.07).box(w + 0.3, 0.03, 0.15, C.pink, 0, 0, -d / 2 - 0.07).box(0.15, 0.03, d, C.pink, w / 2 + 0.07, 0, 0).box(0.15, 0.03, d, C.pink, -w / 2 - 0.07, 0, 0);
      break;
    case 'speaker':
      k.origin(p.x, 0, p.z, Math.atan2(15.2 - p.x, -p.z));
      k.box(0.8, 1.95, 0.7, C.black);
      for (const [y, r] of [[0.5, 0.3], [1.15, 0.26], [1.62, 0.13]]) k.cyl(r, r, 0.06, 14, C.steelDark, 0, y - 0.03, 0.36, [Math.PI / 2, 0, 0]).cyl(r * 0.45, r * 0.45, 0.1, 10, C.pink, 0, y - 0.05, 0.37, [Math.PI / 2, 0, 0]);
      break;
    case 'dinosaur':
      dinosaur(k, w, d);
      break;
    case 'sarcophagus':
      // Along the wall, lid pushed aside. Local x runs along its length.
      k.box(w, 0.75, d, '#c9993a').box(w + 0.08, 0.14, d + 0.08, C.blue).box(w + 0.04, 0.08, d + 0.04, C.blue, 0, 0.5, 0).box(w - 0.24, 0.02, d - 0.24, '#3a2a30', 0, 0.755, 0);
      k.ball(0.24, C.bone, -0.75, 0.86, 0, [1, 0.6, 1]).box(1.5, 0.16, 0.5, C.bone, 0.15, 0.76, 0);
      for (let q = 0; q < 7; q++) k.box(0.06, 0.18, 0.53, C.boneDark, -0.45 + q * 0.22, 0.76, 0, [0, 0.2, 0]);
      for (const z of [-0.08, 0.08]) k.ball(0.035, '#ffe14d', -0.72, 1, z, 1, 0);
      k.box(w - 0.1, 0.16, d - 0.3, C.gold, 0.1, 0.86, -0.5, [0.95, 0, 0]);
      for (let q = 0; q < 6; q++) k.box(0.16, 0.03, 0.6, q % 2 ? C.blue : C.red, -0.9 + q * 0.38, 1.06, -0.4, [0.95, 0, 0]);
      break;
    case 'vases':
      k.box(w, 0.8, d, C.white).box(w + 0.05, 0.08, d + 0.05, C.gold, 0, 0.8, 0);
      vase(k, -0.65, 0.88, 0, 1.25, '#d9733a', C.black);
      vase(k, 0.02, 0.88, 0.02, 1.6, '#3f7cac', C.white);
      vase(k, 0.68, 0.88, -0.02, 1.1, '#e9d9b0', C.red);
      // A glass case, or at any rate its edges.
      for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) k.box(0.04, 0.95, 0.04, C.steel, x, 0.88, z);
      for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) k.box(w, 0.04, 0.04, C.steel, 0, 1.83, z);
      for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.box(0.04, 0.04, d, C.steel, x, 1.83, 0);
      break;
    case 'ticketDesk':
      k.box(w, 1, d, C.purple).box(w + 0.14, 0.09, d + 0.14, C.white, 0, 1, 0).box(w - 0.3, 0.6, 0.04, C.gold, 0, 0.2, d / 2);
      k.box(0.5, 0.36, 0.06, C.black, -0.9, 1.16, -0.1, [-0.15, 0, 0]).box(0.4, 0.05, 0.3, C.white, 0.2, 1.09, 0.1).cyl(0.14, 0.14, 0.12, 10, C.red, 0.95, 1.09, 0.1);
      for (let q = 0; q < 5; q++) k.box(0.18, 0.012, 0.1, q % 2 ? C.pinkLight : C.goldLight, 0.95 + Math.cos(q) * 0.2, 1.1, 0.24 + q * 0.03, [0, q, 0]);
      break;
    case 'giftShelf':
      k.box(w, 2.1, 0.08, C.woodDark, 0, 0, -d / 2 + 0.04);
      for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05]) k.box(0.1, 2.1, d, C.wood, x, 0, 0);
      for (let row = 0; row < 4; row++) {
        k.box(w, 0.07, d, C.woodLight, 0, 0.12 + row * 0.58, 0);
        for (let q = 0; q < 11; q++) {
          const x = -w / 2 + 0.35 + q * 0.39;
          const c = [C.pink, C.goldLight, C.teal, C.red, C.blue, C.purple][(q + row * 2) % 6];
          if (row === 0) k.box(0.28, 0.34, 0.3, c, x, 0.19, 0.1);
          else if (row === 1) k.cyl(0.1, 0.1, 0.2, 9, c, x, 0.77, 0.15).box(0.03, 0.1, 0.09, c, x + 0.12, 0.82, 0.15);
          else if (row === 2) k.ball(0.12, C.goldLight, x, 1.47, 0.12, [0.9, 0.8, 1.1], 0).ball(0.075, C.goldLight, x, 1.6, 0.2, 1, 0).box(0.05, 0.03, 0.07, '#ff9b38', x, 1.57, 0.28);
          else k.box(0.26, 0.2, 0.03, c, x, 1.93, 0.2, [-0.2, 0, 0]);
        }
      }
      break;
    case 'giftTable':
      k.cyl(0.8, 0.8, 0.08, 16, C.white, 0, 0.72, 0).cyl(0.12, 0.12, 0.72, 8, C.gold).cyl(0.45, 0.45, 0.06, 14, C.gold);
      // Rubber ducks, stacked by somebody with time on their hands.
      for (const [n, r, y] of [[8, 0.48, 0.9], [5, 0.27, 1.12], [1, 0, 1.34]]) for (let q = 0; q < n; q++) {
        const a = (q / n) * Math.PI * 2;
        const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
        k.ball(0.13, C.goldLight, x, y, z, [1, 0.8, 1], 0).ball(0.08, C.goldLight, x * 1.12, y + 0.14, z * 1.12, 1, 0).ball(0.035, '#ff8a2a', x * 1.3 + (n === 1 ? 0.08 : 0), y + 0.13, z * 1.3, 1, 0);
      }
      break;
    case 'guestbook':
      k.cyl(0.3, 0.26, 0.06, 10, C.gold).cyl(0.05, 0.05, 0.95, 7, C.gold, 0, 0.06, 0).box(0.66, 0.05, 0.5, C.woodDark, 0, 0.98, 0, [0.35, 0, 0]);
      for (const s of [-1, 1]) k.box(0.28, 0.05, 0.4, C.white, s * 0.145, 1.03, 0, [0.35, 0, s * -0.1]);
      k.cyl(0.012, 0.03, 0.34, 5, C.pink, 0.24, 1.1, -0.06, [0.4, 0, -0.5]);
      break;
    case 'donationBox':
      k.cyl(0.4, 0.36, 0.5, 4, C.white, 0, 0, 0, [0, Math.PI / 4, 0]).box(0.6, 0.06, 0.6, C.gold, 0, 1.2, 0).box(0.22, 0.02, 0.05, C.black, 0, 1.262, 0);
      for (const x of [-0.26, 0.26]) for (const z of [-0.26, 0.26]) k.box(0.04, 0.72, 0.04, C.steel, x, 0.5, z);
      for (let q = 0; q < 26; q++) k.cyl(0.07, 0.07, 0.02, 8, q % 4 ? C.gold : C.steel, Math.sin(q * 2.4) * 0.17, 0.51 + q * 0.011, Math.cos(q * 1.7) * 0.17, [Math.sin(q) * 0.4, 0, Math.cos(q) * 0.4]);
      break;
    case 'cakeCounter':
      k.box(w, 0.86, d, C.teal).box(w + 0.02, 0.18, d + 0.04, C.white, 0, 0.1, 0).box(w + 0.1, 0.07, d + 0.12, C.woodLight, 0, 0.86, 0);
      for (let q = 0; q < 9; q++) {
        const x = -w / 2 + 0.55 + q * 0.74;
        const c = TREATS[q % 6];
        k.cyl(0.24, 0.24, 0.03, 12, C.white, x, 0.97, 0.12).cyl(0.05, 0.03, 0.1, 6, C.white, x, 0.9, 0.12);
        if (q % 3 === 1) for (let b = 0; b < 4; b++) k.ball(0.1, TREATS[(q + b) % 6], x + Math.cos(b * 1.6) * 0.11, 1.07, 0.12 + Math.sin(b * 1.6) * 0.11, [1, 0.8, 1], 0);
        else k.cyl(0.2, 0.2, 0.2, 12, c, x, 1, 0.12).cyl(0.205, 0.205, 0.05, 12, C.white, x, 1.2, 0.12).ball(0.045, C.red, x, 1.28, 0.12, 1, 0);
      }
      glow.box(w - 0.3, 0.3, 0.04, '#ffe3b0', 0, 0.42, d / 2 + 0.01);
      break;
    case 'cafeTable':
      k.cyl(0.28, 0.24, 0.05, 10, C.black).cyl(0.05, 0.05, 0.68, 6, C.black).cyl(0.52, 0.52, 0.06, 16, C.white, 0, 0.7, 0).cyl(0.07, 0.05, 0.12, 7, C.red, 0.16, 0.76, 0.1).cyl(0.14, 0.14, 0.02, 10, C.goldLight, -0.15, 0.76, -0.08).ball(0.08, TREATS[i % 6], -0.15, 0.82, -0.08, 1, 0);
      for (const s of [-1, 1]) {
        k.cyl(0.24, 0.24, 0.07, 10, C.teal, s * 0.95, 0.44, 0).box(0.06, 0.5, 0.42, C.teal, s * 1.17, 0.5, 0);
        for (const a of [-0.15, 0.15]) for (const b of [-0.15, 0.15]) k.box(0.04, 0.44, 0.04, C.black, s * 0.95 + a, 0, b);
      }
      break;
  }
}

/** How tall a picture of a given width hangs. */
const heightOf = (kind: 'portrait' | 'abstract', w: number) => (kind === 'portrait' ? w * 1.24 : w > 2.6 ? w * 0.68 : w * 0.95);

export class MuseumScenery extends Scenery {
  private readonly knot: THREE.Mesh;
  private readonly mirrorBall: THREE.Mesh;
  private readonly tiles: THREE.InstancedMesh;
  private readonly hands: THREE.Mesh[] = [];
  private readonly tint = new THREE.Color();
  private beat = -1;

  constructor(scene: THREE.Scene) {
    super(scene, WORLDS.museum, [[-15, -15], [0, -14], [0, 14], [15, 15]], INDOORS);
    const [k, glow, roof, lights] = [new Kit(), new Kit(), new Kit(), new Kit()];
    shell(k, glow, roof, lights);
    this.world.props.forEach((p, i) => draw(k, glow, p, i));
    this.hang(k);
    this.build(k, glow, roof, lights);
    this.signs();
    this.glaze();

    this.knot = new THREE.Mesh(new Kit().add(new THREE.TorusKnotGeometry(0.86, 0.3, 90, 9, 2, 3), C.pink).build(), new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 60, specular: '#ffd9ea' }));
    this.knot.position.y = 2.5;
    this.knot.castShadow = true;
    this.group.add(this.knot);

    const { x, z, w } = this.world.props.find((p) => p.type === 'lightFloor')!;
    const n = 8;
    this.tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(w / n - 0.07, 0.03, w / n - 0.07), new THREE.MeshBasicMaterial(), n * n);
    const at = new THREE.Matrix4();
    for (let i = 0; i < n * n; i++) {
      this.tiles.setMatrixAt(i, at.makeTranslation(x - w / 2 + ((i % n) + 0.5) * (w / n), 0.015, z - w / 2 + (Math.floor(i / n) + 0.5) * (w / n)));
      this.tiles.setColorAt(i, this.tint.set(C.black));
    }
    this.group.add(this.tiles);
    this.mirrorBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 3), new THREE.MeshPhongMaterial({ color: '#cfd6ea', flatShading: true, shininess: 120, specular: '#ffffff', emissive: '#4b4f78' }));
    this.mirrorBall.position.set(x, TOP - 1, z);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6), new THREE.MeshBasicMaterial({ color: '#1c2442' }));
    string.position.set(x, TOP - 0.4, z);
    this.overhead(this.mirrorBall, string);

    // Clocks in the atrium and over the front doors show how much of the round is left.
    const dial = new Kit().cyl(0.6, 0.6, 0.08, 24, C.gold).cyl(0.52, 0.52, 0.12, 24, C.white);
    for (let i = 0; i < 12; i++) dial.box(0.05, 0.13, i % 3 ? 0.08 : 0.15, C.black, Math.sin((i * Math.PI) / 6) * 0.42, 0, Math.cos((i * Math.PI) / 6) * 0.42, [0, (i * Math.PI) / 6, 0]);
    const geo = dial.build().rotateX(Math.PI / 2);
    for (const [cx, cy, cz, turn] of [[5.4, 3.3, -MID + 0.25, 0], [-5.4, 3.3, MID - 0.25, Math.PI], [0, 3.75, HALF - 0.06, Math.PI]]) {
      const clock = new THREE.Group();
      clock.position.set(cx, cy, cz);
      clock.rotation.y = turn;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.04).translate(0, 0.17, 0), new THREE.MeshBasicMaterial({ color: '#c33d25' }));
      hand.position.z = 0.14;
      clock.add(new THREE.Mesh(geo, this.plain), hand);
      this.hands.push(hand);
      this.group.add(clock);
    }
  }

  /** Puts the pictures on the walls, in frames, each with a little card next to it. */
  private hang(k: Kit) {
    const { props, slots } = this.world;
    const pictures = props.filter((p) => p.type === 'picture').map((p) => {
      const w = p.turn % 2 ? p.d : p.w;
      // What it is depends on what people come to do in front of it.
      const near = slots.filter((s) => s.kind === 'portrait' || s.kind === 'abstract').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      const kind = near.kind as 'portrait' | 'abstract';
      return { p, kind, w, h: heightOf(kind, w) };
    });
    const { map, frames } = collection(pictures);
    const pos: number[] = [];
    const uv: number[] = [];
    pictures.forEach(({ p, kind, w, h }, i) => {
      const turn = (p.turn * Math.PI) / 2;
      const y = 2.02;
      k.origin(p.x, 0, p.z, turn);
      const rim = kind === 'portrait' ? [C.gold, '#b98a26'] : [C.black, '#3d3947'];
      const t = kind === 'portrait' ? 0.16 : 0.09;
      k.box(w + t * 2, h + t * 2, 0.08, rim[0], 0, y - h / 2 - t, 0).box(w + 0.06, h + 0.06, 0.1, rim[1], 0, y - h / 2 - 0.03, 0);
      k.box(0.26, 0.18, 0.03, C.white, w / 2 + t + 0.28, 1.3, 0);
      const f = frames[i];
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const corner = (x: number, v: number, a: number, b: number) => {
        pos.push(p.x + x * c + 0.065 * s, y + v, p.z - x * s + 0.065 * c);
        uv.push(a, b);
      };
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) corner((a - 0.5) * w, (b - 0.5) * h, a ? f.u1 : f.u0, b ? f.v1 : f.v0);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: '#f2ede6' })));

    const wide = props.find((p) => p.type === 'mural')!;
    const [w, h] = [wide.w, (wide.w * 520) / 1600];
    k.origin(wide.x, 0, wide.z, 0);
    k.box(w + 0.4, h + 0.4, 0.14, C.black, 0, 0.62, 0);
    const big = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: mural(), color: '#f2ede6' }));
    big.position.set(wide.x, 0.82 + h / 2, wide.z + 0.09);
    this.group.add(big);
  }

  /** The panes and the lid of the display case, and what it says on the label. */
  private glaze() {
    const panes = new Kit();
    for (const p of this.world.props) if (p.type === 'glass') panes.origin(p.x, 0, p.z).box(p.w > p.d ? p.w : 0.05, 2.7, p.w > p.d ? 0.05 : p.d, '#ffffff', 0, 0.46, 0);
    const box = this.world.props.find((p) => p.type === 'displayCase')!;
    panes.origin(box.x, 0, box.z).box(box.w, 0.04, box.d, '#ffffff', 0, 3.2, 0);
    const glass = new THREE.Mesh(panes.build(), new THREE.MeshPhongMaterial({ color: '#bfeaf0', transparent: true, opacity: 0.24, shininess: 120, specular: '#ffffff', depthWrite: false }));
    const front = box.z + box.d / 2;
    const title = board(lettering('LIVING EXHIBIT', '#1f5f57', '#fff3d9', 768, 128, 84), 3.6, 0.6);
    title.position.set(box.x, 3.62, front + 0.05);
    const label = board(lettering('SUSPICIOUS PERSONS\nMixed media, on loan\nPlease do not feed', C.white, C.black, 640, 300, 50), 1.5, 0.7);
    label.position.set(box.x - 1.5, 1.25, front + 0.09);
    this.group.add(glass, title, label);
  }

  /** The name of the next room, over every arch. */
  private signs() {
    const boards = new Map<Room, THREE.Mesh>();
    for (const row of ROOMS) for (const room of row) boards.set(room, board(lettering(room.name, room.sign, '#fff3d9', 640, 96, 56), 2.4, 0.36));
    for (const p of this.world.props) {
      if (p.type !== 'arch') continue;
      const alongX = p.turn % 2 === 0;
      const y = Math.min(TOP - 0.32, ARCH_SPRING + Math.max(p.w, p.d) / 2 + 0.36);
      for (const s of [-1, 1]) {
        // Facing one room, naming the other.
        const [ox, oz] = alongX ? [0, s] : [s, 0];
        const m = boards.get(roomAt(p.x - ox, p.z - oz))!.clone();
        m.position.set(p.x + ox * 0.3, y, p.z + oz * 0.3);
        m.rotation.y = alongX ? (s > 0 ? 0 : Math.PI) : (s * Math.PI) / 2;
        this.group.add(m);
      }
    }
    const menu = board(lettering('CAKE\nMORE CAKE\nCOFFEE\nSALAD (SOLD OUT)', C.black, '#fff3d9', 640, 440, 62), 2.6, 1.8);
    menu.position.set(-HALF + 0.06, 2.7, 14.6);
    menu.rotation.y = Math.PI / 2;
    const shop = board(lettering('EXIT THROUGH THE DUCKS', '#7a2f4a', '#fff3d9', 896, 120, 64), 4.2, 0.56);
    shop.position.set(5.2, 2.75, HALF - 0.06);
    shop.rotation.y = Math.PI;
    const desk = board(lettering('TICKETS', '#3d2263', '#fff3d9', 512, 120, 76), 2.4, 0.56);
    desk.position.set(-4.9, 2.75, HALF - 0.06);
    desk.rotation.y = Math.PI;
    this.group.add(menu, shop, desk);
  }

  animate(t: number, left: number) {
    for (const h of this.hands) h.rotation.z = left * Math.PI * 2;
    this.knot.rotation.set(0, t * 0.25, 0);
    this.mirrorBall.rotation.y = t * 0.6;
    // The floor changes on the beat.
    const beat = Math.floor(t * 2);
    if (beat === this.beat) return;
    this.beat = beat;
    for (let i = 0; i < this.tiles.count; i++) {
      const [x, z] = [i % 8, Math.floor(i / 8)];
      const pattern = [x + z + beat, Math.max(Math.abs(x - 3.5), Math.abs(z - 3.5)) + beat, x * 3 + z * 5 + beat * 2][Math.floor(beat / 8) % 3];
      const hue = ((Math.floor(pattern) % 6) + 6) % 6;
      this.tiles.setColorAt(i, this.tint.set(['#f0569a', '#ffb52e', '#35c0c8', '#7a5be0', '#4ed08a', '#ff6a4a'][hue]).multiplyScalar((x + z + beat) % 2 ? 1 : 0.45));
    }
    this.tiles.instanceColor!.needsUpdate = true;
  }
}
