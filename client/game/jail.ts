import type { Kit } from './kit';

/** A row of bars on a low wall, along the longer side. */
export function bars(k: Kit, w: number, d: number, look: { base: string; trim: string; metal: string }) {
  const long = Math.max(w, d);
  const alongX = w >= d;
  k.box(w, 0.42, d, look.base).box(w + 0.06, 0.07, d + 0.06, look.trim, 0, 0.42, 0);
  for (const y of [1.72, 2.9]) k.box(alongX ? long : 0.12, 0.1, alongX ? 0.12 : long, look.metal, 0, y, 0);
  const n = Math.round(long / 0.42);
  for (let q = 0; q <= n; q++) {
    const o = -long / 2 + (long * q) / n;
    k.cyl(0.035, 0.035, 2.46, 5, look.metal, alongX ? o : 0, 0.46, alongX ? 0 : o);
  }
}

/** The door in the middle of the bars, seen from outside, which is local -z. */
export function cellDoor(k: Kit, glow: Kit, look: { frame: string; leaf: string; metal: string; knob: string }) {
  k.box(2, 2.05, 0.2, look.frame, 0, 0, -0.06).box(1.7, 1.86, 0.26, look.leaf, 0, 0, -0.08);
  glow.box(0.9, 0.42, 0.3, '#ffd98a', 0, 1.25, -0.08);
  for (const x of [-0.27, 0, 0.27]) k.box(0.05, 0.44, 0.34, look.metal, x, 1.24, -0.08);
  k.ball(0.08, look.knob, -0.62, 0.92, -0.25);
}
