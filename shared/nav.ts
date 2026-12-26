import type { Point, World } from './world';

const CELL = 0.5;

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

/** Walkable cells of one map and routes across them. */
export class Nav {
  private readonly n: number;
  private readonly open: Uint8Array;
  private readonly reachable: number[] = [];
  private readonly gCost: Float32Array;
  private readonly parent: Int32Array;

  constructor(private readonly world: World) {
    const n = (this.n = Math.round((world.half * 2) / CELL));
    this.open = new Uint8Array(n * n);
    this.gCost = new Float32Array(n * n);
    this.parent = new Int32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.open[j * n + i] = world.isFree(this.toWorld(i), this.toWorld(j), 0.42) ? 1 : 0;

    // Keep only the area connected to the start, so nobody is ever sent somewhere unreachable.
    const seen = new Uint8Array(n * n);
    const queue = [this.nearestOpen(world.start.x, world.start.z)];
    seen[queue[0]] = 1;
    while (queue.length) {
      const c = queue.pop()!;
      this.reachable.push(c);
      for (const d of [1, -1, n, -n]) {
        const m = c + d;
        if (m >= 0 && m < n * n && this.open[m] && !seen[m] && Math.abs((m % n) - (c % n)) <= 1) {
          seen[m] = 1;
          queue.push(m);
        }
      }
    }
    this.open.set(seen);
  }

  private toWorld(i: number) {
    return -this.world.half + (i + 0.5) * CELL;
  }
  private toCell(v: number) {
    return Math.max(0, Math.min(this.n - 1, Math.floor((v + this.world.half) / CELL)));
  }

  private nearestOpen(x: number, z: number): number {
    const ci = this.toCell(x);
    const cj = this.toCell(z);
    let best = -1;
    let bestD = Infinity;
    for (let r = 0; r < this.n && best < 0; r++) {
      for (let j = Math.max(0, cj - r); j <= Math.min(this.n - 1, cj + r); j++) {
        for (let i = Math.max(0, ci - r); i <= Math.min(this.n - 1, ci + r); i++) {
          if (!this.open[j * this.n + i]) continue;
          const d = (this.toWorld(i) - x) ** 2 + (this.toWorld(j) - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = j * this.n + i;
          }
        }
      }
    }
    return best;
  }

  randomPoint(): Point {
    const c = this.reachable[Math.floor(Math.random() * this.reachable.length)];
    return { x: this.toWorld(c % this.n), z: this.toWorld(Math.floor(c / this.n)) };
  }

  /** Where a route from here would start. */
  nearest(x: number, z: number): Point {
    const c = this.nearestOpen(x, z);
    return { x: this.toWorld(c % this.n), z: this.toWorld(Math.floor(c / this.n)) };
  }

  isReachable(x: number, z: number): boolean {
    const c = this.nearestOpen(x, z);
    return Math.hypot(this.toWorld(c % this.n) - x, this.toWorld(Math.floor(c / this.n)) - z) < 0.75;
  }

  private canStep(i: number, j: number, di: number, dj: number) {
    const a = i + di;
    const b = j + dj;
    if (a < 0 || b < 0 || a >= this.n || b >= this.n || !this.open[b * this.n + a]) return false;
    // No squeezing diagonally past corners.
    return !(di && dj) || (this.open[j * this.n + a] === 1 && this.open[b * this.n + i] === 1);
  }

  private lineClear(i: number, j: number, di: number, dj: number, n: number): boolean {
    for (; n > 0; n--) {
      if (!this.canStep(i, j, di, dj)) return false;
      i += di;
      j += dj;
    }
    return true;
  }

  /** Joins two cells with at most two straight 45°-aligned legs, or null if blocked. */
  private twoLegs(from: number, to: number): number[] | null {
    const i = from % this.n;
    const j = Math.floor(from / this.n);
    const dx = (to % this.n) - i;
    const dz = Math.floor(to / this.n) - j;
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
      if (this.lineClear(i, j, ax, az, an) && this.lineClear(mi, mj, bx, bz, bn)) return an && bn ? [mj * this.n + mi, to] : [to];
    }
    return null;
  }

  /**
   * Finds a route made of long straight legs in the eight directions a keyboard can produce.
   * That matters: a smooth any-angle route would instantly mark its walker as an NPC.
   */
  findPath(fromX: number, fromZ: number, toX: number, toZ: number): Point[] {
    const start = this.nearestOpen(fromX, fromZ);
    const goal = this.nearestOpen(toX, toZ);
    this.gCost.fill(Infinity);
    heapKeys.length = heapVals.length = 0;
    this.gCost[start] = 0;
    this.parent[start] = -1;
    push(0, start);
    const gi = goal % this.n;
    const gj = Math.floor(goal / this.n);
    while (heapKeys.length) {
      const c = pop();
      if (c === goal) break;
      const i = c % this.n;
      const j = Math.floor(c / this.n);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if ((!di && !dj) || !this.canStep(i, j, di, dj)) continue;
          const n = c + dj * this.n + di;
          const g = this.gCost[c] + (di && dj ? Math.SQRT2 : 1);
          if (g < this.gCost[n] - 1e-4) {
            this.gCost[n] = g;
            this.parent[n] = c;
            const ax = Math.abs(i + di - gi);
            const az = Math.abs(j + dj - gj);
            push(g + Math.max(ax, az) + (Math.SQRT2 - 1) * Math.min(ax, az), n);
          }
        }
      }
    }
    if (this.gCost[goal] === Infinity) return [];
    const cells: number[] = [];
    for (let c = goal; c !== -1; c = this.parent[c]) cells.push(c);
    cells.reverse();
    // Replace the staircase with the longest legs that fit.
    const out: number[] = [];
    for (let k = 0; k < cells.length - 1; ) {
      let next = cells.length - 1;
      let legs: number[] | null = null;
      while (next > k + 1 && !(legs = this.twoLegs(cells[k], cells[next]))) next = k + Math.max(1, (next - k) >> 1);
      out.push(...(legs ?? [cells[next]]));
      k = next;
    }
    return out.map((c) => ({ x: this.toWorld(c % this.n), z: this.toWorld(Math.floor(c / this.n)) }));
  }
}
