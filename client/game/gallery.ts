import * as THREE from 'three';
import type { Prop } from '../../shared/map';
import { WORLDS } from '../../shared/maps';
import { EAST_WALL, LEDGE, LOW, PIT, SOUTH_WALL, TOP, UP, WEST_WALL } from '../../shared/maps/gallery';
import { ARCH_SPRING, DOOR_HEIGHT } from '../../shared/maps/plan';
import { exhibition, PORTRAITS, type Painter } from './art';
import { bars, cellDoor } from './jail';
import { Kit } from './kit';
import { BIG_INK, BLOCKS, HIGH, HIGHLIGHTS, MODERN, NEBULA, PATRONS } from './masterpieces';
import { board, INDOORS, lettering, Scenery } from './scenery';

const world = WORLDS.gallery;
const HALF = world.half;
const C = {
  white: '#f3f3f1', trim: '#d6dae2', tile: '#e6e9f2', tileDark: '#dbdfeb', lavender: '#a4a9d3', yellow: '#f2cf12', concrete: '#cfcdc6', brick: '#4b4744',
  red: '#7c1114', gold: '#d9a933', goldDark: '#a87c1f', black: '#1d1b20', night: '#2a2830', charcoal: '#36393f', slate: '#42464d', blue: '#1656c8', lime: '#b7d30c', sky: '#59c4ec', skyDark: '#4fb8e2',
  beige: '#d8c6a4', teal: '#1f9f93', tealLight: '#66cdbd', navy: '#1b2c56', wood: '#8d6e50', woodDark: '#5f4733', brown: '#8a6a55', steel: '#9aa2ae', steelDark: '#5d6880',
  marble: '#ece3d0', marbleDark: '#d2c6ae', stone: '#eceae4', stoneDark: '#cfccc4', bronze: '#86683f', bronzeDark: '#5e4629', purple: '#6a35c9', leaf: '#5e9a4a', leafLight: '#7db554', banana: '#f3cf1e',
};
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];

interface Room { x0: number; z0: number; x1: number; z1: number; y: number; wall: string; floor: string[]; tile: number; ceiling: string; low?: boolean }
const room = (x0: number, z0: number, x1: number, z1: number, y: number, wall: string, floor: string[], tile: number, ceiling: string, low = false): Room => ({ x0, z0, x1, z1, y, wall, floor, tile, ceiling, low });
const DARK = [C.night, '#322f39'];
/** The first one that a point is in counts, so the sunken gallery comes before the balcony around it. */
const ROOMS = {
  pit: room(PIT.x0, PIT.z0, PIT.x1, PIT.z1, 0, C.white, [C.tile, C.tileDark], 1.9, C.white),
  washroom: room(-HALF, -HALF, WEST_WALL, -14, UP, C.beige, [C.teal, C.tealLight, '#2fb3a5', '#17877e', '#93ded0'], 0.62, '#b78f55'),
  hall: room(-18.6, -14, WEST_WALL, -4.5, UP, C.red, [C.charcoal, C.slate], 1.6, '#5c0c0f'),
  passage: room(-HALF, -14, -18.6, -4.5, UP, C.brick, [C.charcoal, C.slate], 1.6, '#262427'),
  bar: room(-HALF, -4.5, WEST_WALL, SOUTH_WALL, UP, C.brick, DARK, 1.4, '#262427'),
  disco: room(-HALF, SOUTH_WALL, LEDGE, HALF, UP, C.brick, DARK, 1.4, '#262427'),
  entrance: room(LEDGE, SOUTH_WALL, EAST_WALL, HALF, 0, C.concrete, [C.tile, C.tileDark], 1.9, '#b5b2aa'),
  storage: room(EAST_WALL, -HALF, HALF, -13, UP, '#dcd6c8', ['#b8b0a0', '#aea694'], 1.5, '#cfc8b8'),
  cell: room(EAST_WALL, -13, HALF, -6.5, 0, C.lime, [C.sky, C.skyDark], 1.5, '#cda978', true),
  security: room(EAST_WALL, -6.5, HALF, 15, 0, C.blue, [C.sky, C.skyDark, C.skyDark, '#eef2f6'], 1.8, '#cda978', true),
  cloakroom: room(EAST_WALL, 15, HALF, HALF, 0, '#e3b9a4', ['#d9d2c4', '#cfc7b7'], 1.5, '#cda978', true),
  balcony: room(WEST_WALL, -HALF, EAST_WALL, SOUTH_WALL, UP, C.white, [C.tile, C.tileDark], 1.9, C.white),
};
const LIST = Object.values(ROOMS);
const roomAt = (x: number, z: number) => LIST.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) ?? ROOMS.balcony;
/** What a wall at (x, z) looks like from the side that (dx, dz) points to. */
function paint(x: number, z: number, dx: number, dz: number): string {
  const r = roomAt(x + dx, z + dz);
  if (dx < 0 && Math.abs(x - EAST_WALL) < 0.5 && z < SOUTH_WALL) return C.lavender;
  if (r === ROOMS.cell && dz <= 0) return C.blue;
  if (r === ROOMS.entrance && dz > 0) return C.brick;
  return r.wall;
}
/** Seen from above, walls stop here, or they would hide the rooms behind them. What is higher comes off with the roof. */
const cutOf = (...rooms: Room[]) => (rooms.every((r) => r.low || r.y === 0) ? LOW + 0.1 : UP + 2.4);
/** Where a wall passes from one room to the next. */
const CUTS_X = [-18.6, WEST_WALL, PIT.x0, LEDGE, EAST_WALL];
const CUTS_Z = [PIT.z0, -14, -13, -6.5, -4.5, PIT.z1, SOUTH_WALL, 15];
const stretches = (from: number, to: number, cuts: number[]): [number, number][] => {
  const at = [from, ...cuts.filter((c) => c > from + 0.05 && c < to - 0.05), to];
  return at.slice(1).map((b, i) => [at[i], b]);
};

interface Kits { k: Kit; glow: Kit; roof: Kit; lights: Kit }

function shell({ k, glow, roof, lights }: Kits) {
  for (const kit of [k, glow, roof, lights]) kit.origin();
  k.box(HALF * 2 + 1.8, 0.5, HALF * 2 + 1.8, '#c4c0b6', 0, -0.52, 0).box(HALF * 2 + 1.4, 1.6, HALF * 2 + 1.4, '#a39d90', 0, -2.1, 0).box(HALF * 2 + 0.6, 1.1, HALF * 2 + 0.6, '#8d8475', 0, -3.2, 0);
  // The upper floors are solid. Nobody gets to see underneath.
  for (const f of world.floors) if (f.from === f.to) k.box(f.w, UP, f.d, C.white, f.x, 0, f.z);
  // Fronts of the balcony, in the colours of what they face.
  k.box(0.06, UP, PIT.z1 - PIT.z0, C.white, PIT.x0 + 0.02, 0, (PIT.z0 + PIT.z1) / 2).box(PIT.x1 - PIT.x0, UP, 0.06, C.white, (PIT.x0 + PIT.x1) / 2, 0, PIT.z0 + 0.02);
  k.box(PIT.x1 - PIT.x0, UP - 0.12, 0.06, C.yellow, (PIT.x0 + PIT.x1) / 2, 0, PIT.z1 - 0.02).box(2.5, UP - 0.12, 0.06, C.yellow, 11.75, 0, -0.62);
  k.box(0.06, UP, HALF - SOUTH_WALL, C.brick, LEDGE + 0.02, 0, (HALF + SOUTH_WALL) / 2);

  for (const r of LIST) {
    const [w, d] = [r.x1 - r.x0, r.z1 - r.z0];
    const [nx, nz] = [Math.round(w / r.tile), Math.round(d / r.tile)];
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const [x, z] = [r.x0 + ((a + 0.5) * w) / nx, r.z0 + ((b + 0.5) * d) / nz];
      // Not on the stairs, and not in mid-air over the gallery.
      if (roomAt(x, z) !== r || Math.abs(world.floorAt(x, z) - r.y) > 0.01) continue;
      const color = r.floor.length > 2 ? r.floor[(a * 7 + b * 11 + ((a * b) % 5)) % r.floor.length] : r.floor[(a + b) % 2];
      k.add(new THREE.PlaneGeometry(w / nx - 0.04, d / nz - 0.04), color, { at: [x, r.y + 0.012, z], rot: FLAT });
    }
    k.add(new THREE.PlaneGeometry(w, d), r === ROOMS.washroom ? '#0f6a63' : new THREE.Color(r.floor[1]).multiplyScalar(0.8), { at: [(r.x0 + r.x1) / 2, r === ROOMS.balcony ? -0.05 : r.y + 0.004, (r.z0 + r.z1) / 2], rot: FLAT });
    if (r !== ROOMS.pit) roof.add(new THREE.PlaneGeometry(w, d), r.ceiling, { at: [(r.x0 + r.x1) / 2, r.low ? LOW : TOP, (r.z0 + r.z1) / 2], rot: [Math.PI / 2, 0, 0] });
  }
  // The landing of the yellow stairs is part of the balcony.
  k.add(new THREE.PlaneGeometry(2.5, 2.6), C.tile, { at: [11.75, UP + 0.012, 0.7], rot: FLAT });

  // Skylights over the gallery, and lamps elsewhere.
  for (const [x, z, w, d] of [[-2.4, -7, 7, 20], [7.4, -7, 7, 20]]) {
    roof.box(w + 0.5, 0.14, d + 0.5, C.trim, x, TOP - 0.14, z);
    lights.box(w, 0.04, d, '#eef9ff', x, TOP - 0.18, z);
    for (let q = -2; q <= 2; q++) roof.box(w, 0.14, 0.16, C.trim, x, TOP - 0.28, z + q * (d / 5));
  }
  for (const [x, z, y, w, d] of [[-13.3, -9.2, TOP, 7, 0.3], [-15, -18, TOP, 8, 0.5], [17.5, -17.6, TOP, 5, 0.5], [17.5, 4, LOW, 0.5, 14], [17.5, -9.7, LOW, 5, 0.4], [17.5, 18.4, LOW, 5, 0.5], [6, 15, TOP, 9, 0.5]]) lights.box(w, 0.06, d, '#fff6e2', x, y - 0.07, z);

  // Outside walls.
  for (const r of LIST) {
    const cut = cutOf(r);
    const top = r.low ? LOW + 0.2 : TOP;
    const slab = (w: number, d: number, x: number, z: number, dx: number, dz: number) => {
      const color = paint(x, z, dx, dz);
      k.box(w, cut, d, color, x, 0, z);
      if (top > cut) roof.box(w, top - cut, d, color, x, cut, z);
      k.box(w + (dz ? 0 : 0.05), 0.22, d + (dx ? 0 : 0.05), new THREE.Color(color).multiplyScalar(0.8), x, r.y, z);
      // Where the saw went through. Inside the wall, unless somebody looks from above.
      k.box(w - 0.02, 0.05, d - 0.02, C.stone, x, cut - 0.044, z);
    };
    if (r.x0 === -HALF) slab(0.5, r.z1 - r.z0 + 0.4, -HALF - 0.25, (r.z0 + r.z1) / 2, 1, 0);
    if (r.x1 === HALF) slab(0.5, r.z1 - r.z0 + 0.4, HALF + 0.25, (r.z0 + r.z1) / 2, -1, 0);
    if (r.z0 === -HALF) slab(r.x1 - r.x0 + 0.4, 0.5, (r.x0 + r.x1) / 2, -HALF - 0.25, 0, 1);
    if (r.z1 === HALF) slab(r.x1 - r.x0 + 0.4, 0.5, (r.x0 + r.x1) / 2, HALF + 0.25, 0, -1);
  }
  // The front doors.
  k.box(5, 3, 0.16, C.steelDark, 7.6, 0, HALF - 0.02);
  for (const x of [6.4, 8.8]) {
    glow.box(2.1, 2.5, 0.2, '#cdeaf4', x, 0.25, HALF - 0.02);
    k.box(0.08, 0.7, 0.34, C.white, 7.6 + Math.sign(x - 7.6) * 0.26, 0.95, HALF - 0.05);
  }
  k.box(4.2, 0.03, 2.2, '#6e2a3c', 7.6, 0.01, HALF - 1.4);
}

function wall({ k, roof }: Kits, p: Prop) {
  const alongX = p.w > p.d;
  const [at, length] = alongX ? [p.x, p.w] : [p.z, p.d];
  const t = Math.min(p.w, p.d) / 2;
  k.origin();
  roof.origin();
  for (const [a, b] of stretches(at - length / 2, at + length / 2, alongX ? CUTS_X : CUTS_Z)) {
    const c = (a + b) / 2;
    const [x, z] = alongX ? [c, p.z] : [p.x, c];
    const sides = [1, -1].map((s) => ({ s, dx: alongX ? 0 : s, dz: alongX ? s : 0 }));
    const cut = cutOf(...sides.map(({ dx, dz }) => roomAt(x + dx, z + dz)));
    for (const { s, dx, dz } of sides) {
      const color = paint(x, z, dx, dz);
      const [w, d] = alongX ? [b - a, t] : [t, b - a];
      const [px, pz] = [x + (dx * t) / 2, z + (dz * t) / 2];
      k.box(w, cut, d, color, px, 0, pz);
      roof.box(w, TOP - cut, d, color, px, cut, pz);
      const base = roomAt(x + dx, z + dz).y;
      k.box(alongX ? w : t + 0.02, 0.22, alongX ? t + 0.02 : d, new THREE.Color(color).multiplyScalar(0.8), px + (alongX ? 0 : s * 0.02), base, pz + (alongX ? s * 0.02 : 0));
    }
    k.box(alongX ? b - a : t * 2 - 0.02, 0.05, alongX ? t * 2 - 0.02 : b - a, C.stone, x, cut - 0.044, z);
  }
}

/** Whatever is over a doorway. All of it comes off with the roof. */
function doorway({ k, roof }: Kits, p: Prop) {
  const alongX = p.turn % 2 === 0;
  const [w, d] = [Math.max(p.w, p.d), Math.min(p.w, p.d)];
  const base = world.floorAt(p.x, p.z);
  const turn = alongX ? 0 : Math.PI / 2;
  roof.origin(p.x, base, p.z, turn);
  k.origin(p.x, base, p.z, turn);
  // Local +z is south for a wall running east, and east for one running north.
  const [front, back] = alongX ? [paint(p.x, p.z, 0, 1), paint(p.x, p.z, 0, -1)] : [paint(p.x, p.z, 1, 0), paint(p.x, p.z, -1, 0)];
  if (p.type === 'lintel') {
    roof.box(w, TOP - base - DOOR_HEIGHT, d / 2, front, 0, DOOR_HEIGHT, d / 4).box(w, TOP - base - DOOR_HEIGHT, d / 2, back, 0, DOOR_HEIGHT, -d / 4);
    const secure = p.x === EAST_WALL && p.z > -6 && p.z < 14;
    const frame = secure ? C.steelDark : p.z > 15 || p.z < -17 ? C.brown : C.black;
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.box(0.12, DOOR_HEIGHT, d + 0.12, frame, x, 0, 0);
    roof.box(w, 0.12, d + 0.12, frame, 0, DOOR_HEIGHT - 0.1, 0);
    return;
  }
  const r = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-r, ARCH_SPRING);
  for (let i = 1; i <= 20; i++) s.lineTo(-Math.cos((i / 20) * Math.PI) * r, ARCH_SPRING + Math.sin((i / 20) * Math.PI) * r);
  s.lineTo(r, TOP - base).lineTo(-r, TOP - base);
  const geo = new THREE.ExtrudeGeometry(s, { depth: d / 2, bevelEnabled: false });
  roof.add(geo, front).add(geo, back, { at: [0, 0, -d / 2] });
}

/** Height of the floor that a railing guards, which is the higher one next to it. */
const guarded = (alongX: boolean, x: number, z: number) => (alongX ? Math.max(world.floorAt(x, z - 0.25), world.floorAt(x, z + 0.25)) : Math.max(world.floorAt(x - 0.25, z), world.floorAt(x + 0.25, z)));
function rail({ k }: Kits, panes: number[], p: Prop) {
  const alongX = p.w > p.d;
  const length = Math.max(p.w, p.d);
  const n = Math.max(1, Math.round(length));
  const dark = p.x < 7.5 && p.z > SOUTH_WALL;
  k.origin();
  const at = (i: number) => {
    const o = -length / 2 + (length * i) / n;
    const [x, z] = alongX ? [p.x + o, p.z] : [p.x, p.z + o];
    // Just inside of the ends, where the floor may be another one.
    const nudge = i === 0 ? 0.02 : i === n ? -0.02 : 0;
    return { x, z, y: guarded(alongX, x + (alongX ? nudge : 0), z + (alongX ? 0 : nudge)) };
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i), at(i + 1)];
    k.rod([a.x, a.y + 1.08, a.z], [b.x, b.y + 1.08, b.z], 0.065, 0.065, 7, dark ? C.black : C.white);
    k.rod([a.x, a.y + 0.06, a.z], [b.x, b.y + 0.06, b.z], 0.05, 0.05, 5, dark ? C.black : C.trim);
    const [lo, hi] = [0.1, 1.03];
    for (const [q, h] of [[a, lo], [b, lo], [b, hi], [a, lo], [b, hi], [a, hi]] as const) panes.push(q.x, q.y + h, q.z);
  }
}
function stairs({ k }: Kits) {
  k.origin();
  for (const f of world.floors) {
    if (f.from === f.to) continue;
    const dark = f.z > SOUTH_WALL;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const y = Math.min(UP, f.from + (f.to - f.from) * t + UP / n / 2);
      const x = f.x - f.w / 2 + t * f.w;
      if (dark) k.box(f.w / n, y, f.d - 0.1, i % 2 ? '#4b4d53' : '#53555b', x, 0, f.z);
      else k.box(f.w / n + 0.06, 0.13, f.d - 0.3, i % 2 ? C.wood : '#96775a', x, y - 0.13, f.z);
    }
    // Stringers, for the ones that are open underneath.
    if (!dark) for (const s of [-1, 1]) k.rod([f.x - f.w / 2, f.from - 0.12, f.z + s * (f.d / 2 - 0.16)], [f.x + f.w / 2, f.to - 0.12, f.z + s * (f.d / 2 - 0.16)], 0.12, 0.12, 4, C.white);
  }
}

/** Somebody large, in stone or otherwise. Joints are given from the feet up. */
function figure(k: Kit, color: string, shade: string, at: Record<'hip' | 'chest' | 'head' | 'kneeL' | 'footL' | 'kneeR' | 'footR' | 'elbowL' | 'handL' | 'elbowR' | 'handR', [number, number, number]>, s: number) {
  const { hip, chest, head } = at;
  const side = (p: [number, number, number], x: number): [number, number, number] => [p[0] + x * s, p[1], p[2]];
  k.ball(0.5 * s, color, ...hip, [1.05, 0.85, 1], 2).ball(0.52 * s, color, (hip[0] + chest[0]) / 2, (hip[1] + chest[1]) / 2, (hip[2] + chest[2]) / 2 + 0.08 * s, [1.05, 1, 1.05], 2).ball(0.46 * s, color, ...chest, [1.12, 0.85, 0.9], 2);
  k.ball(0.3 * s, color, ...head, [0.95, 1.08, 1], 2).rod(chest, head, 0.2 * s, 0.17 * s, 8, color).ball(0.07 * s, shade, head[0], head[1] - 0.02 * s, head[2] + 0.3 * s, 1, 0);
  for (const [knee, foot, x] of [[at.kneeL, at.footL, -0.24], [at.kneeR, at.footR, 0.24]] as const) {
    k.rod(side(hip, x), knee, 0.27 * s, 0.19 * s, 9, color).ball(0.2 * s, color, ...knee, 1, 1).rod(knee, foot, 0.18 * s, 0.12 * s, 8, color).ball(0.17 * s, shade, foot[0], foot[1], foot[2] + 0.08 * s, [0.9, 0.6, 1.5], 1);
  }
  for (const [elbow, hand, x] of [[at.elbowL, at.handL, -0.42], [at.elbowR, at.handR, 0.42]] as const) {
    k.ball(0.2 * s, color, chest[0] + x * s, chest[1] + 0.12 * s, chest[2], 1, 1).rod([chest[0] + x * s, chest[1] + 0.12 * s, chest[2]], elbow, 0.17 * s, 0.12 * s, 8, color).rod(elbow, hand, 0.12 * s, 0.09 * s, 8, color).ball(0.13 * s, color, ...hand, 1, 1);
  }
}

const SOFAS = ['#7d3fc4', '#d9504a', '#2f9a9a', '#e08a3a'];

function draw(kits: Kits, panes: number[], p: Prop, i: number) {
  const { k, glow } = kits;
  if (p.type === 'wall') return wall(kits, p);
  if (p.type === 'lintel' || p.type === 'arch') return doorway(kits, p);
  if (p.type === 'rail') return rail(kits, panes, p);
  const turn = (p.turn * Math.PI) / 2;
  const [w, d] = p.turn % 2 ? [p.d, p.w] : [p.w, p.d];
  const y = world.floorAt(p.x, p.z);
  k.origin(p.x, y, p.z, turn);
  glow.origin(p.x, y, p.z, turn);
  switch (p.type) {
    case 'bench': {
      const r = roomAt(p.x, p.z);
      const color = r === ROOMS.hall ? '#1f5c33' : r === ROOMS.balcony ? '#8b93a3' : r === ROOMS.pit ? SOFAS[i % 4] : C.brown;
      k.box(2.15, 0.2, 0.74, color, 0, 0.28, 0).box(2.05, 0.05, 0.66, new THREE.Color(color).multiplyScalar(1.25), 0, 0.47, 0);
      if (r === ROOMS.pit) k.box(2.15, 0.42, 0.16, color, 0, 0.48, -0.32);
      for (const x of [-0.92, 0.92]) k.box(0.1, 0.28, 0.6, C.steelDark, x, 0, 0);
      break;
    }
    case 'plant':
      k.cyl(0.3, 0.42, 0.6, 9, C.white).cyl(0.44, 0.44, 0.07, 9, C.trim, 0, 0.56, 0);
      for (let q = 0; q < 9; q++) k.add(new THREE.ConeGeometry(0.15, 1.35, 4), q % 2 ? C.leaf : C.leafLight, { at: [Math.cos(q * 0.7) * 0.26, 1.18, Math.sin(q * 0.7) * 0.26], rot: [Math.sin(q * 0.7) * 0.5, 0, -Math.cos(q * 0.7) * 0.5] });
      break;
    case 'tap':
      k.cyl(0.3, 0.2, 0.82, 9, C.steel).cyl(0.22, 0.35, 0.14, 12, '#cfd8d8', 0, 0.82, 0).disc(0.27, 12, '#a6e0df', 0, 0.965, 0).cyl(0.03, 0.03, 0.14, 6, C.gold, 0.14, 0.95, 0.14);
      break;
    case 'rug': {
      k.box(w, 0.03, d, '#c9a53a').box(w - 0.24, 0.036, d - 0.24, '#1d7a66');
      const [nx, nz] = [Math.round(w / 0.8), Math.round(d / 0.8)];
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const [x, z] = [-w / 2 + ((a + 0.5) * w) / nx, -d / 2 + ((b + 0.5) * d) / nz];
        k.add(new THREE.RingGeometry(0.24, 0.32, 4, 1), (a + b) % 2 ? '#e0c25a' : '#8fd0a8', { at: [x, 0.045, z], rot: FLAT });
        k.add(new THREE.CircleGeometry(0.15, 4), ['#2f9a86', '#3f7cac', '#5fb88a'][(a + b * 2) % 3], { at: [x, 0.045, z], rot: [-Math.PI / 2, 0, Math.PI / 4] });
      }
      break;
    }
    case 'partition':
      k.box(w, 3, d, C.white).box(w + 0.06, 0.07, d + 0.06, C.trim, 0, 2.98, 0).box(w + 0.05, 0.12, d + 0.05, C.trim);
      break;
    case 'discus':
      k.cyl(1, 0.98, 0.24, 20, C.marbleDark).cyl(0.86, 0.8, 0.4, 20, C.marble, 0, 0.24, 0).cyl(0.92, 0.92, 0.1, 20, C.marbleDark, 0, 0.64, 0);
      k.origin(p.x, y, p.z, 0.7);
      figure(k, C.marble, C.marbleDark, {
        hip: [0, 1.72, -0.1], chest: [0.12, 2.36, 0.34], head: [0.18, 2.86, 0.66], kneeL: [-0.3, 1.24, 0.3], footL: [-0.34, 0.78, -0.2], kneeR: [0.34, 1.2, 0.26], footR: [0.3, 0.78, 0.1],
        elbowL: [-0.36, 1.86, 0.7], handL: [-0.1, 1.42, 0.6], elbowR: [0.9, 2.86, -0.1], handR: [1.16, 3.24, -0.5],
      }, 0.95);
      k.cyl(0.3, 0.3, 0.08, 16, C.marbleDark, 1.24, 3.26, -0.56, [0.5, 0, 0.9]).cyl(0.5, 0.56, 0.34, 12, C.marbleDark, 0, 1.38, -0.08);
      break;
    case 'bronze':
      k.box(1.5, 0.5, 1.5, C.stoneDark).box(1.3, 0.1, 1.3, C.stone, 0, 0.5, 0);
      figure(k, C.bronze, C.bronzeDark, {
        hip: [0, 1.62, 0], chest: [0, 2.24, 0.04], head: [0, 2.78, 0.08], kneeL: [-0.26, 1.14, 0.14], footL: [-0.28, 0.66, 0], kneeR: [0.26, 1.14, 0.1], footR: [0.3, 0.66, 0.06],
        elbowL: [-0.72, 1.9, 0.12], handL: [-0.62, 1.66, 0.46], elbowR: [0.76, 1.96, 0.1], handR: [0.8, 1.76, 0.5],
      }, 0.9);
      k.cyl(0.6, 0.6, 0.1, 18, C.bronzeDark, -0.62, 1.62, 0.6, [Math.PI / 2, 0, 0]).cyl(0.46, 0.46, 0.13, 18, C.bronze, -0.62, 1.6, 0.62, [Math.PI / 2, 0, 0]);
      k.cyl(0.035, 0.035, 2.9, 6, C.bronzeDark, 0.8, 0.62, 0.52).add(new THREE.ConeGeometry(0.09, 0.34, 6), C.gold, { at: [0.8, 3.66, 0.52] });
      k.cyl(0.32, 0.27, 0.26, 10, C.bronzeDark, 0, 2.86, 0.06).box(0.09, 0.3, 0.72, C.bronzeDark, 0, 3.04, -0.04).cyl(0.5, 0.56, 0.4, 12, C.bronzeDark, 0, 1.2, 0);
      break;
    case 'marble':
      // Having a sit-down.
      k.ball(1.05, C.stone, 0, 0.3, 0, [1, 0.5, 1], 1).ball(0.7, C.stoneDark, 0.3, 0.6, -0.3, [1, 0.7, 1], 1).ball(0.55, C.stone, -0.4, 0.62, -0.1, [1, 0.8, 1], 1);
      k.origin(p.x, y, p.z, -0.5);
      figure(k, '#f6f4ee', C.stoneDark, {
        hip: [0, 1.06, 0], chest: [0.04, 1.78, 0.02], head: [0.06, 2.34, 0.08], kneeL: [-0.36, 1.06, 0.76], footL: [-0.4, 0.4, 0.8], kneeR: [0.4, 1.2, 0.72], footR: [0.6, 0.46, 0.94],
        elbowL: [-0.72, 1.3, 0.16], handL: [-0.42, 1.12, 0.66], elbowR: [0.72, 1.5, 0.4], handR: [0.3, 2, 0.46],
      }, 0.95);
      break;
    case 'giant':
      // The two of them are shiny, and added later.
      k.cyl(1.25, 1.25, 0.16, 24, C.charcoal).cyl(1.1, 1.05, 0.3, 24, C.white, 0, 0.16, 0);
      break;
    case 'urinals':
      k.box(w, 1.5, 0.12, '#c9b68f', 0, 0, -0.18);
      for (const x of [-2.4, -0.8, 0.8, 2.4]) {
        // Local x runs the other way round.
        k.box(0.46, 0.66, 0.3, '#ffffff', x, 0.5, 0.02).box(0.4, 0.2, 0.44, '#ffffff', x, 0.42, 0.1).box(0.28, 0.4, 0.04, '#dfe6ea', x, 0.66, 0.18).cyl(0.03, 0.03, 0.26, 6, C.steel, x, 1.16, 0.02);
      }
      for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) k.box(0.07, 1.62, 0.74, C.navy, x, 0.28, 0.16);
      break;
    case 'stalls':
      k.box(w, 2.3, d, '#cbb68c').box(w + 0.04, 0.08, d + 0.04, C.woodDark, 0, 2.3, 0);
      for (let q = 0; q < 5; q++) k.box(0.96, 1.95, 0.06, q === 3 ? '#7a5b46' : C.brown, -w / 2 + 0.68 + q * 1.31, 0.18, d / 2 + 0.02).ball(0.05, C.gold, -w / 2 + 1.02 + q * 1.31, 1.05, d / 2 + 0.08, 1, 0);
      break;
    case 'sinks':
      k.box(w, 0.8, d, C.navy).box(w + 0.06, 0.09, d + 0.06, C.white, 0, 0.8, 0);
      for (const x of [-1.2, 0, 1.2]) k.disc(0.26, 14, '#9fd3dc', x, 0.896, 0.04).cyl(0.03, 0.03, 0.26, 6, C.steel, x, 0.88, -0.24).box(0.05, 0.05, 0.2, C.steel, x, 1.12, -0.16);
      k.box(w, 1.1, 0.05, '#bfe0ea', 0, 1.3, -d / 2 + 0.03).box(w + 0.1, 0.06, 0.08, C.steel, 0, 2.4, -d / 2 + 0.04).box(w + 0.1, 0.06, 0.08, C.steel, 0, 1.26, -d / 2 + 0.04);
      break;
    case 'discoBar': {
      k.box(w, 1.02, d - 0.3, C.black, 0, 0, 0.1).box(w + 0.1, 0.09, d - 0.1, '#35323b', 0, 1.02, 0.12);
      glow.box(w - 0.2, 0.05, 0.04, '#ffb52e', 0, 0.86, d / 2 - 0.03).box(w - 0.2, 0.05, 0.04, '#ffb52e', 0, 0.14, d / 2 - 0.03);
      k.box(w, 1.7, 0.1, '#4a3a2e', 0, 1.2, -d / 2 + 0.02);
      for (let q = 0; q < 15; q++) k.cyl(0.07, 0.05, 0.34, 7, ['#5fb88a', '#e4553a', '#ffb52e', '#7a5be0', '#35c0c8'][q % 5], -w / 2 + 0.4 + q * 0.44, 1.5 + (q % 2) * 0.6, -d / 2 + 0.16);
      for (const v of [1.46, 2.06]) k.box(w, 0.05, 0.24, C.wood, 0, v, -d / 2 + 0.12);
      for (const x of [-2.4, -0.6, 1.4, 2.8]) k.box(0.62, 0.05, 0.36, C.white, x, 1.11, 0.14).box(0.12, 0.1, 0.24, '#7fd04a', x - 0.16, 1.16, 0.14).box(0.12, 0.1, 0.24, '#7fd04a', x + 0.12, 1.16, 0.14);
      break;
    }
    case 'bananaChair': {
      const slot = world.slots.find((s) => s.kind === 'banana' && s.px === p.x && s.pz === p.z)!;
      k.origin(p.x, y, p.z, Math.PI / 2 - slot.h);
      k.cyl(0.34, 0.3, 0.12, 14, C.white).cyl(0.1, 0.12, 0.24, 8, C.white, 0, 0.12, 0);
      const bend = [[0.62, 0.62], [0.34, 0.42], [0, 0.4], [-0.32, 0.6], [-0.5, 0.98], [-0.52, 1.4], [-0.42, 1.66]];
      bend.slice(1).forEach(([z1, y1], q) => {
        const [z0, y0] = bend[q];
        const r = [0.2, 0.36, 0.4, 0.38, 0.3, 0.12][q];
        k.rod([0, y0, z0], [0, y1, z1], q ? [0.2, 0.36, 0.4, 0.38, 0.3][q - 1] : 0.07, r, 5, q % 2 ? C.banana : '#e6bf14');
      });
      k.ball(0.09, C.woodDark, 0, 0.64, 0.64, 1, 0).ball(0.08, C.woodDark, 0, 1.7, -0.4, 1, 0);
      break;
    }
    case 'speaker':
      k.origin(p.x, y, p.z, Math.atan2(-11.5 - p.x, 13.6 - p.z));
      k.box(0.8, 1.95, 0.7, '#2c2a33');
      for (const [v, r] of [[0.5, 0.3], [1.15, 0.26], [1.62, 0.13]]) k.cyl(r, r, 0.06, 14, C.steelDark, 0, v - 0.03, 0.36, [Math.PI / 2, 0, 0]).cyl(r * 0.45, r * 0.45, 0.1, 10, C.banana, 0, v - 0.05, 0.37, [Math.PI / 2, 0, 0]);
      break;
    case 'ticketDesk':
      k.box(w, 1, d, C.lavender).box(w + 0.14, 0.09, d + 0.14, C.white, 0, 1, 0).box(w - 0.3, 0.5, 0.04, C.white, 0, 0.25, d / 2);
      k.box(0.5, 0.36, 0.06, C.black, -0.9, 1.16, -0.1, [-0.15, 0, 0]).box(0.4, 0.05, 0.3, C.white, 0.2, 1.09, 0.1).cyl(0.14, 0.14, 0.12, 10, C.gold, 0.95, 1.09, 0.1);
      break;
    case 'guestbook':
      k.cyl(0.3, 0.26, 0.06, 10, C.gold).cyl(0.05, 0.05, 0.95, 7, C.gold, 0, 0.06, 0).box(0.66, 0.05, 0.5, C.woodDark, 0, 0.98, 0, [0.35, 0, 0]);
      for (const s of [-1, 1]) k.box(0.28, 0.05, 0.4, C.white, s * 0.145, 1.03, 0, [0.35, 0, s * -0.1]);
      break;
    case 'donationBox':
      k.cyl(0.4, 0.36, 0.5, 4, C.white, 0, 0, 0, [0, Math.PI / 4, 0]).box(0.6, 0.06, 0.6, C.gold, 0, 1.2, 0).box(0.22, 0.02, 0.05, C.black, 0, 1.262, 0);
      for (const x of [-0.26, 0.26]) for (const z of [-0.26, 0.26]) k.box(0.04, 0.72, 0.04, C.steel, x, 0.5, z);
      for (let q = 0; q < 20; q++) k.cyl(0.07, 0.07, 0.02, 8, q % 4 ? C.gold : C.steel, Math.sin(q * 2.4) * 0.17, 0.51 + q * 0.011, Math.cos(q * 1.7) * 0.17, [Math.sin(q) * 0.4, 0, Math.cos(q) * 0.4]);
      break;
    case 'lockers':
      k.box(w, 1.95, d, '#7c879a');
      for (let q = 0; q < 14; q++) {
        const x = -w / 2 + 0.25 + q * 0.5;
        k.box(0.45, 1.8, 0.05, q % 2 ? '#93a0b6' : '#8794aa', x, 0.09, d / 2 + 0.01).box(0.04, 0.12, 0.05, C.white, x + 0.14, 1, d / 2 + 0.04);
        for (let v = 0; v < 3; v++) k.box(0.24, 0.025, 0.03, '#5f6b80', x, 1.5 + v * 0.08, d / 2 + 0.035);
      }
      break;
    case 'bars':
      bars(k, w, d, { base: C.steel, trim: '#c3cad6', metal: '#b9c1ce' });
      // The gate faces south.
      k.origin(p.x, y, p.z, Math.PI);
      glow.origin(p.x, y, p.z, Math.PI);
      cellDoor(k, glow, { frame: C.steelDark, leaf: '#8b95a8', metal: C.black, knob: C.gold });
      break;
    case 'cabinet':
      k.box(w, 1.5, d, '#28324a');
      for (let q = 0; q < 4; q++) for (let v = 0; v < 4; v++) k.box(w / 4 - 0.06, 0.32, 0.05, '#36425f', -w / 2 + ((q + 0.5) * w) / 4, 0.06 + v * 0.36, d / 2 + 0.01).box(0.16, 0.04, 0.05, C.steel, -w / 2 + ((q + 0.5) * w) / 4, 0.24 + v * 0.36, d / 2 + 0.05);
      break;
    case 'monitors':
      k.box(w, 0.08, d, '#dfe4ec', 0, 0.76, 0).box(w - 0.2, 0.76, 0.1, C.steelDark, 0, 0, -0.3);
      for (let q = 0; q < 4; q++) {
        const x = -w / 2 + 0.64 + q * 1.24;
        k.box(1.1, 0.7, 0.08, C.black, x, 1, -0.3).box(0.1, 0.2, 0.08, C.black, x, 0.84, -0.3);
        glow.box(1, 0.6, 0.03, ['#8fe8c0', '#8fc8f0', '#c8f08f', '#f0d88f'][q], x, 1.05, -0.25);
      }
      for (const x of [-1.6, 0, 1.6]) k.cyl(0.25, 0.25, 0.07, 10, C.navy, x, 0.42, 1.2).cyl(0.05, 0.05, 0.42, 6, C.black, x, 0, 1.2).box(0.44, 0.4, 0.07, C.navy, x, 0.56, 1.42);
      break;
    case 'crate':
      k.box(w, 1.05, d, '#b98d55').box(w - 0.2, 0.04, d - 0.2, '#3a2a1c', 0, 1.03, 0);
      for (const s of [-1, 1]) {
        k.box(w + 0.04, 0.14, 0.05, '#9a7140', 0, 0.06, (s * d) / 2).box(w + 0.04, 0.14, 0.05, '#9a7140', 0, 0.88, (s * d) / 2).box(0.05, 0.14, d + 0.04, '#9a7140', (s * w) / 2, 0.88, 0).box(0.05, 0.14, d + 0.04, '#9a7140', (s * w) / 2, 0.06, 0);
        k.box(1.2, 0.12, 0.05, '#9a7140', 0, 0.48, (s * d) / 2, [0, 0, 0.6]);
      }
      k.box(w + 0.1, 0.08, d * 0.7, '#a87c46', 0.1, 1.06, -0.36, [0.3, 0.2, 0]).ball(0.24, [C.marble, C.gold, C.purple][i % 3], 0, 1.05, 0.22, [1, 1.1, 1], 1);
      break;
  }
}

interface Hung { x: number; y: number; z: number; turn: number; w: number; h: number; paint: Painter; gilt?: boolean }

export class GalleryScenery extends Scenery {
  private readonly tiles: THREE.InstancedMesh;
  private readonly ball: THREE.Mesh;
  private readonly hands: THREE.Mesh[] = [];
  private readonly tint = new THREE.Color();
  private beat = -1;

  constructor(scene: THREE.Scene) {
    super(scene, world, [[-13, -9.5, UP + 3.4], [6, -7], [6, 15], [-12, 1.5, UP + 3.4]], INDOORS);
    const kits: Kits = { k: new Kit(), glow: new Kit(), roof: new Kit(), lights: new Kit() };
    const { k, glow, roof, lights } = kits;
    shell(kits);
    stairs(kits);
    const panes: number[] = [];
    world.props.forEach((p, i) => draw(kits, panes, p, i));
    this.glassFronts(kits);
    this.hang(k, roof);
    this.build(k, glow, roof, lights);
    this.signs();

    const glass = new THREE.BufferGeometry();
    glass.setAttribute('position', new THREE.Float32BufferAttribute(panes, 3));
    glass.computeVertexNormals();
    this.group.add(new THREE.Mesh(glass, new THREE.MeshPhongMaterial({ color: '#a8dcec', transparent: true, opacity: 0.3, shininess: 120, specular: '#ffffff', depthWrite: false, side: THREE.DoubleSide })));
    this.giants();

    // Little black tiles that catch the light.
    const floor = world.props.find((p) => p.type === 'discoFloor')!;
    const [nx, nz] = [Math.round(floor.w / 0.3), Math.round(floor.d / 0.3)];
    this.tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.265, 0.03, 0.265), new THREE.MeshBasicMaterial(), nx * nz);
    const at = new THREE.Matrix4();
    for (let i = 0; i < nx * nz; i++) {
      this.tiles.setMatrixAt(i, at.makeTranslation(floor.x - floor.w / 2 + ((i % nx) + 0.5) * (floor.w / nx), UP + 0.02, floor.z - floor.d / 2 + (Math.floor(i / nx) + 0.5) * (floor.d / nz)));
      this.tiles.setColorAt(i, this.tint.set(C.black));
    }
    this.group.add(this.tiles);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.7, 18, 12), new THREE.MeshPhongMaterial({ color: '#d5dbe6', flatShading: true, shininess: 140, specular: '#ffffff', emissive: '#565b70' }));
    this.ball.position.set(floor.x, TOP - 1, floor.z);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6), new THREE.MeshBasicMaterial({ color: C.black }));
    string.position.set(floor.x, TOP - 0.25, floor.z);
    this.overhead(this.ball, string);

    // Clocks show how much of the round is left.
    const dial = new Kit().cyl(0.6, 0.6, 0.08, 24, C.black).cyl(0.52, 0.52, 0.12, 24, '#ffffff');
    for (let i = 0; i < 12; i++) dial.box(0.05, 0.13, i % 3 ? 0.08 : 0.15, C.black, Math.sin((i * Math.PI) / 6) * 0.42, 0, Math.cos((i * Math.PI) / 6) * 0.42, [0, (i * Math.PI) / 6, 0]);
    const geo = dial.build().rotateX(Math.PI / 2);
    for (const [x, y, z, turn] of [[-5.4, 6.5, SOUTH_WALL - 0.26, Math.PI], [7.6, 4.4, HALF - 0.06, Math.PI], [0.2, 6.6, -HALF + 0.06, 0]]) {
      const clock = new THREE.Group();
      clock.position.set(x, y, z);
      clock.rotation.y = turn;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.04).translate(0, 0.17, 0), new THREE.MeshBasicMaterial({ color: '#c33d25' }));
      hand.position.z = 0.14;
      clock.add(new THREE.Mesh(geo, this.plain), hand);
      this.hands.push(hand);
      this.overhead(clock);
    }
  }

  /** Two shiny people, one standing on the other. The upper one has seen better days. */
  private giants() {
    const { x, z } = world.props.find((p) => p.type === 'giant')!;
    const k = new Kit().origin(x, 0.46, z, 0.9);
    figure(k, C.purple, '#8a5ae0', {
      hip: [0, 1.5, 0], chest: [0, 2.5, 0], head: [0, 3.2, 0.1], kneeL: [-0.36, 0.8, 0.12], footL: [-0.42, 0.14, 0], kneeR: [0.36, 0.8, 0.12], footR: [0.42, 0.14, 0],
      elbowL: [-1.2, 2.7, 0.1], handL: [-1.8, 2.5, 0.2], elbowR: [1.2, 2.7, 0.1], handR: [1.8, 2.95, 0.2],
    }, 1.35);
    // Head down, legs in the air.
    figure(k, C.purple, '#8a5ae0', {
      hip: [0.1, 5.1, 0], chest: [0, 4.3, 0], head: [0, 3.75, 0.05], kneeL: [-0.5, 5.8, 0.3], footL: [-0.9, 6.3, -0.1], kneeR: [0.6, 5.7, 0.1], footR: [0.8, 6.4, 0.3],
      elbowL: [-0.9, 3.9, 0.2], handL: [-0.62, 3.3, 0.4], elbowR: [0.9, 3.9, 0.2], handR: [0.62, 3.3, 0.4],
    }, 1.15);
    // Cracks, or lightning.
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4;
      const y = 0.9 + ((i * 0.37) % 4.4);
      const r = 0.62 - Math.abs(((y - 0.9) % 2.7) - 1.3) * 0.12;
      k.rod([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a + 0.5) * r, y + 0.34, Math.sin(a + 0.5) * r], 0.014, 0.014, 3, '#c9a8ff');
    }
    const both = new THREE.Mesh(k.build(), new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 90, specular: '#d8c0ff', emissive: '#1d0a4a' }));
    both.castShadow = true;
    this.group.add(both);
  }

  /** The glazed fronts of security, on either side of its doors. */
  private glassFronts({ k, glow }: Kits) {
    for (const p of world.props) {
      if (p.type !== 'lintel' || p.x !== EAST_WALL || p.z < -6 || p.z > 14) continue;
      for (const s of [-1, 1]) {
        const z = p.z + s * (p.d / 2 + 0.75);
        if (z < -4.9) continue;
        for (const x of [EAST_WALL - 0.22, EAST_WALL + 0.22]) {
          k.origin(x, 0, z);
          glow.origin(x, 0, z);
          k.box(0.06, DOOR_HEIGHT, 1.42, C.steelDark);
          for (const y of [0.12, 1.36]) glow.box(0.09, 1.12, 1.22, '#7fd0ee', 0, y, 0);
        }
      }
    }
  }

  /** Everything in a frame: what people come to look at, and what hangs out of reach above it. */
  private hang(k: Kit, roof: Kit) {
    const counts = { modern: 0, masters: 0, portrait: 0 };
    const hung: Hung[] = world.props.filter((p) => p.type === 'picture').map((p) => {
      const w = p.turn % 2 ? p.d : p.w;
      const near = world.slots.filter((s) => s.kind in counts).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      const kind = near.kind as keyof typeof counts;
      const n = counts[kind]++;
      const floor = world.floorAt(p.x + (p.turn % 2 ? 2 - p.turn : 0), p.z + (p.turn % 2 ? 0 : 1 - p.turn));
      if (kind === 'masters') {
        const wide = w > 2.6;
        return { x: p.x, z: p.z, turn: p.turn, y: floor + 2, w, h: wide ? w * 0.6 : w * 1.24, paint: wide ? HIGHLIGHTS[5] : PORTRAITS[n % PORTRAITS.length], gilt: true };
      }
      if (kind === 'portrait') return { x: p.x, z: p.z, turn: p.turn, y: floor + 2.1, w, h: w * 1.22, paint: PATRONS[n % PATRONS.length] };
      // In the order of the map: seven with a place of their own, then the partitions and the lower gallery.
      const small = n >= HIGHLIGHTS.length && w < 2.6;
      const h = [4.1, 2.3, 3, 2.8, 2.7, 1.9, 2.2][n] ?? (w >= 2.6 ? 1.7 : w > 1.5 ? 2.1 : 1.7);
      return { x: p.x, z: p.z, turn: p.turn, y: floor + (n === 0 ? 2.15 : small ? 1.62 : 1.95), w, h, paint: HIGHLIGHTS[n] ?? (w >= 2.6 ? BLOCKS : MODERN[(n - HIGHLIGHTS.length) % MODERN.length]), gilt: n === 1 };
    });
    const extra: Hung[] = [
      // High on the lavender wall, for those on the balcony.
      ...[[-15, 5.4, 1.7, 2.3], [-12.6, 4.6, 1.5, 1.8], [-9.6, 5.5, 1.6, 2.3], [-6.8, 5.2, 1.7, 2.2], [-3.8, 5, 1.6, 2.1], [-1.4, 5.6, 1.5, 1.2]].map(([z, y, w, h], i) => ({ x: EAST_WALL - 0.25, y, z, turn: 3, w, h, paint: HIGH[i] })),
      { x: EAST_WALL - 0.25, y: 1.9, z: -0.9, turn: 3, w: 1.5, h: 1.9, paint: HIGH[6] },
      // On the yellow wall, and the one by the stairs.
      { x: 0.8, y: 1.75, z: PIT.z1 - 0.1, turn: 2, w: 2.6, h: 1.7, paint: BIG_INK },
      { x: 9.4, y: 1.8, z: PIT.z0 + 0.1, turn: 0, w: 1.9, h: 2.5, paint: NEBULA },
      { x: 12, y: 1.7, z: PIT.z0 + 0.1, turn: 0, w: 1.4, h: 1.8, paint: MODERN[5] },
      { x: PIT.x0 + 0.1, y: 1.7, z: -6.6, turn: 1, w: 1.5, h: 2, paint: MODERN[2] },
      // The patrons would like to be seen from the disco.
      ...[[8.6, 5.3, 1.9, 2.2], [11.4, 5.7, 2.2, 2.6], [14.2, 5.4, 2, 2.4], [17, 5.6, 2.2, 2.7], [20, 5.2, 1.9, 2.2]].map(([z, y, w, h], i) => ({ x: EAST_WALL - 0.25, y, z, turn: 3, w, h, paint: PATRONS[(i + 2) % PATRONS.length] })),
      { x: 2.2, y: 5.1, z: HALF - 0.05, turn: 2, w: 2, h: 2.4, paint: PATRONS[5] },
    ];
    const all = [...hung, ...extra];
    const { map, frames } = exhibition(all, 8);
    const material = new THREE.MeshBasicMaterial({ map, color: '#efece8' });
    const [low, high] = [0, 1].map(() => ({ pos: [] as number[], uv: [] as number[] }));
    all.forEach(({ x, y, z, turn: q, w, h, gilt }, i) => {
      const turn = (q * Math.PI) / 2;
      const up = i >= hung.length && y > 3;
      const kit = up ? roof : k;
      kit.origin(x, y - h / 2, z, turn);
      const t = gilt ? 0.13 : 0.09;
      kit.box(w + t * 2, h + t * 2, 0.08, gilt ? C.gold : C.black, 0, -t, 0);
      if (gilt) kit.box(w + 0.07, h + 0.07, 0.1, C.goldDark, 0, -0.035, 0);
      const f = frames[i];
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const to = up ? high : low;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        const v = (a - 0.5) * w;
        to.pos.push(x + v * c + 0.065 * s, y + (b - 0.5) * h, z - v * s + 0.065 * c);
        to.uv.push(a ? f.u1 : f.u0, b ? f.v1 : f.v0);
      }
    });
    for (const part of [low, high]) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv, 2));
      const mesh = new THREE.Mesh(geo, material);
      if (part === high) this.overhead(mesh);
      else this.group.add(mesh);
    }
  }

  private signs() {
    const put = (text: string, color: string, x: number, y: number, z: number, turn: number, w: number) => {
      const h = w / 5;
      const m = board(lettering(text, null, color, 1000, 200, Math.min(150, 1500 / text.length)), w, h);
      m.position.set(x, y, z);
      m.rotation.y = turn;
      this.overhead(m);
    };
    const [E, W, N] = [Math.PI / 2, -Math.PI / 2, Math.PI];
    const over = UP + DOOR_HEIGHT + 0.42;
    put('RENAISSANCE HALL', '#8a2a18', WEST_WALL + 0.24, TOP - 0.46, -9.2, E, 4.6);
    put('WASHROOMS', C.steelDark, WEST_WALL + 0.24, over, -19.4, E, 2.8);
    put('STORAGE', '#6f7690', EAST_WALL - 0.24, over, -19.3, W, 2.8);
    put('DISCO', C.black, -2.3, over, SOUTH_WALL - 0.24, N, 2.6);
    put('SECURITY', '#5a6180', EAST_WALL - 0.24, DOOR_HEIGHT + 0.4, -3.4, W, 2.9);
    put('SECURITY', '#4a4b50', EAST_WALL - 0.24, DOOR_HEIGHT + 0.46, 11.8, W, 3.6);
    put('CLOAKROOM', '#4a4b50', EAST_WALL - 0.24, DOOR_HEIGHT + 0.4, 18.5, W, 3);
    put('RENAISSANCE HALL', C.gold, -18.84, TOP - 0.46, -9.2, W, 3.8);
    // What it says over the cell.
    const plate = board(lettering('SUSPECTS', '#0f3a1c', '#7dff8a', 512, 128, 84), 1.8, 0.45);
    plate.position.set(17.5, 2.6, -12.7);
    this.group.add(plate);
    const desk = board(lettering('TICKETS', C.white, '#5a6180', 512, 110, 72), 2.2, 0.47);
    desk.position.set(4, 0.52, 18.85);
    desk.rotation.y = N;
    this.group.add(desk);
  }

  animate(t: number, left: number) {
    for (const h of this.hands) h.rotation.z = left * Math.PI * 2;
    this.ball.rotation.y = t * 0.6;
    // The whole floor drifts from one colour to the next, and sparkles.
    const beat = Math.floor(t * 4);
    if (beat === this.beat) return;
    this.beat = beat;
    const hue = 0.6 + Math.sin(t * 0.5) * 0.2;
    for (let i = 0; i < this.tiles.count; i++) {
      const spark = Math.abs(Math.sin(i * 12.9898 + Math.floor((beat + i) / 5) * 78.233) * 43758.5453) % 1;
      this.tiles.setColorAt(i, this.tint.setHSL(hue + spark * 0.05, 0.3, spark < 0.5 ? 0.015 : 0.04 + (spark - 0.5) * 0.5));
    }
    this.tiles.instanceColor!.needsUpdate = true;
  }
}
