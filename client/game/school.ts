import * as THREE from 'three';
import type { Prop } from '../../shared/map';
import { WORLDS } from '../../shared/maps';
import { DOOR_HEIGHT } from '../../shared/maps/plan';
import { Kit } from './kit';
import { board, INDOORS, lettering, Scenery } from './scenery';

const HALF = WORLDS.school.half;
const TOP = WORLDS.school.ceiling;
const C = {
  black: '#26231f', gold: '#e3b23c', goldLight: '#f4cf6b', cream: '#f3e9cf', plaster: '#ecdfc0', brick: '#b5614a', brickDark: '#8f4837',
  wood: '#b67b46', woodLight: '#d9a468', woodDark: '#7d5130', steel: '#9aa6a8', steelDark: '#5e6a6e', white: '#fbf8ef',
  green: '#4d8a5b', greenDark: '#356a45', leaf: '#5e9a4a', leafLight: '#7db554', red: '#d9503a', blue: '#3f7cac', teal: '#3b8f8a', purple: '#75548f',
  bronze: '#a87b3a', bronzeDark: '#7c5a2b', bronzeLight: '#cfa055',
};
const BOOKS = [C.red, C.blue, C.gold, C.green, C.purple, C.cream, C.teal];
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];

const jitter = (color: string, amount: number) => new THREE.Color(color).offsetHSL(0, 0, (Math.random() - 0.5) * amount);

function floors(k: Kit) {
  k.origin();
  k.box(HALF * 2 + 1.6, 0.5, HALF * 2 + 1.6, C.brick, 0, -0.52, 0);
  k.box(HALF * 2 + 1.2, 1.6, HALF * 2 + 1.2, C.brickDark, 0, -2.1, 0);
  k.box(HALF * 2 + 0.4, 1.1, HALF * 2 + 0.4, '#5f3329', 0, -3.2, 0);
  const area = (x0: number, z0: number, x1: number, z1: number, color: THREE.ColorRepresentation, y = 0.01) =>
    k.add(new THREE.PlaneGeometry(x1 - x0, z1 - z0), color, { at: [(x0 + x1) / 2, y, (z0 + z1) / 2], rot: FLAT });
  const tiles = (x0: number, z0: number, x1: number, z1: number, size: number, a: string, b: string, gap = 0.05) => {
    const nx = Math.round((x1 - x0) / size);
    const nz = Math.round((z1 - z0) / size);
    const w = (x1 - x0) / nx;
    const d = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      area(x0 + i * w + gap / 2, z0 + j * d + gap / 2, x0 + (i + 1) * w - gap / 2, z0 + (j + 1) * d - gap / 2, jitter((i + j) % 2 ? a : b, 0.02), 0.02);
    }
  };
  area(-22.8, -22.8, 22.8, 22.8, '#c9b892', 0);
  // Hallway and lobby: pale tiles between black and gold stripes.
  tiles(-22, -4, 22, 3, 1.75, '#efe5cb', '#e6dabb');
  tiles(-6, 3, 6, 22, 1.75, '#efe5cb', '#e6dabb');
  for (const [z, s] of [[-2.05, 1], [1.05, -1]] as const) {
    area(-22, z, 22, z + 0.22, C.black, 0.03);
    area(-22, z + s * 0.3, 22, z + s * 0.3 + 0.12, C.gold, 0.03);
  }
  // Classroom, lab, library
  tiles(-22, -22, -9.5, -4, 2.1, '#8fb3b0', '#86aaa8', 0);
  tiles(-9.5, -22, 2, -4, 1.45, '#dfe7e6', '#cdd9d9');
  tiles(2, -22, 22, -12, 2.2, '#6f9170', '#688a6a', 0);
  tiles(2, -12, 14, -4, 2.2, '#6f9170', '#688a6a', 0);
  k.disc(2.7, 28, '#c25b45', 8.5, 0.035, -14.6);
  k.disc(2.35, 28, '#dfa35f', 8.5, 0.045, -14.6);
  // Manny's Room: a carpet that has seen things.
  tiles(14, -12, 22, -4, 2, '#5b4668', '#534060', 0);
  k.disc(2.3, 24, '#d9783f', 17.6, 0.035, -7.6);
  k.disc(1.7, 24, '#e9b04e', 17.6, 0.045, -7.6);
  k.disc(1.05, 24, '#b9483a', 17.6, 0.055, -7.6);
  // Cafeteria
  tiles(-22, 3, -6, 22, 1.6, '#f6eed8', '#e9c877');
  // Gym: boards, then the court painted on them.
  for (let i = 0; i < 38; i++) area(6 + (i * 16) / 38, 3, 6 + ((i + 1) * 16) / 38 - 0.015, 22, jitter('#dba765', 0.035), 0.02);
  const line = (x0: number, z0: number, x1: number, z1: number) => area(x0, z0, x1, z1, C.white, 0.035);
  for (const [x0, z0, x1, z1] of [[7, 4.4, 21.4, 4.5], [7, 18.6, 21.4, 18.7], [7, 4.4, 7.1, 18.7], [21.3, 4.4, 21.4, 18.7]]) line(x0, z0, x1, z1);
  area(17.6, 9.6, 21.3, 13.8, C.black, 0.03);
  const circle = (r: number, x: number, z: number, color: string) => k.add(new THREE.RingGeometry(r - 0.1, r, 32), color, { at: [x, 0.036, z], rot: FLAT });
  circle(1.7, 17.6, 11.7, C.white);
  circle(2.2, 12, 11.7, C.white);
  k.disc(2.05, 32, C.gold, 12, 0.033, 11.7);
  // The big seal just inside the front doors.
  k.disc(2.5, 40, C.black, 0, 0.034, 1);
  k.disc(2.3, 40, C.gold, 0, 0.04, 1);
  k.disc(2.12, 40, C.black, 0, 0.046, 1);
}

/** Outside walls with windows, and the ceilings. */
function shell(k: Kit, glow: Kit, roof: Kit, lights: Kit) {
  const windows = [
    [-20.8, -11.2, -8.4, 1.2, 10.9, 20.8],
    [-19, -15.8, -12.6, -6.4, 6.8, 10, 13.2, 16.4, 19.6],
    [-19.6, -4, 4, 19.6],
    [-19.6, -16.4, 0, 8, 17.4],
  ];
  // North, west, south, east: each wall is built facing the viewer, then turned into place.
  windows.forEach((at, side) => {
    k.origin(0, 0, 0, (side * Math.PI) / 2);
    glow.origin(0, 0, 0, (side * Math.PI) / 2);
    const z = -HALF - 0.3;
    k.box(45.1, TOP, 0.5, C.plaster, 0, 0, z).box(45.1, 0.5, 0.56, C.black, 0, 0, z).box(45.1, 0.14, 0.58, C.gold, 0, 0.5, z).box(45.8, 0.28, 0.8, C.brick, 0, TOP, z);
    for (const x of at) {
      k.box(2.1, 1.5, 0.12, C.white, x, 1.72, -HALF - 0.02);
      glow.box(1.84, 1.24, 0.16, '#a9d3dc', x, 1.85, -HALF - 0.02);
      k.box(0.08, 1.24, 0.2, C.white, x, 1.85, -HALF - 0.02);
    }
  });
  // The front doors, at the end of the lobby.
  k.origin();
  glow.origin();
  k.box(4.6, 2.75, 0.2, C.black, 0, 0, HALF - 0.02);
  for (const x of [-1.05, 1.05]) {
    k.box(1.9, 2.5, 0.26, C.gold, x, 0.05, HALF - 0.02).box(0.08, 0.5, 0.36, C.steel, x * 0.24, 1, HALF - 0.03);
    glow.box(1.5, 1.5, 0.3, '#bfe0e6', x, 0.85, HALF - 0.02);
  }
  roof.origin();
  lights.origin();
  roof.add(new THREE.PlaneGeometry(HALF * 2 + 0.4, HALF * 2 + 0.4), '#f6f0de', { at: [0, TOP, 0], rot: [Math.PI / 2, 0, 0] });
  // Ceiling tiles, and a light in every third one.
  for (let i = -21; i <= 21; i++) {
    roof.box(0.05, 0.03, HALF * 2, '#ddd3b8', i, TOP - 0.03, 0).box(HALF * 2, 0.03, 0.05, '#ddd3b8', 0, TOP - 0.03, i);
  }
  for (let x = -19.5; x < 22; x += 4) for (let z = -19.5; z < 22; z += 4) lights.box(1.9, 0.04, 0.9, '#fffbe8', x, TOP - 0.06, z);
}

function chair(k: Kit, x: number, z: number, color: string, back: [number, number]) {
  k.box(0.44, 0.06, 0.44, color, x, 0.44, z);
  k.box(back[0] ? 0.06 : 0.44, 0.5, back[0] ? 0.44 : 0.06, color, x + back[0] * 0.22, 0.5, z + back[1] * 0.22);
  for (const a of [-0.17, 0.17]) for (const b of [-0.17, 0.17]) k.box(0.05, 0.44, 0.05, C.steelDark, x + a, 0, z + b);
}

/** Plaster above, black and gold below, on both sides. */
function wall(k: Kit, w: number, h: number, d: number, y = 0) {
  k.box(w, h, d, C.plaster, 0, y, 0);
  if (!y) k.box(w + 0.03, 0.92, d + 0.04, '#d9c391').box(w + 0.03, 0.22, d + 0.07, C.black).box(w + 0.03, 0.09, d + 0.07, C.gold, 0, 0.9, 0);
}

function draw(k: Kit, glow: Kit, p: Prop, i: number) {
  const turn = (p.turn * Math.PI) / 2;
  // Local width and depth, as seen from the front.
  const [w, d] = p.turn % 2 ? [p.d, p.w] : [p.w, p.d];
  k.origin(p.x, 0, p.z, turn);
  glow.origin(p.x, 0, p.z, turn);
  switch (p.type) {
    case 'wall':
      if (w > d) wall(k, w, TOP, d);
      else {
        k.origin(p.x, 0, p.z, Math.PI / 2);
        wall(k, d, TOP, w);
      }
      break;
    case 'lintel':
      wall(k, w, TOP - DOOR_HEIGHT, d, DOOR_HEIGHT);
      for (const x of [-w / 2, w / 2]) k.box(0.14, DOOR_HEIGHT + 0.07, d + 0.14, C.black, x, 0, 0);
      k.box(w + 0.14, 0.14, d + 0.14, C.black, 0, DOOR_HEIGHT - 0.07, 0);
      break;
    case 'bars': {
      const long = Math.max(w, d);
      const alongX = w >= d;
      const place = (o: number): [number, number] => (alongX ? [o, 0] : [0, o]);
      k.box(w, 0.42, d, '#3d3346').box(w + 0.06, 0.07, d + 0.06, C.gold, 0, 0.42, 0);
      for (const y of [1.72, 2.9]) k.box(alongX ? long : 0.12, 0.1, alongX ? 0.12 : long, C.steelDark, 0, y, 0);
      const n = Math.round(long / 0.42);
      for (let q = 0; q <= n; q++) {
        const [x, z] = place(-long / 2 + (long * q) / n);
        k.cyl(0.035, 0.035, 2.46, 5, C.steelDark, x, 0.46, z);
      }
      if (p.turn === 2) {
        // The door, seen from the hallway. This side is local -z.
        k.box(2, 2.05, 0.2, C.woodDark, 0, 0, -0.06).box(1.7, 1.86, 0.26, C.red, 0, 0, -0.08);
        glow.box(0.9, 0.42, 0.3, '#ffd98a', 0, 1.25, -0.08);
        for (const x of [-0.27, 0, 0.27]) k.box(0.05, 0.44, 0.34, C.black, x, 1.24, -0.08);
        k.ball(0.08, C.gold, -0.62, 0.92, -0.25);
        k.box(1.3, 0.3, 0.05, C.cream, 0, 0.42, -0.22, [0, 0, 0.05]);
        for (const x of [-2.3, 2.3]) k.box(0.16, 3.2, 0.16, C.black, x, 0, -0.05);
      }
      break;
    }
    case 'lockers': {
      const n = Math.round(w / 0.5);
      const h = 1.95;
      k.box(w, h, d, C.black);
      for (let q = 0; q < n; q++) {
        const x = -w / 2 + (w / n) * (q + 0.5);
        const c = q % 3 === 1 ? C.black : q % 3 ? C.gold : C.goldLight;
        k.box(w / n - 0.05, h - 0.16, 0.06, c === C.black ? '#3a352e' : c, x, 0.08, d / 2);
        for (const y of [h - 0.35, h - 0.44, h - 0.53]) k.box(0.22, 0.03, 0.03, C.black, x, y, d / 2 + 0.035);
        k.box(0.05, 0.13, 0.05, C.steel, x + 0.14, h * 0.45, d / 2 + 0.04);
      }
      k.box(w + 0.06, 0.07, d + 0.08, C.steelDark, 0, h, 0);
      break;
    }
    case 'notice':
      k.box(2.5, 1.2, 0.1, C.woodDark, 0, 0.7, 0).box(2.3, 1, 0.14, '#c99a5f', 0, 0.8, 0);
      for (const x of [-1.05, 1.05]) k.box(0.12, 0.8, 0.12, C.woodDark, x, 0, 0);
      [[-0.8, 1.35, C.cream], [-0.25, 1.42, C.gold], [0.35, 1.3, '#bfe3df'], [0.85, 1.38, C.cream], [-0.5, 0.98, '#f6c1b4'], [0.6, 0.94, C.goldLight], [0.05, 0.94, C.white]].forEach(([x, y, c], q) =>
        k.box(0.4, 0.33, 0.03, c as string, x as number, (y as number) - 0.05, 0.085, [0, 0, ((q % 3) - 1) * 0.09]));
      break;
    case 'tap':
      k.box(0.6, 0.5, 0.5, C.steel, 0, 0.42, 0.1).box(0.5, 0.42, 0.3, C.steelDark, 0, 0, 0.18).box(0.66, 0.07, 0.56, '#cfd8d8', 0, 0.92, 0.1);
      k.cyl(0.18, 0.18, 0.02, 10, '#a6e0df', 0, 0.99, 0.02).cyl(0.03, 0.03, 0.16, 6, C.gold, 0.12, 0.98, 0.2);
      break;
    case 'plant':
      k.cyl(0.3, 0.42, 0.55, 8, C.black).cyl(0.44, 0.44, 0.09, 8, C.gold, 0, 0.5, 0);
      for (let q = 0; q < 7; q++) k.add(new THREE.ConeGeometry(0.17, 1.15, 5), q % 2 ? C.leaf : C.leafLight, { at: [Math.cos(q * 0.9) * 0.24, 1.02, Math.sin(q * 0.9) * 0.24], rot: [Math.sin(q * 0.9) * 0.5, 0, -Math.cos(q * 0.9) * 0.5] });
      break;
    case 'whiteboard':
      k.box(7.2, 1.7, 0.1, C.steelDark, 0, 1.05, 0).box(7, 1.5, 0.14, C.white, 0, 1.15, 0).box(6.4, 0.08, 0.3, C.steel, 0, 1.02, 0.12);
      for (let q = 0; q < 9; q++) k.box(0.5 + ((q * 7) % 5) * 0.16, 0.055, 0.02, [C.blue, C.red, C.black][q % 3], -2.6 + (q % 3) * 0.5, 2.3 - Math.floor(q / 3) * 0.3, 0.085);
      k.add(new THREE.RingGeometry(0.26, 0.31, 20), C.red, { at: [1.1, 1.9, 0.09] }).add(new THREE.RingGeometry(0.36, 0.42, 3), C.blue, { at: [2, 1.85, 0.09], rot: [0, 0, 0.5] });
      k.box(1, 0.05, 0.02, C.black, 1.6, 1.4, 0.085);
      break;
    case 'teacher':
      k.box(w, 0.1, d, C.woodLight, 0, 0.74, 0).box(w - 0.2, 0.74, 0.08, C.wood, 0, 0, d / 2 - 0.1);
      for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) k.box(0.3, 0.74, d - 0.15, C.wood, x, 0, 0);
      k.box(0.4, 0.09, 0.3, C.blue, -0.6, 0.84, 0).box(0.36, 0.08, 0.28, C.red, -0.58, 0.93, 0.01, [0, 0.2, 0]).ball(0.1, C.red, 0.1, 0.93, 0.1).box(0.44, 0.03, 0.32, C.white, 0.6, 0.84, 0.05, [0, 0.2, 0]);
      break;
    case 'desk':
      k.box(w, 0.07, d, C.woodLight, 0, 0.7, 0).box(w - 0.14, 0.14, d - 0.14, C.steelDark, 0, 0.56, 0);
      for (const x of [-0.46, 0.46]) for (const z of [-0.26, 0.26]) k.box(0.05, 0.6, 0.05, C.steelDark, x, 0, z);
      k.box(0.34, 0.03, 0.26, C.white, -0.12 + (i % 3) * 0.1, 0.77, 0.04, [0, (i % 5) * 0.1 - 0.2, 0]).box(0.24, 0.07, 0.18, BOOKS[i % 7], 0.36, 0.77, -0.12);
      chair(k, 0, 0.8, [C.gold, C.teal, C.red][i % 3], [0, 1]);
      break;
    case 'cabinet': {
      k.box(w, 1.9, d, '#e6e0cf').box(w + 0.06, 0.08, d + 0.06, C.teal, 0, 1.9, 0);
      const n = 5;
      for (let q = 0; q < n; q++) {
        const x = -w / 2 + (w / n) * (q + 0.5);
        glow.box(w / n - 0.16, 1.05, 0.05, '#bfe0dc', x, 0.76, d / 2);
        k.box(w / n - 0.16, 0.56, 0.05, C.teal, x, 0.1, d / 2);
        for (let b = 0; b < 3; b++) k.cyl(0.08, 0.05, 0.2, 6, BOOKS[(q * 2 + b) % 7], x - 0.32 + b * 0.32, 0.8 + (b % 2) * 0.46, d / 2 + 0.06);
      }
      k.ball(0.3, C.blue, -2.4, 2.3, 0).ball(0.27, C.green, -2.36, 2.32, 0.06, 1, 0).cyl(0.2, 0.05, 0.14, 8, C.woodDark, -2.4, 1.95, 0);
      break;
    }
    case 'labTable':
      k.box(w, 0.09, d, C.black, 0, 0.8, 0).box(w - 0.3, 0.8, d - 0.3, '#d9d3c0').box(w - 0.28, 0.12, d - 0.28, C.teal);
      [[-1, C.green], [-0.55, '#e58a3c'], [0.45, C.purple], [0.95, C.blue]].forEach(([x, c], q) => {
        k.add(new THREE.ConeGeometry(0.16, 0.3, 8), c as string, { at: [x as number, 1.03, (q % 2 ? 0.16 : -0.14)] });
        k.cyl(0.045, 0.045, 0.16, 6, '#dcefee', x as number, 1.1, q % 2 ? 0.16 : -0.14);
      });
      k.box(0.36, 0.1, 0.26, C.steel, 0, 0.89, 0.1).cyl(0.05, 0.05, 0.36, 6, C.steelDark, 0, 0.95, 0).cyl(0.06, 0.08, 0.2, 6, C.black, 0, 1.18, 0.08, [0.6, 0, 0]);
      break;
    case 'bookcase':
      k.box(w, 2.5, d, C.woodDark).box(w + 0.1, 0.1, d + 0.1, C.wood, 0, 2.5, 0);
      for (let row = 0; row < 4; row++) {
        k.box(w - 0.16, 0.5, 0.05, '#5a3a22', 0, 0.12 + row * 0.6, d / 2);
        let x = -w / 2 + 0.16;
        for (let q = 0; x < w / 2 - 0.2; q++) {
          const t = 0.09 + ((q * 13 + row * 7) % 5) * 0.022;
          const h = 0.32 + ((q * 7 + row * 3) % 4) * 0.035;
          if ((q + row * 3) % 11) k.box(t, h, 0.16, BOOKS[(q * 3 + row) % 7], x + t / 2, 0.14 + row * 0.6, d / 2 + 0.05);
          x += t + 0.014;
        }
      }
      break;
    case 'readingTable':
      k.cyl(0.26, 0.2, 0.05, 8, C.woodDark).cyl(0.07, 0.07, 0.68, 6, C.woodDark).cyl(0.55, 0.55, 0.08, 12, C.woodLight, 0, 0.68, 0);
      for (const [s, c] of [[-1, C.red], [1, C.blue]] as const) k.box(0.2, 0.03, 0.27, C.white, s * 0.25, 0.77, 0, [0, 0, s * 0.12]).box(0.22, 0.02, 0.29, c, s * 0.25, 0.755, 0, [0, 0, s * 0.12]);
      for (const s of [-1, 1]) chair(k, s * 0.95, 0, C.green, [s, 0]);
      break;
    case 'computer':
      k.box(w, 0.07, d, C.woodLight, 0, 0.72, 0);
      for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) k.box(0.07, 0.72, d - 0.1, C.steelDark, x, 0, 0);
      k.box(0.72, 0.5, 0.07, C.black, 0, 0.93, -0.14).box(0.12, 0.16, 0.08, C.steelDark, 0, 0.79, -0.14).box(0.5, 0.03, 0.18, C.cream, 0, 0.79, 0.2);
      glow.box(0.64, 0.42, 0.08, '#a8dcf0', 0, 0.97, -0.13);
      chair(k, 0, 0.95, C.gold, [0, 1]);
      break;
    case 'lunchTable':
      k.box(w, 0.09, 0.85, C.cream, 0, 0.72, 0).box(w + 0.02, 0.04, 0.88, C.teal, 0, 0.7, 0);
      for (const x of [-1.3, 1.3]) k.box(0.12, 0.7, 0.5, C.steelDark, x, 0, 0).box(0.09, 0.08, 1.9, C.steelDark, x, 0.3, 0);
      for (const z of [-0.82, 0.82]) k.box(w, 0.07, 0.36, C.gold, 0, 0.44, z);
      for (const x of [-0.95, 0.95]) for (const z of [-0.22, 0.22]) {
        k.box(0.42, 0.03, 0.3, [C.red, C.blue][(i + (z > 0 ? 1 : 0)) % 2], x, 0.81, z).ball(0.075, C.goldLight, x - 0.1, 0.88, z, 1, 0).box(0.12, 0.07, 0.12, C.leafLight, x + 0.09, 0.84, z);
      }
      break;
    case 'counter':
      k.box(w, 0.86, d, C.steel).box(w + 0.1, 0.08, d + 0.14, '#dfe6e6', 0, 0.86, 0).box(w, 0.14, d + 0.02, C.gold, 0, 0.3, 0);
      [C.red, C.goldLight, C.leafLight, '#c98a4b', C.cream, C.red].forEach((c, q) => {
        k.box(0.8, 0.07, 0.5, C.steelDark, -2.75 + q * 1.1, 0.94, 0);
        for (let b = 0; b < 4; b++) k.ball(0.11, c, -2.98 + q * 1.1 + b * 0.15, 1.02, (b % 2) * 0.16 - 0.08, 1, 0);
      });
      break;
    case 'vending':
      k.box(w, 2.15, d, [C.red, C.blue][i % 2]).box(w + 0.05, 0.1, d + 0.05, C.black, 0, 2.15, 0);
      glow.box(w * 0.62, 1.35, 0.06, '#ffeebb', -0.18, 0.6, d / 2);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) k.box(0.17, 0.2, 0.05, BOOKS[(a * 2 + b + i) % 7], -0.46 + a * 0.28, 0.68 + b * 0.31, d / 2 + 0.05);
      k.box(0.24, 0.5, 0.06, C.black, 0.5, 1.1, d / 2).box(0.9, 0.22, 0.06, C.black, -0.18, 0.22, d / 2);
      break;
    case 'trophyCase':
      k.box(w, 0.55, d, C.woodDark).box(w, 0.08, d, C.woodDark, 0, 1.52, 0).box(w - 0.1, 0.98, 0.05, '#4d3a5c', 0, 0.55, -d / 2 + 0.05);
      for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05]) k.box(0.07, 1, d, C.woodDark, x, 0.55, 0);
      for (let q = 0; q < 7; q++) {
        const x = -w / 2 + 0.36 + q * 0.55;
        const s = 0.8 + ((q * 3) % 4) * 0.12;
        k.box(0.2, 0.09, 0.2, C.black, x, 0.55, 0.05).cyl(0.03, 0.03, 0.14 * s, 6, C.gold, x, 0.64, 0.05).cyl(0.06, 0.14 * s, 0.26 * s, 8, q % 3 ? C.gold : '#d5dde0', x, 0.64 + 0.14 * s, 0.05);
        for (const h of [-1, 1]) k.box(0.05, 0.14, 0.03, C.goldLight, x + h * 0.16 * s, 0.86, 0.05);
      }
      break;
    case 'viking': {
      k.cyl(1.3, 1.3, 0.22, 10, C.black).cyl(1.16, 1.06, 0.62, 10, C.cream, 0, 0.22, 0).cyl(1.14, 1.14, 0.1, 10, C.gold, 0, 0.84, 0);
      // Facing the front doors.
      k.origin(p.x, 0.94, p.z, 0);
      for (const x of [-0.22, 0.22]) k.cyl(0.17, 0.2, 0.6, 7, C.bronzeDark, x, 0, 0).box(0.3, 0.16, 0.46, C.bronzeDark, x, 0, 0.07);
      k.cyl(0.62, 0.42, 1.05, 9, C.bronze, 0, 0.5, 0).cyl(0.56, 0.54, 0.13, 9, C.gold, 0, 0.78, 0).cyl(0.52, 0.4, 0.28, 9, C.bronzeDark, 0, 1.42, 0);
      k.ball(0.36, C.bronzeLight, 0, 1.9, 0).add(new THREE.ConeGeometry(0.33, 0.68, 7), C.goldLight, { at: [0, 1.6, 0.2], rot: [Math.PI - 0.2, 0, 0] }).ball(0.09, C.bronzeDark, 0, 1.92, 0.35, 1, 0);
      k.add(new THREE.SphereGeometry(0.42, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), C.steelDark, { at: [0, 1.96, 0] }).cyl(0.44, 0.44, 0.1, 10, C.gold, 0, 1.94, 0).box(0.09, 0.3, 0.09, C.gold, 0, 1.76, 0.42);
      for (const s of [-1, 1]) {
        k.add(new THREE.ConeGeometry(0.11, 0.36, 6), C.cream, { at: [s * 0.52, 2.12, 0], rot: [0, 0, -s * 1.25] }).add(new THREE.ConeGeometry(0.075, 0.36, 6), C.white, { at: [s * 0.7, 2.34, 0], rot: [0, 0, -s * 0.2] });
      }
      k.cyl(0.13, 0.11, 0.66, 6, C.bronze, -0.6, 0.9, 0.12, [-0.5, 0, 0.25]).cyl(0.04, 0.04, 2.5, 6, C.woodDark, -0.76, 0.02, 0.36).add(new THREE.ConeGeometry(0.13, 0.42, 5), C.steel, { at: [-0.76, 2.7, 0.36] });
      k.cyl(0.13, 0.11, 0.6, 6, C.bronze, 0.55, 0.92, 0.18, [-0.7, 0, -0.2]).cyl(0.56, 0.56, 0.1, 14, C.black, 0.5, 0.86, 0.5, [Math.PI / 2, 0, 0]).cyl(0.47, 0.47, 0.13, 14, C.gold, 0.5, 0.84, 0.5, [Math.PI / 2, 0, 0]).ball(0.15, C.cream, 0.5, 0.9, 0.6);
      break;
    }
    case 'boombox':
      k.box(1.35, 0.95, 0.75, C.black, 0, 0, 0, [0, Math.PI / 4, 0]).box(1.4, 0.09, 0.8, C.gold, 0, 0.95, 0, [0, Math.PI / 4, 0]);
      k.origin(p.x, 0, p.z, Math.PI / 4);
      for (const x of [-0.36, 0.36]) k.cyl(0.27, 0.27, 0.06, 14, C.steel, x, 0.42, 0.39, [Math.PI / 2, 0, 0]).cyl(0.13, 0.13, 0.1, 10, C.gold, x, 0.4, 0.4, [Math.PI / 2, 0, 0]);
      k.cyl(0.42, 0.42, 0.4, 14, C.gold, 0, 1.05, 0).cyl(0.44, 0.44, 0.06, 14, C.cream, 0, 1.43, 0).cyl(0.44, 0.44, 0.05, 14, C.black, 0, 1.05, 0);
      break;
    case 'bench':
      for (const x of [-0.85, 0.85]) k.box(0.12, 0.44, 0.5, C.black, x, 0, 0);
      k.box(2.15, 0.09, 0.62, C.gold, 0, 0.43, 0).box(2.15, 0.36, 0.08, C.gold, 0, 0.6, -0.3).box(2.15, 0.08, 0.1, C.black, 0, 0.93, -0.3);
      break;
    case 'couch':
      k.box(w, 0.42, d, C.teal).box(w, 0.6, 0.28, C.teal, 0, 0.36, -d / 2 + 0.14);
      for (const x of [-w / 2 + 0.14, w / 2 - 0.14]) k.box(0.28, 0.66, d, '#2f7672', x, 0, 0);
      for (const x of [-0.62, 0.62]) k.box(1.1, 0.14, 0.72, '#4aa39d', x, 0.42, 0.1);
      k.box(0.4, 0.36, 0.14, C.gold, -0.8, 0.58, -0.1, [0.3, 0.3, 0]);
      break;
    case 'hoop': {
      const face = p.x > 20 ? -Math.PI / 2 : Math.PI;
      k.origin(p.x, 0, p.z, face);
      k.cyl(0.32, 0.26, 0.24, 8, C.black).cyl(0.08, 0.08, 2.5, 8, C.black, 0, 0.1, 0).box(0.1, 0.1, 0.75, C.black, 0, 2.45, 0.32);
      k.box(1.5, 1, 0.07, C.white, 0, 2.2, 0.68).box(0.6, 0.42, 0.09, C.red, 0, 2.36, 0.69).box(0.48, 0.3, 0.11, C.white, 0, 2.42, 0.69);
      k.add(new THREE.TorusGeometry(0.3, 0.035, 6, 14), '#ef7d2f', { at: [0, 2.32, 1.04], rot: [Math.PI / 2, 0, 0] }).add(new THREE.CylinderGeometry(0.29, 0.18, 0.4, 8, 1, true), C.cream, { at: [0, 2.12, 1.04] });
      break;
    }
    case 'bleachers':
      // Lowest step at the front, where people sit.
      for (let q = 0; q < 3; q++) {
        k.box(w, 0.42 + q * 0.36, 0.6, C.steelDark, 0, 0, 0.62 - q * 0.62).box(w + 0.04, 0.08, 0.56, q % 2 ? C.black : C.gold, 0, 0.42 + q * 0.36, 0.62 - q * 0.62);
      }
      break;
  }
}

export class SchoolScenery extends Scenery {
  private readonly hands: THREE.Mesh[] = [];
  private readonly balls: THREE.Mesh[] = [];
  private readonly bubbles: THREE.InstancedMesh;
  private readonly notes: THREE.Mesh[] = [];
  private readonly o = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    super(scene, WORLDS.school, [[-14, -11], [9, -13], [18, -7.5], [0, 10]], INDOORS);
    const k = new Kit();
    const glow = new Kit();
    const roof = new Kit();
    const lights = new Kit();
    floors(k);
    shell(k, glow, roof, lights);
    this.world.props.forEach((p, i) => draw(k, glow, p, i));
    this.build(k, glow, roof, lights);
    this.words();

    // A clock at either end of the hallway shows how much of the round is left.
    const face = new Kit().cyl(0.8, 0.8, 0.08, 20, C.black).cyl(0.7, 0.7, 0.12, 20, C.white);
    for (let i = 0; i < 12; i++) face.box(0.06, 0.14, i % 3 ? 0.1 : 0.18, C.black, Math.sin((i * Math.PI) / 6) * 0.57, 0, Math.cos((i * Math.PI) / 6) * 0.57, [0, (i * Math.PI) / 6, 0]);
    const faceGeo = face.build().rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const clock = new THREE.Group();
      clock.scale.setScalar(0.72);
      clock.position.set(side * 21.93, side < 0 ? 3.05 : 2.75, side < 0 ? -3.2 : -0.5);
      clock.rotation.y = -side * (Math.PI / 2);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.05).translate(0, 0.22, 0), new THREE.MeshBasicMaterial({ color: '#c33d25' }));
      hand.position.z = 0.15;
      clock.add(new THREE.Mesh(faceGeo, this.plain), hand);
      this.hands.push(hand);
      this.group.add(clock);
    }

    const ball = new Kit().ball(0.2, '#e3762c', 0, 0, 0, 1, 2).box(0.41, 0.02, 0.41, C.black, 0, -0.01, 0).build();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(ball, this.plain);
      b.castShadow = true;
      this.balls.push(b);
      this.group.add(b);
    }
    this.bubbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshLambertMaterial({ color: '#b9f0c4', emissive: '#4fb56a', emissiveIntensity: 0.4 }), 32);
    this.bubbles.frustumCulled = false;
    this.group.add(this.bubbles);
    const note = new Kit().ball(0.09, C.black, 0, 0, 0, [1.2, 0.9, 0.8]).box(0.03, 0.34, 0.03, C.black, 0.09, 0, 0).box(0.13, 0.05, 0.03, C.black, 0.15, 0.3, 0).build();
    for (let i = 0; i < 4; i++) {
      const n = new THREE.Mesh(note, this.plain);
      n.rotation.y = Math.PI / 4;
      this.notes.push(n);
      this.group.add(n);
    }
  }

  private words() {
    /** On a wall. `turn` is the way it faces, in quarter turns: 0 = south, 1 = east, 2 = north, 3 = west. */
    const sign = (text: string, bg: string, x: number, y: number, z: number, w: number, turn = 0, color = C.goldLight, size = 78) => {
      const m = board(lettering(text, bg, color, 768, 128, size), w, w / 6);
      m.position.set(x, y, z);
      m.rotation.y = (turn * Math.PI) / 2;
      this.group.add(m);
    };
    const floor = (text: string, color: string, x: number, z: number, w: number, h: number, size: number) => {
      const m = board(lettering(text, null, color, 1024, Math.round((1024 * h) / w), size), w, h);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.06, z);
      m.renderOrder = 1;
      this.group.add(m);
    };
    sign('MANNY’S ROOM', '#7a2f22', 18, 2.62, -3.78, 4.8, 0, '#fff0d2');
    // Above both sides of every door: where it leads.
    const door = (x: number, z: number, there: string, back: string, turn: number) => {
      const [nx, nz] = turn % 2 ? [0.18, 0] : [0, 0.18];
      sign(there, C.black, x + nx, 3.16, z + nz, 2.8, turn);
      sign(back, C.black, x - nx, 3.16, z - nz, 2.8, turn + 2);
    };
    door(-16, -4, 'CLASSROOM', 'HALLWAY', 0);
    door(-3.7, -4, 'SCIENCE LAB', 'HALLWAY', 0);
    door(8, -4, 'LIBRARY', 'HALLWAY', 0);
    door(-14.3, 3, 'HALLWAY', 'CAFETERIA', 0);
    door(13.7, 3, 'HALLWAY', 'GYM', 0);
    door(-9.5, -18.1, 'CLASSROOM', 'SCIENCE LAB', 1);
    door(2, -18.1, 'SCIENCE LAB', 'LIBRARY', 1);
    door(-6, 11.7, 'CAFETERIA', 'LOBBY', 1);
    door(6, 11.7, 'LOBBY', 'GYM', 1);
    sign('SOUTH BRUNSWICK HIGH', C.black, -21.97, 2.95, 0.5, 5.4, 1, C.goldLight, 60);
    sign('GO VIKINGS!', C.black, 0, 3.22, 21.9, 4, 2);
    floor('SB', C.goldLight, 0, 1, 4, 2.4, 420);
    floor('VIKINGS', C.black, 12, 11.7, 4, 1.4, 210);
    floor('SOUTH BRUNSWICK HIGH SCHOOL\nHOME OF THE VIKINGS', C.black, 0, 19.7, 8, 1.6, 54);
  }

  animate(t: number, left: number) {
    for (const h of this.hands) h.rotation.z = left * Math.PI * 2;
    // Free throws that nobody in particular is taking.
    this.balls.forEach((b, i) => {
      if (i === 2) {
        b.position.set(19.8, 0.2, 5.4);
        return;
      }
      const c = (t * 0.42 + i * 0.5) % 1;
      const [fx, fz, tx, tz] = i ? [9.4, 17, 9.4, 20.7] : [16.6, 11.7, 20.7, 11.7];
      if (c < 0.36) {
        const p = c / 0.36;
        b.position.set(fx + (tx - fx) * p, 1.5 + Math.sin(p * Math.PI) * 1.9 + p * 0.85, fz + (tz - fz) * p);
      } else {
        const p = (c - 0.36) / 0.64;
        b.position.set(tx + (fx - tx) * p, 0.2 + Math.abs(Math.cos(p * Math.PI * 2.5)) * 2 * (1 - p) ** 1.5, tz + (fz - tz) * p);
      }
      b.rotation.x = t * 5;
    });
    const { o } = this;
    for (let i = 0; i < this.bubbles.count; i++) {
      const p = (t * (0.5 + (i % 5) * 0.08) + i * 0.37) % 1;
      const table = [[-6.4, -14], [-1.2, -14], [-6.4, -8.8], [-1.2, -8.8]][i % 4];
      o.position.set(table[0] + [-1, -0.55, 0.45, 0.95][(i >> 2) % 4] + Math.sin(t * 3 + i) * 0.05, 1.28 + p * 0.9, table[1] + ((i >> 2) % 2 ? 0.16 : -0.14));
      o.scale.setScalar(Math.sin(p * Math.PI) * (0.7 + (i % 3) * 0.25) + 0.001);
      o.updateMatrix();
      this.bubbles.setMatrixAt(i, o.matrix);
    }
    this.bubbles.instanceMatrix.needsUpdate = true;
    this.notes.forEach((n, i) => {
      const p = (t * 0.28 + i / 4) % 1;
      n.position.set(0.4 + Math.sin(t * 1.6 + i * 2) * 0.35 + p * 0.5, 1.6 + p * 2, 16 + p * 0.5);
      n.scale.setScalar(Math.sin(p * Math.PI) * 1.2 + 0.001);
    });
  }
}
