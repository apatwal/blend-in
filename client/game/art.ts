import * as THREE from 'three';

/*
 * The collection. Every picture is painted here, from a fixed seed, so that friends in
 * different places can talk about the same duck.
 */
export type G = CanvasRenderingContext2D;
export type Rand = (a: number, b: number) => number;
export type Painter = (g: G, w: number, h: number, r: Rand) => void;

function seeded(seed: number): Rand {
  let s = seed * 7919 + 13;
  return (a, b) => {
    s = (s * 16807) % 2147483647;
    return a + ((s - 1) / 2147483646) * (b - a);
  };
}
export const TAU = Math.PI * 2;
export const INK = '#2a1f28';
export const LOUD = ['#e4553a', '#ffb52e', '#1f8a7d', '#ee8fa5', '#3f6fb5', '#6b4168', '#f7ecd4', '#8cc0d6', '#7db554'];
const fill = (g: G, c: string, draw: () => void) => {
  g.fillStyle = c;
  g.beginPath();
  draw();
  g.fill();
};
export const oval = (g: G, c: string, x: number, y: number, rx: number, ry: number, turn = 0) => fill(g, c, () => g.ellipse(x, y, rx, ry, turn, 0, TAU));
export const poly = (g: G, c: string, ...p: number[]) => fill(g, c, () => { for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); });
export const pick = (r: Rand, list: string[]) => list[Math.floor(r(0, list.length - 0.001))];

/** Visible brushwork over whatever is there. */
export function brush(g: G, w: number, h: number, r: Rand, n = 420) {
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const [x, y, a, l] = [r(0, w), r(0, h), r(-0.6, 0.6), r(8, 34)];
    g.strokeStyle = r(0, 1) < 0.5 ? 'rgba(255,245,220,.075)' : 'rgba(40,20,45,.07)';
    g.lineWidth = r(2, 7);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
}

interface Sitter { back: [string, string]; coat: string; skin?: string; extra: (g: G, u: number) => void; bald?: boolean; eyes?: boolean }
/** Somebody important, looking straight at you. Units: the head is one across. */
const sitter = ({ back, coat, skin = '#e9b48c', extra, bald, eyes = true }: Sitter): Painter => (g, w, h, r) => {
  const wash = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h / 2, h * 0.75);
  wash.addColorStop(0, back[0]);
  wash.addColorStop(1, back[1]);
  g.fillStyle = wash;
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h * 0.44);
  const u = w * 0.36;
  oval(g, coat, 0, u * 1.75, u * 1.22, u * 1.1);
  oval(g, skin, 0, u * 0.62, u * 0.26, u * 0.4);
  if (!bald) oval(g, '#4a2f25', 0, -u * 0.12, u * 0.6, u * 0.62);
  oval(g, skin, 0, 0, u * 0.52, u * 0.6);
  if (eyes) {
    for (const s of [-1, 1]) {
      oval(g, '#fffdf5', s * u * 0.2, -u * 0.05, u * 0.1, u * 0.075);
      oval(g, INK, s * u * 0.2, -u * 0.045, u * 0.045, u * 0.055);
      g.strokeStyle = '#4a2f25';
      g.lineWidth = u * 0.04;
      g.beginPath();
      g.arc(s * u * 0.2, u * 0.02, u * 0.17, -2.3, -0.85);
      g.stroke();
    }
    oval(g, 'rgba(180,80,60,.55)', 0, u * 0.12, u * 0.075, u * 0.1);
    g.strokeStyle = '#8f3b35';
    g.lineWidth = u * 0.045;
    g.beginPath();
    g.arc(0, u * 0.2, u * 0.16, 0.5, Math.PI - 0.5);
    g.stroke();
  }
  extra(g, u);
  g.restore();
  brush(g, w, h, r);
};

export const PORTRAITS: Painter[] = [
  // The Duke
  sitter({
    back: ['#5d7f6a', '#1f3a34'], coat: '#7a2f22',
    extra: (g, u) => {
      for (let i = -3; i <= 3; i++) oval(g, '#fffdf5', i * u * 0.14, u * 0.78 + Math.abs(i) * -u * 0.02, u * 0.13, u * 0.16);
      oval(g, '#2b2024', 0, -u * 0.56, u * 0.62, u * 0.2);
      oval(g, '#e4553a', u * 0.42, -u * 0.86, u * 0.12, u * 0.4, 0.5);
    },
  }),
  // A duck of some standing
  (g, w, h, r) => {
    g.fillStyle = '#3f5f86';
    g.fillRect(0, 0, w, h);
    oval(g, '#27405f', w / 2, h, w * 0.6, h * 0.4);
    const u = w * 0.36;
    g.save();
    g.translate(w / 2, h * 0.46);
    oval(g, '#2b2024', 0, u * 1.8, u * 1.1, u * 1.1);
    poly(g, '#fffdf5', -u * 0.3, u * 0.75, u * 0.3, u * 0.75, 0, u * 1.6);
    oval(g, '#fff1cf', 0, 0, u * 0.5, u * 0.62);
    oval(g, '#fff1cf', 0, u * 0.6, u * 0.28, u * 0.4);
    oval(g, '#ff9b38', 0, u * 0.18, u * 0.36, u * 0.14);
    oval(g, '#d9771f', 0, u * 0.21, u * 0.3, u * 0.04);
    for (const s of [-1, 1]) {
      oval(g, INK, s * u * 0.24, -u * 0.16, u * 0.06, u * 0.07);
      oval(g, '#fff', s * u * 0.22, -u * 0.18, u * 0.02, u * 0.02);
      poly(g, '#d2402c', 0, u * 0.86, s * u * 0.26, u * 0.74, s * u * 0.26, u);
    }
    oval(g, '#1f1a22', 0, -u * 0.52, u * 0.62, u * 0.1);
    g.fillRect(-u * 0.36, -u * 1.15, u * 0.72, u * 0.62);
    g.fillStyle = '#d2402c';
    g.fillRect(-u * 0.36, -u * 0.7, u * 0.72, u * 0.12);
    g.restore();
    brush(g, w, h, r);
  },
  // Lady with a scarf
  sitter({
    back: ['#e8c37a', '#a9632f'], coat: '#2f7f7a',
    extra: (g, u) => {
      g.strokeStyle = '#3f6fb5';
      g.lineWidth = u * 0.3;
      g.beginPath();
      g.arc(0, 0, u * 0.62, Math.PI * 0.86, Math.PI * 2.14);
      g.stroke();
      poly(g, '#ffcf5e', u * 0.46, u * 0.1, u * 0.92, u * 0.9, u * 0.6, u * 1);
      oval(g, '#fffdf5', -u * 0.5, u * 0.42, u * 0.075, u * 0.09);
    },
  }),
  // The back of somebody's head
  sitter({
    back: ['#c9b8d8', '#6f5a86'], coat: '#3d4a5e', eyes: false,
    extra: (g, u) => {
      oval(g, '#6b4329', 0, -u * 0.04, u * 0.6, u * 0.66);
      for (let i = -4; i <= 4; i++) oval(g, i % 2 ? '#5b3822' : '#7a4d31', i * u * 0.12, u * 0.02, u * 0.05, u * 0.56, i * 0.05);
      for (const s of [-1, 1]) oval(g, '#e9b48c', s * u * 0.6, u * 0.04, u * 0.09, u * 0.15);
    },
  }),
  // The Inspector
  sitter({
    back: ['#d99a6c', '#5d2f35'], coat: '#5d4a44',
    extra: (g, u) => {
      oval(g, '#4a3a36', 0, -u * 0.42, u * 0.95, u * 0.16);
      oval(g, '#5d4a44', 0, -u * 0.66, u * 0.5, u * 0.36);
      g.fillStyle = '#d2402c';
      g.fillRect(-u * 0.49, -u * 0.6, u * 0.98, u * 0.13);
      for (const s of [-1, 1]) oval(g, '#4a2f25', s * u * 0.17, u * 0.21, u * 0.2, u * 0.075, s * 0.3);
      g.strokeStyle = '#d9b35a';
      g.lineWidth = u * 0.06;
      g.beginPath();
      g.arc(u * 0.2, -u * 0.04, u * 0.21, 0, TAU);
      g.stroke();
    },
  }),
  // A cat who was told to sit still
  (g, w, h, r) => {
    g.fillStyle = '#b9483a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 12; j++) oval(g, '#a63d31', (i + (j % 2) / 2) * w * 0.13, j * h * 0.09, w * 0.03, w * 0.045);
    const u = w * 0.36;
    g.save();
    g.translate(w / 2, h * 0.48);
    oval(g, '#e89a4a', 0, u * 1.5, u * 0.92, u * 1.1);
    oval(g, '#fff1dc', 0, u * 1.4, u * 0.4, u * 0.7);
    for (const s of [-1, 1]) {
      poly(g, '#e89a4a', s * u * 0.58, -u * 0.1, s * u * 0.56, -u * 0.98, s * u * 0.08, -u * 0.5);
      poly(g, '#f6b7a9', s * u * 0.48, -u * 0.34, s * u * 0.48, -u * 0.78, s * u * 0.2, -u * 0.5);
    }
    oval(g, '#e89a4a', 0, 0, u * 0.68, u * 0.58);
    for (const i of [-1, 0, 1]) poly(g, '#b96a28', i * u * 0.18 - u * 0.05, -u * 0.55, i * u * 0.18 + u * 0.05, -u * 0.55, i * u * 0.13, -u * 0.26);
    oval(g, '#fff1dc', 0, u * 0.26, u * 0.32, u * 0.22);
    for (const s of [-1, 1]) {
      oval(g, '#cfe07a', s * u * 0.27, -u * 0.04, u * 0.13, u * 0.12);
      oval(g, INK, s * u * 0.25, -u * 0.04, u * 0.035, u * 0.11);
      g.strokeStyle = '#fffdf5';
      g.lineWidth = u * 0.018;
      for (const a of [-0.15, 0.05, 0.25]) {
        g.beginPath();
        g.moveTo(s * u * 0.24, u * 0.22);
        g.lineTo(s * u * 0.95, u * (0.14 + a));
        g.stroke();
      }
    }
    poly(g, '#d9604a', -u * 0.07, u * 0.12, u * 0.07, u * 0.12, 0, u * 0.21);
    for (let i = -4; i <= 4; i++) oval(g, '#fffdf5', i * u * 0.13, u * 0.66, u * 0.1, u * 0.14);
    g.restore();
    brush(g, w, h, r);
  },
  // Man with an unfortunate moustache
  sitter({
    back: ['#9fc4c0', '#38665f'], coat: '#2b2b3a', bald: true,
    extra: (g, u) => {
      for (const s of [-1, 1]) {
        g.strokeStyle = '#3a2a22';
        g.lineWidth = u * 0.1;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(0, u * 0.24);
        g.bezierCurveTo(s * u * 0.4, u * 0.36, s * u * 0.8, u * 0.3, s * u * 0.74, -u * 0.12);
        g.stroke();
        poly(g, '#fffdf5', 0, u * 0.8, s * u * 0.36, u * 0.7, s * u * 0.2, u * 1.1);
      }
      oval(g, '#d2402c', 0, u * 0.92, u * 0.08, u * 0.08);
    },
  }),
  // The same face, twice, from two sides
  (g, w, h, r) => {
    g.fillStyle = '#efe2c4';
    g.fillRect(0, 0, w, h);
    const u = w * 0.36;
    g.save();
    g.translate(w / 2, h * 0.46);
    poly(g, '#6b4168', -u * 1.3, u * 2.2, -u * 0.5, u * 0.7, 0, u * 0.9, 0, u * 2.4);
    poly(g, '#1f8a7d', u * 1.3, u * 2.2, u * 0.5, u * 0.7, 0, u * 0.9, 0, u * 2.4);
    poly(g, '#ee8fa5', 0, -u * 0.8, -u * 0.62, -u * 0.5, -u * 0.55, u * 0.4, 0, u * 0.95);
    poly(g, '#ffb52e', 0, -u * 0.8, u * 0.62, -u * 0.6, u * 0.5, u * 0.5, 0, u * 0.95);
    poly(g, '#3f6fb5', 0, -u * 0.8, u * 0.62, -u * 0.6, u * 0.44, -u * 1.05, -u * 0.3, -u * 1.02);
    poly(g, '#e4553a', 0, -u * 0.12, u * 0.26, u * 0.24, 0, u * 0.3);
    oval(g, '#fffdf5', -u * 0.28, -u * 0.12, u * 0.17, u * 0.1, 0.2);
    oval(g, INK, -u * 0.24, -u * 0.12, u * 0.07, u * 0.09);
    oval(g, '#fffdf5', u * 0.26, -u * 0.3, u * 0.1, u * 0.18, 0.1);
    oval(g, INK, u * 0.26, -u * 0.26, u * 0.06, u * 0.08);
    poly(g, '#7a2f22', -u * 0.26, u * 0.5, u * 0.3, u * 0.42, u * 0.05, u * 0.62);
    g.strokeStyle = INK;
    g.lineWidth = u * 0.035;
    g.beginPath();
    g.moveTo(0, -u * 0.8);
    g.lineTo(0, u * 0.95);
    g.stroke();
    g.restore();
    brush(g, w, h, r, 200);
  },
  // Gentleman who has seen the price of the cake
  sitter({
    back: ['#d7cfc0', '#7d7466'], coat: '#7fae4c', skin: '#cf9270',
    extra: (g, u) => {
      for (const s of [-1, 1]) {
        oval(g, '#fffdf5', s * u * 0.21, -u * 0.06, u * 0.16, u * 0.18);
        oval(g, INK, s * u * 0.21, -u * 0.06, u * 0.05, u * 0.06);
      }
      oval(g, '#5b1d2a', 0, u * 0.36, u * 0.12, u * 0.17);
      oval(g, '#e98ba0', 0, -u * 0.58, u * 0.52, u * 0.2, -0.12);
      oval(g, '#e98ba0', u * 0.06, -u * 0.8, u * 0.06, u * 0.1);
    },
  }),
  // Triplets, but there was only room for the hats
  (g, w, h, r) => {
    g.fillStyle = '#2f4a4a';
    g.fillRect(0, 0, w, h);
    [['#e4553a', 0.26, 0.5], ['#ffb52e', 0.72, 0.56], ['#8cc0d6', 0.5, 0.72]].forEach(([c, x, y]) => {
      const [px, py, u] = [w * (x as number), h * (y as number), w * 0.2];
      oval(g, '#e9b48c', px, py + u * 0.6, u * 0.72, u * 0.84);
      for (const s of [-1, 1]) oval(g, INK, px + s * u * 0.26, py + u * 0.66, u * 0.07, u * 0.09);
      oval(g, c as string, px, py, u * 1.15, u * 0.26);
      fill(g, c as string, () => g.arc(px, py, u * 0.8, Math.PI, 0));
      g.fillStyle = '#fff3d9';
      g.fillRect(px - u * 0.8, py - u * 0.26, u * 1.6, u * 0.2);
    });
    brush(g, w, h, r);
  },
];

export const ABSTRACTS: Painter[] = [
  // Rainbow that gave up
  (g, w, h, r) => {
    g.fillStyle = '#f7ecd4';
    g.fillRect(0, 0, w, h);
    ['#e4553a', '#ffb52e', '#ee8fa5', '#8cc0d6', '#1f8a7d', '#6b4168'].forEach((c, i) => {
      g.strokeStyle = c;
      g.lineWidth = h * 0.085;
      g.beginPath();
      g.arc(w * 0.36, h * 0.98, h * (0.86 - i * 0.12), Math.PI * 0.98, Math.PI * (1.98 - i * 0.09));
      g.stroke();
    });
    oval(g, '#ffb52e', w * 0.86, h * 0.2, h * 0.1, h * 0.1);
    brush(g, w, h, r, 160);
  },
  // Rectangles having a meeting
  (g, w, h, r) => {
    g.fillStyle = INK;
    g.fillRect(0, 0, w, h);
    const split = (x: number, y: number, a: number, b: number, n: number) => {
      if (n === 0 || (n < 3 && r(0, 1) < 0.2)) {
        g.fillStyle = pick(r, LOUD);
        g.fillRect(x + 4, y + 4, a - 8, b - 8);
        return;
      }
      const t = r(0.3, 0.7);
      if (a > b) { split(x, y, a * t, b, n - 1); split(x + a * t, y, a * (1 - t), b, n - 1); } else { split(x, y, a, b * t, n - 1); split(x, y + b * t, a, b * (1 - t), n - 1); }
    };
    split(0, 0, w, h, 5);
  },
  // One dot. It cost four million
  (g, w, h) => {
    g.fillStyle = '#fffaf0';
    g.fillRect(0, 0, w, h);
    oval(g, '#d2402c', w * 0.64, h * 0.6, h * 0.075, h * 0.075);
  },
  // Untitled (Spaghetti)
  (g, w, h, r) => {
    g.fillStyle = '#1f3a5f';
    g.fillRect(0, 0, w, h);
    for (const c of ['#ffb52e', '#f7ecd4', '#ee8fa5']) {
      g.strokeStyle = c;
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.beginPath();
      let [x, y] = [r(0, w), r(0, h)];
      g.moveTo(x, y);
      for (let i = 0; i < 16; i++) {
        const [nx, ny] = [r(0.05, 0.95) * w, r(0.05, 0.95) * h];
        g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
        [x, y] = [nx, ny];
      }
      g.stroke();
    }
    oval(g, '#8a3b22', w * 0.5, h * 0.48, h * 0.07, h * 0.07);
  },
  // Bullseyes
  (g, w, h, r) => {
    const n = w > h * 1.2 ? 4 : 3;
    const s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j * s < h; j++) {
      g.fillStyle = pick(r, LOUD);
      g.fillRect(i * s, j * s, s + 1, s + 1);
      for (let q = 4; q > 0; q--) oval(g, pick(r, LOUD), (i + 0.5) * s, (j + 0.5) * s, (s * q) / 9, (s * q) / 9);
    }
    brush(g, w, h, r, 260);
  },
  // The sea, probably
  (g, w, h, r) => {
    ['#f6c177', '#ee9a6c', '#d96c5f', '#8d5a86', '#4b5f9a', '#2f7f9a', '#1f5f7a'].forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 6) g.lineTo(x, h * (i / 7) + Math.sin(x / (w * 0.09) + i * 1.7) * h * 0.018 * i);
      g.lineTo(w, h);
      g.fill();
    });
    oval(g, '#fff3d9', w * 0.7, h * 0.2, h * 0.09, h * 0.09);
    brush(g, w, h, r, 500);
  },
  // Confetti, Tuesday
  (g, w, h, r) => {
    g.fillStyle = '#ee8fa5';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      g.save();
      g.translate(r(0, w), r(0, h));
      g.rotate(r(0, TAU));
      const s = r(8, 26);
      if (i % 3) poly(g, pick(r, LOUD), -s, s, s, s, 0, -s);
      else oval(g, pick(r, LOUD), 0, 0, s * 0.7, s * 0.7);
      g.restore();
    }
  },
  // Stairs for nobody
  (g, w, h) => {
    g.fillStyle = '#ffcf5e';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = ['#6b4168', '#8a5a88', '#aa78a8'][i % 3];
      g.fillRect((i * w) / 9, h - ((i + 1) * h) / 10, w - (i * w) / 9, h / 10 + 1);
    }
    oval(g, '#e4553a', w * 0.24, h * 0.28, h * 0.14, h * 0.14);
  },
  // Everybody is looking at you
  (g, w, h, r) => {
    g.fillStyle = '#1f5f57';
    g.fillRect(0, 0, w, h);
    const s = h / 5;
    for (let j = 0; j < 5; j++) for (let i = 0; i * s < w + s; i++) {
      const [x, y] = [(i + (j % 2) / 2) * s, (j + 0.5) * s];
      oval(g, '#fffdf5', x, y, s * 0.42, s * 0.26);
      oval(g, pick(r, ['#3f6fb5', '#7a4a26', '#5f8a4a']), x, y, s * 0.17, s * 0.17);
      oval(g, INK, x, y, s * 0.08, s * 0.08);
    }
  },
  // Stripes with an opinion
  (g, w, h, r) => {
    let x = -h;
    while (x < w) {
      const t = r(10, 46);
      poly(g, pick(r, LOUD), x, 0, x + t, 0, x + t + h * 0.6, h, x + h * 0.6, h);
      x += t;
    }
    oval(g, '#f7ecd4', w / 2, h / 2, h * 0.24, h * 0.24);
    oval(g, INK, w / 2, h / 2, h * 0.1, h * 0.1);
  },
  // Blobs, reclining
  (g, w, h, r) => {
    g.fillStyle = '#e6ddf2';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      const [x, y, s] = [r(0.1, 0.9) * w, r(0.15, 0.9) * h, r(0.1, 0.24) * h];
      fill(g, LOUD[i % LOUD.length], () => {
        for (let a = 0; a < TAU; a += 0.1) {
          const q = s * (1 + Math.sin(a * 3 + i) * 0.2 + Math.sin(a * 2 - i) * 0.16);
          g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8);
        }
      });
    }
    brush(g, w, h, r, 200);
  },
  // Triangle, triangle, triangle
  (g, w, h, r) => {
    const s = h / 5;
    for (let j = 0; j < 6; j++) for (let i = -1; i * s < w + s; i++) {
      const [x, y] = [i * s, j * s];
      poly(g, pick(r, LOUD), x, y, x + s, y, x, y + s);
      poly(g, pick(r, LOUD), x + s, y, x + s, y + s, x, y + s);
    }
  },
];

const CELL = 480;
const COLUMNS = 5;

/** One texture with all the pictures on it, and where to find each one. */
export function collection(works: { kind: 'portrait' | 'abstract'; w: number; h: number }[]) {
  const counts = { portrait: 0, abstract: 0 };
  return exhibition(works.map(({ kind, w, h }) => {
    const set = kind === 'portrait' ? PORTRAITS : ABSTRACTS;
    return { paint: set[counts[kind]++ % set.length], w, h };
  }), COLUMNS);
}
/** The same for pictures picked by hand. */
export function exhibition(works: { paint: Painter; w: number; h: number }[], columns: number) {
  const c = document.createElement('canvas');
  c.width = CELL * columns;
  c.height = CELL * Math.ceil(works.length / columns);
  const g = c.getContext('2d')!;
  const frames = works.map(({ paint, w, h }, i) => {
    const scale = CELL / Math.max(w, h);
    const [pw, ph] = [w * scale, h * scale];
    const [x, y] = [(i % columns) * CELL, Math.floor(i / columns) * CELL];
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, pw, ph);
    g.clip();
    paint(g, pw, ph, seeded(i + 1));
    g.restore();
    // A hair inside the edge, so neighbours do not bleed in.
    return { u0: (x + 2) / c.width, u1: (x + pw - 2) / c.width, v0: 1 - (y + ph - 2) / c.height, v1: 1 - (y + 2) / c.height };
  });
  return { map: texture(c), frames };
}

/** The giant mural: a crowd in which everybody looks the same. Nearly everybody. */
export function mural(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 520;
  const g = c.getContext('2d')!;
  const r = seeded(77);
  ['#2b2b5a', '#54408a', '#8a4f9a', '#d0607f', '#f08a5c', '#ffc05e'].forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect(0, (i * 520) / 6, 1600, 520 / 6 + 1);
  });
  oval(g, '#fff0c0', 1180, 170, 88, 88);
  const rows = [{ y: 330, s: 0.62, c: ['#3a2f66', '#4a3a78'] }, { y: 400, s: 0.82, c: ['#1f6f7a', '#2f8a8a'] }, { y: 490, s: 1.08, c: ['#e4684a', '#ee7d58'] }];
  rows.forEach(({ y, s, c: coats }, row) => {
    const gap = 108 * s;
    for (let x = -20 + row * 34, i = 0; x < 1640; x += gap, i++) {
      const odd = row === 2 && i === 9;
      const u = 46 * s;
      const jump = odd ? 58 : r(-4, 4);
      const [px, py] = [x, y - jump];
      oval(g, odd ? '#ffe14d' : coats[i % 2], px, py + u * 1.9, u * 0.98, u * 1.5);
      if (odd) for (const q of [-1, 1]) oval(g, '#ffe14d', px + q * u * 1.25, py - u * 0.1, u * 0.24, u * 0.95, q * 0.5);
      oval(g, '#f1bd92', px, py, u * 0.72, u * 0.78);
      for (const q of [-1, 1]) {
        if (odd) oval(g, '#fff', px + q * u * 0.3, py + u * 0.02, u * 0.27, u * 0.3);
        oval(g, INK, px + q * u * (odd ? 0.24 : 0.26), py + u * (odd ? 0.08 : 0.04), u * 0.08, u * 0.1);
      }
      if (odd) {
        oval(g, '#5b1d2a', px, py + u * 0.48, u * 0.26, u * 0.18);
        oval(g, '#ff5f7a', px, py + u * 0.66, u * 0.15, u * 0.2);
      }
      oval(g, odd ? '#e4553a' : '#2f3f5c', px, py - u * 0.46, u * 0.98, u * 0.2);
      fill(g, odd ? '#e4553a' : '#2f3f5c', () => g.arc(px, py - u * 0.46, u * 0.66, Math.PI, 0));
    }
  });
  brush(g, 1600, 520, r, 1200);
  return texture(c);
}

function texture(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
