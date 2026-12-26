import { HALF, isFree } from './map';

const CELL = 0.5;
const N = Math.round((HALF * 2) / CELL);
export interface Point { x: number; z: number }

const toWorld = (i: number) => -HALF + (i + 0.5) * CELL;
const toCell = (v: number) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL)));

const open = new Uint8Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) open[j * N + i] = isFree(toWorld(i), toWorld(j), 0.42) ? 1 : 0;

// Keep only the area connected to the plaza, so nobody is ever sent somewhere unreachable.
const reachable: number[] = [];
{
  const seen = new Uint8Array(N * N);
  const start = nearestOpen(0, 5);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const c = queue.pop()!;
    reachable.push(c);
    for (const d of [1, -1, N, -N]) {
      const n = c + d;
      if (n >= 0 && n < N * N && open[n] && !seen[n] && Math.abs((n % N) - (c % N)) <= 1) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  open.set(seen);
}

function nearestOpen(x: number, z: number): number {
  const ci = toCell(x);
  const cj = toCell(z);
  let best = -1;
  let bestD = Infinity;
  for (let r = 0; r < N && best < 0; r++) {
    for (let j = Math.max(0, cj - r); j <= Math.min(N - 1, cj + r); j++) {
      for (let i = Math.max(0, ci - r); i <= Math.min(N - 1, ci + r); i++) {
        if (!open[j * N + i]) continue;
        const d = (toWorld(i) - x) ** 2 + (toWorld(j) - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j * N + i;
        }
      }
    }
  }
  return best;
}

export function randomPoint(): Point {
  const c = reachable[Math.floor(Math.random() * reachable.length)];
  return { x: toWorld(c % N), z: toWorld(Math.floor(c / N)) };
}

export function isReachable(x: number, z: number): boolean {
  const c = nearestOpen(x, z);
  return Math.hypot(toWorld(c % N) - x, toWorld(Math.floor(c / N)) - z) < 0.75;
}

const gCost = new Float32Array(N * N);
const parent = new Int32Array(N * N);
const heapKeys: number[] = [];
const heapVals: number[] = [];
function push(key: number, val: number) {
  let i = heapKeys.length;
  heapKeys.push(key);
  heapVals.push(val);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heapKeys[p] <= key) break;
    heapKeys[i] = heapKeys[p];
    heapVals[i] = heapVals[p];
    i = p;
  }
  heapKeys[i] = key;
  heapVals[i] = val;
}
function pop(): number {
  const top = heapVals[0];
  const key = heapKeys.pop()!;
  const val = heapVals.pop()!;
  const n = heapKeys.length;
  if (n) {
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && heapKeys[c + 1] < heapKeys[c]) c++;
      if (heapKeys[c] >= key) break;
      heapKeys[i] = heapKeys[c];
      heapVals[i] = heapVals[c];
      i = c;
    }
    heapKeys[i] = key;
    heapVals[i] = val;
  }
  return top;
}

const canStep = (i: number, j: number, di: number, dj: number) => {
  const a = i + di;
  const b = j + dj;
  if (a < 0 || b < 0 || a >= N || b >= N || !open[b * N + a]) return false;
  // No squeezing diagonally past corners.
  return !(di && dj) || (open[j * N + a] === 1 && open[b * N + i] === 1);
};

function lineClear(i: number, j: number, di: number, dj: number, n: number): boolean {
  for (; n > 0; n--) {
    if (!canStep(i, j, di, dj)) return false;
    i += di;
    j += dj;
  }
  return true;
}

/** Joins two cells with at most two straight 45°-aligned legs, or null if blocked. */
function twoLegs(from: number, to: number): number[] | null {
  const i = from % N;
  const j = Math.floor(from / N);
  const dx = (to % N) - i;
  const dz = Math.floor(to / N) - j;
  const sx = Math.sign(dx);
  const sz = Math.sign(dz);
  const diag = Math.min(Math.abs(dx), Math.abs(dz));
  const flat = Math.max(Math.abs(dx), Math.abs(dz)) - diag;
  const fx = Math.abs(dx) > Math.abs(dz) ? sx : 0;
  const fz = Math.abs(dz) > Math.abs(dx) ? sz : 0;
  const tries: [number, number, number, number, number, number][] = [
    [sx, sz, diag, fx, fz, flat],
    [fx, fz, flat, sx, sz, diag],
  ];
  if (Math.random() < 0.5) tries.reverse();
  for (const [ax, az, an, bx, bz, bn] of tries) {
    const mi = i + ax * an;
    const mj = j + az * an;
    if (lineClear(i, j, ax, az, an) && lineClear(mi, mj, bx, bz, bn)) return an && bn ? [mj * N + mi, to] : [to];
  }
  return null;
}

/**
 * Finds a route made of long straight legs in the eight directions a keyboard can produce.
 * That matters: a smooth any-angle route would instantly mark its walker as an NPC.
 */
export function findPath(fromX: number, fromZ: number, toX: number, toZ: number): Point[] {
  const start = nearestOpen(fromX, fromZ);
  const goal = nearestOpen(toX, toZ);
  gCost.fill(Infinity);
  heapKeys.length = heapVals.length = 0;
  gCost[start] = 0;
  parent[start] = -1;
  push(0, start);
  const gi = goal % N;
  const gj = Math.floor(goal / N);
  while (heapKeys.length) {
    const c = pop();
    if (c === goal) break;
    const i = c % N;
    const j = Math.floor(c / N);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || !canStep(i, j, di, dj)) continue;
        const n = c + dj * N + di;
        const g = gCost[c] + (di && dj ? Math.SQRT2 : 1);
        if (g < gCost[n] - 1e-4) {
          gCost[n] = g;
          parent[n] = c;
          const ax = Math.abs(i + di - gi);
          const az = Math.abs(j + dj - gj);
          push(g + Math.max(ax, az) + (Math.SQRT2 - 1) * Math.min(ax, az), n);
        }
      }
    }
  }
  if (gCost[goal] === Infinity) return [];
  const cells: number[] = [];
  for (let c = goal; c !== -1; c = parent[c]) cells.push(c);
  cells.reverse();
  // Replace the staircase with the longest legs that fit.
  const out: number[] = [];
  for (let k = 0; k < cells.length - 1; ) {
    let next = cells.length - 1;
    let legs: number[] | null = null;
    while (next > k + 1 && !(legs = twoLegs(cells[k], cells[next]))) next = k + Math.max(1, (next - k) >> 1);
    out.push(...(legs ?? [cells[next]]));
    k = next;
  }
  return out.map((c) => ({ x: toWorld(c % N), z: toWorld(Math.floor(c / N)) }));
}
