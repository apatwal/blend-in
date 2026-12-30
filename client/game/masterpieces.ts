import { ABSTRACTS, brush, INK, LOUD, oval, pick, poly, TAU, type G, type Painter, type Rand } from './art';

/*
 * What hangs in the Grand Gallery. Everybody in it has seen something they did not expect.
 */
interface Face { back: string; skin: string; hair: string; coat: string; line?: string; eyes?: [string, string] }

/** A round head with enormous eyes, from the shoulders up. Returns the size of the head for whoever adds to it. */
function head(g: G, w: number, h: number, { back, skin, hair, coat, line = INK, eyes = ['#fffdf5', '#4a2f25'] }: Face, extra: (g: G, u: number) => void = () => {}) {
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  const u = Math.min(w * 0.4, h * 0.33);
  g.save();
  g.translate(w / 2, h * 0.46);
  oval(g, coat, 0, u * 2.1, u * 1.5, u * 1.25);
  oval(g, skin, 0, u * 0.8, u * 0.46, u * 0.4);
  oval(g, hair, 0, -u * 0.3, u * 0.82, u * 0.78);
  oval(g, skin, 0, u * 0.08, u * 0.78, u * 0.84);
  oval(g, hair, 0, -u * 0.68, u * 0.66, u * 0.26);
  for (const s of [-1, 1]) {
    oval(g, skin, s * u * 0.78, u * 0.06, u * 0.12, u * 0.19);
    oval(g, eyes[0], s * u * 0.29, -u * 0.08, u * 0.25, u * 0.3);
    oval(g, eyes[1], s * u * 0.26, -u * 0.05, u * 0.14, u * 0.17);
    oval(g, INK, s * u * 0.26, -u * 0.05, u * 0.08, u * 0.1);
    oval(g, '#fff', s * u * 0.26 - u * 0.05, -u * 0.12, u * 0.035, u * 0.045);
    g.strokeStyle = line;
    g.lineWidth = u * 0.05;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(s * u * 0.3, u * 0.02, u * 0.46, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45);
    g.stroke();
  }
  oval(g, 'rgba(170, 80, 60, .45)', 0, u * 0.28, u * 0.11, u * 0.09);
  g.strokeStyle = line;
  g.beginPath();
  g.arc(0, u * 0.72, u * 0.2, Math.PI + 0.5, -0.5);
  g.stroke();
  extra(g, u);
  g.restore();
}
const suit = (tie: string) => (g: G, u: number) => {
  poly(g, '#fffdf5', -u * 0.42, u * 0.98, u * 0.42, u * 0.98, 0, u * 2);
  poly(g, tie, -u * 0.1, u * 1.06, u * 0.1, u * 1.06, u * 0.16, u * 1.9, 0, u * 2.1, -u * 0.16, u * 1.9);
};
const blot = (g: G, w: number, h: number, r: Rand, colors: string[], n: number, size: number) => {
  for (let i = 0; i < n; i++) oval(g, pick(r, colors), r(0, w), r(0, h), r(0.3, 1) * size, r(0.2, 0.8) * size, r(0, 3));
};

/** Nine people having their lunch on a girder, a long way up. */
const skyline: Painter = (g, w, h, r) => {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#e8b8a4');
  sky.addColorStop(0.5, '#a9c6dc');
  sky.addColorStop(1, '#3f7fae');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  for (let row = 0; row < 3; row++) {
    for (let x = -10; x < w; ) {
      const [bw, bh] = [r(0.05, 0.12) * w, r(0.16, 0.42) * h * (1 - row * 0.18)];
      const color = [['#8fb4d0', '#a0aed0'], ['#4f8fb8', '#5f7fb4'], ['#2f5f94', '#e08a5a', '#3a78a4']][row];
      g.fillStyle = pick(r, color);
      g.fillRect(x, h - bh, bw, bh);
      g.fillStyle = row === 2 ? '#ffd98a' : 'rgba(255, 245, 220, .5)';
      for (let y = h - bh + 7; y < h; y += 13) for (let q = x + 5; q < x + bw - 5; q += 9) if (r(0, 1) < 0.5) g.fillRect(q, y, 4, 6);
      x += bw * r(0.8, 1.1);
    }
  }
  const y = h * 0.42;
  g.fillStyle = '#6b3f34';
  g.fillRect(0, y, w, h * 0.035);
  g.fillStyle = '#8a5546';
  g.fillRect(0, y, w, h * 0.01);
  for (let i = 0; i < 9; i++) {
    const [x, u] = [w * (0.08 + i * 0.105), w * 0.04];
    const c = ['#d9604a', '#e8c37a', '#5f7f5a', '#7a5a9c', '#c98a4a'][i % 5];
    for (const s of [-1, 1]) {
      g.fillStyle = '#39405c';
      g.fillRect(x + s * u * 0.45 - u * 0.25, y - u * 0.2, u * 0.5, u * 2.2);
      oval(g, INK, x + s * u * 0.5, y + u * 2.1, u * 0.4, u * 0.24);
    }
    oval(g, c, x, y - u * 1.1, u * 0.95, u * 1.3);
    oval(g, '#e9b48c', x, y - u * 2.8, u * 0.75, u * 0.8);
    oval(g, '#4a3a36', x, y - u * 3.3, u * 0.9, u * 0.3);
    for (const s of [-1, 1]) {
      oval(g, '#fff', x + s * u * 0.28, y - u * 2.8, u * 0.24, u * 0.27);
      oval(g, INK, x + s * u * 0.26, y - u * 2.75, u * 0.1, u * 0.12);
    }
  }
  brush(g, w, h, r, 500);
};
/** Two people wrapped up in more gold than is reasonable. */
const gold: Painter = (g, w, h, r) => {
  g.fillStyle = '#c99a2e';
  g.fillRect(0, 0, w, h);
  blot(g, w, h, r, ['#e3b23c', '#b9862a', '#f0ce6a'], 260, w * 0.03);
  poly(g, '#e8b92f', w * 0.16, h * 0.86, w * 0.24, h * 0.24, w * 0.52, h * 0.08, w * 0.82, h * 0.26, w * 0.86, h * 0.86);
  for (let i = 0; i < 70; i++) {
    const [x, y] = [r(0.24, 0.52) * w, r(0.3, 0.84) * h];
    g.fillStyle = pick(r, ['#2a1f28', '#fff3d9', '#8a6a1f', '#6b4a2a']);
    g.fillRect(x, y, w * r(0.02, 0.05), h * r(0.02, 0.05));
  }
  for (let i = 0; i < 46; i++) {
    const [x, y, s] = [r(0.54, 0.82) * w, r(0.34, 0.84) * h, r(0.012, 0.03) * w];
    oval(g, pick(r, ['#d9503a', '#3f7cac', '#5e9a4a', '#ee8fa5']), x, y, s, s);
    oval(g, '#ffe7a0', x, y, s * 0.4, s * 0.4);
  }
  for (let i = 0; i < 90; i++) oval(g, pick(r, ['#5e9a4a', '#7db554', '#ee8fa5', '#7a55a8', '#e4553a']), r(0, w), h * r(0.86, 1), w * 0.016, w * 0.016);
  const u = w * 0.13;
  for (const [x, y, hair] of [[w * 0.42, h * 0.2, '#3a2a22'], [w * 0.6, h * 0.25, '#a4532a']] as const) {
    oval(g, hair, x, y - u * 0.2, u * 1.05, u * 1.05);
    oval(g, '#efc09a', x, y + u * 0.08, u * 0.84, u * 0.86);
    for (const s of [-1, 1]) {
      oval(g, '#fffdf5', x + s * u * 0.32, y, u * 0.26, u * 0.3);
      oval(g, INK, x + s * u * 0.3 + (x < w / 2 ? u * 0.07 : -u * 0.07), y + u * 0.03, u * 0.12, u * 0.14);
    }
    oval(g, '#c2584a', x, y + u * 0.52, u * 0.16, u * 0.08);
  }
  brush(g, w, h, r, 260);
};
/** Somebody in orange who has been in the garden for too long. */
const flowers: Painter = (g, w, h, r) => {
  head(g, w, h, { back: '#1f3f2c', skin: '#efc09a', hair: '#5b2f1f', coat: '#e8742c' });
  for (let i = 0; i < 60; i++) {
    const [x, y] = [r(0, w), r(0, h)];
    if (Math.hypot(x - w / 2, y - h * 0.48) < w * 0.34 || (y > h * 0.66 && Math.abs(x - w / 2) < w * 0.36)) continue;
    const s = r(0.02, 0.055) * w;
    const c = pick(r, ['#d9372c', '#f2b52e', '#fff3d9', '#ee6f5a']);
    for (let k = 0; k < 3; k++) oval(g, '#4f8a44', x + r(-2, 2) * s, y + r(-2, 2) * s, s * 1.2, s * 0.4, r(0, 3));
    for (let k = 0; k < 6; k++) oval(g, c, x + Math.cos(k) * s * 0.7, y + Math.sin(k) * s * 0.7, s * 0.55, s * 0.55);
    oval(g, '#6b3a1f', x, y, s * 0.4, s * 0.4);
  }
  brush(g, w, h, r, 260);
};
/** Red curls, round goggles, and no water anywhere. */
const swimmer: Painter = (g, w, h, r) => {
  head(g, w, h, { back: '#3f9a94', skin: '#f1b896', hair: '#c2451f', coat: '#fffdf5' }, (_, u) => {
    for (let i = -4; i <= 4; i++) {
      g.fillStyle = '#3f7cac';
      g.fillRect(-u * 1.5, u * (1.3 + (i + 4) * 0.2), u * 3, u * 0.09);
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.PI + (i / 25) * Math.PI;
      oval(g, i % 2 ? '#d9572a' : '#b53c18', Math.cos(a) * u * 0.92, Math.sin(a) * u * 0.86 - u * 0.1, u * 0.26, u * 0.24);
      oval(g, i % 2 ? '#c2451f' : '#e0673a', Math.cos(a) * u * 0.6, Math.sin(a) * u * 0.9 - u * 0.24, u * 0.2, u * 0.18);
    }
    g.strokeStyle = '#23303c';
    g.lineWidth = u * 0.1;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * u * 0.32, -u * 0.07, u * 0.33, 0, TAU);
      g.stroke();
    }
    oval(g, '#c22c3a', 0, u * 0.62, u * 0.15, u * 0.11);
  });
  blot(g, w * 0.16, h, r, ['#7fc7bd', '#2f7f7a', '#f2d9a0'], 26, w * 0.03);
  brush(g, w, h, r, 420);
};
/** Lady in a red robe, unimpressed. */
const robe: Painter = (g, w, h, r) => {
  head(g, w, h, { back: '#2f7f78', skin: '#f3d2b4', hair: '#1c1a22', coat: '#c22f2a' }, (_, u) => {
    oval(g, '#1c1a22', 0, -u * 1.12, u * 0.42, u * 0.32);
    g.fillStyle = '#f2c14e';
    g.fillRect(-u * 0.6, -u * 1.02, u * 1.2, u * 0.06);
    poly(g, '#fff3d9', -u * 0.34, u * 1, u * 0.34, u * 1, 0, u * 1.7);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) oval(g, '#f2c14e', s * u * (0.6 + i * 0.22), u * (1.5 + i * 0.3), u * 0.11, u * 0.11);
  });
  brush(g, w, h, r, 420);
};
/** Lying down, because it was a long opening. */
const recliner: Painter = (g, w, h, r) => {
  g.fillStyle = '#7d1512';
  g.fillRect(0, 0, w, h);
  oval(g, '#a3241c', w * 0.5, h * 0.9, w * 0.52, h * 0.34);
  oval(g, '#c43a2a', w * 0.16, h * 0.6, w * 0.17, h * 0.3);
  oval(g, '#fff1df', w * 0.6, h * 0.66, w * 0.33, h * 0.15, 0.05);
  oval(g, '#2a2430', w * 0.72, h * 0.67, w * 0.26, h * 0.13, 0.05);
  const [x, y, u] = [w * 0.27, h * 0.42, h * 0.19];
  oval(g, '#1c1a22', x, y - u * 0.2, u * 1.1, u);
  oval(g, '#efc09a', x, y, u * 0.95, u * 0.95);
  for (const s of [-1, 1]) {
    oval(g, '#fff', x + s * u * 0.36, y - u * 0.05, u * 0.28, u * 0.32);
    oval(g, INK, x + s * u * 0.34, y - u * 0.02, u * 0.13, u * 0.16);
  }
  oval(g, '#b5402f', x, y + u * 0.5, u * 0.17, u * 0.08);
  brush(g, w, h, r, 420);
};
const sheep: Painter = (g, w, h, r) => {
  g.fillStyle = '#16262b';
  g.fillRect(0, 0, w, h);
  poly(g, '#1f3f38', 0, h * 0.2, w * 0.2, 0, w * 0.35, h, 0, h);
  poly(g, '#234a40', w, h * 0.1, w * 0.72, h * 0.3, w * 0.6, h, w, h);
  for (let i = 0; i < 30; i++) oval(g, i % 2 ? '#f4efe2' : '#ddd6c6', w / 2 + Math.cos(i * 1.7) * w * 0.27, h * 0.74 + Math.sin(i * 2.3) * h * 0.19, w * 0.1, w * 0.09);
  const u = w * 0.18;
  oval(g, '#26222c', w / 2, h * 0.42, u, u * 1.25);
  for (const s of [-1, 1]) {
    oval(g, '#26222c', w / 2 + s * u * 1.15, h * 0.36, u * 0.46, u * 0.2, s * 0.4);
    oval(g, '#fffdf5', w / 2 + s * u * 0.4, h * 0.39, u * 0.32, u * 0.36);
    oval(g, INK, w / 2 + s * u * 0.36, h * 0.4, u * 0.15, u * 0.18);
  }
  for (let i = 0; i < 9; i++) oval(g, '#f4efe2', w / 2 + (i - 4) * u * 0.22, h * 0.42 - u * 1.12, u * 0.26, u * 0.26);
  brush(g, w, h, r, 300);
};
/** Fur, horns, and a drink with a straw. */
const beast: Painter = (g, w, h, r) => {
  g.fillStyle = '#d8b48f';
  g.fillRect(0, 0, w, h);
  oval(g, '#c79a70', w / 2, h, w * 0.7, h * 0.4);
  for (let i = 0; i < 240; i++) {
    const [a, d] = [r(0, TAU), Math.sqrt(r(0, 1))];
    oval(g, pick(r, ['#fffaf0', '#efe4d2', '#e2d3bd']), w / 2 + Math.cos(a) * d * w * 0.32, h * 0.58 + Math.sin(a) * d * h * 0.4, w * 0.05, w * 0.018, a);
  }
  const u = w * 0.17;
  for (const s of [-1, 1]) {
    poly(g, '#8a6a4a', w / 2 + s * u * 0.9, h * 0.26, w / 2 + s * u * 1.7, h * 0.1, w / 2 + s * u * 1.2, h * 0.32);
    oval(g, '#fff', w / 2 + s * u * 0.44, h * 0.36, u * 0.36, u * 0.4);
    oval(g, '#3f7cac', w / 2 + s * u * 0.4, h * 0.37, u * 0.2, u * 0.24);
    oval(g, INK, w / 2 + s * u * 0.4, h * 0.37, u * 0.1, u * 0.13);
  }
  oval(g, '#e8a08a', w / 2, h * 0.46, u * 0.5, u * 0.3);
  g.fillStyle = '#e4553a';
  g.fillRect(w * 0.62, h * 0.62, w * 0.12, h * 0.16);
  g.fillStyle = '#fffdf5';
  g.fillRect(w * 0.67, h * 0.52, w * 0.015, h * 0.12);
  brush(g, w, h, r, 200);
};
/** Something looking back out of a galaxy. */
const nebula: Painter = (g, w, h, r) => {
  g.fillStyle = '#120f2e';
  g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = pick(r, ['#3f6fd9', '#e05fc0', '#7a5be0', '#35c0e8', '#ff8a5a']);
    g.lineWidth = r(3, 12);
    g.globalAlpha = 0.75;
    g.beginPath();
    g.arc(w / 2, h * 0.48, w * r(0.2, 0.46), r(0, TAU), r(0, TAU));
    g.stroke();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 70; i++) oval(g, '#fff', r(0, w), r(0, h), 1.6, 1.6);
  oval(g, '#1d1747', w / 2, h * 0.48, w * 0.19, w * 0.22);
  for (const s of [-1, 1]) {
    oval(g, '#8fe8ff', w / 2 + s * w * 0.075, h * 0.46, w * 0.055, w * 0.065);
    oval(g, '#120f2e', w / 2 + s * w * 0.07, h * 0.465, w * 0.025, w * 0.03);
  }
};
/** Black and white, mostly out of principle. */
const ink = (n: number): Painter => (g, w, h, r) => {
  head(g, w, h, { back: n % 2 ? '#f4f2ec' : '#1e1d22', skin: n % 2 ? '#fffefa' : '#d9d7d0', hair: '#17161a', coat: '#26252b', eyes: ['#fffefa', '#55535c'] }, n % 3 === 0 ? (_, u) => {
    oval(g, '#17161a', 0, -u * 0.92, u * 1.1, u * 0.15);
    g.fillStyle = '#17161a';
    g.fillRect(-u * 0.6, -u * 1.5, u * 1.2, u * 0.6);
  } : suit('#17161a'));
  g.lineWidth = 2;
  for (let i = 0; i < 170; i++) {
    const [x, y] = [r(0, w), r(0, h)];
    g.strokeStyle = r(0, 1) < 0.5 ? 'rgba(20, 18, 24, .5)' : 'rgba(255, 255, 255, .35)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 16, y - 12);
    g.stroke();
  }
};
/** One face, in as many colours as there was paint for. */
const pop = (n: number): Painter => (g, w, h, r) => {
  const at = (i: number) => LOUD[(n * 3 + i) % LOUD.length];
  head(g, w, h, { back: at(0), skin: at(1), hair: at(2), coat: at(3), eyes: ['#fffdf5', at(5)] }, (_, u) => {
    g.save();
    g.beginPath();
    g.ellipse(0, u * 0.08, u * 0.78, u * 0.84, 0, 0, TAU);
    g.clip();
    g.globalAlpha = 0.6;
    poly(g, at(4), 0, -u, u, -u, u, u, 0, u);
    poly(g, at(6), -u, u * 0.3, 0, u * 0.2, 0, u, -u, u);
    g.restore();
    for (const s of [-1, 1]) {
      oval(g, '#fffdf5', s * u * 0.29, -u * 0.08, u * 0.25, u * 0.3);
      oval(g, INK, s * u * 0.26, -u * 0.05, u * 0.11, u * 0.14);
    }
  });
  brush(g, w, h, r, 160);
};
/** Somebody who paid for the building, painted again and again until they were happy with it. */
const patron = (n: number): Painter => (g, w, h, r) => {
  const back = ['#d9c79a', '#3f6fa8', '#cfd6dc', '#5a7fa0', '#e4ddcf', '#2f4a6b'][n % 6];
  const hair = ['#4a2f25', '#6b6660', '#2a2430'][n % 3];
  head(g, w, h, { back, skin: ['#efc09a', '#e2a883', '#f3cdb0'][n % 3], hair, coat: ['#26304a', '#2b2b33', '#3a4a6e'][n % 3] }, (_, u) => {
    suit(n % 4 === 3 ? '#e3b23c' : '#c22c2a')(g, u);
    if (n % 6 === 0) {
      // The cat was not asked either.
      oval(g, '#d98a3c', u * 1.05, u * 1.02, u * 0.52, u * 0.36, -0.4);
      oval(g, '#e39a4c', u * 0.92, u * 0.66, u * 0.3, u * 0.27);
      for (const s of [-1, 1]) {
        poly(g, '#e39a4c', u * 0.92 + s * u * 0.28, u * 0.62, u * 0.92 + s * u * 0.24, u * 0.24, u * 0.92 + s * u * 0.06, u * 0.44);
        oval(g, '#d7e87a', u * 0.92 + s * u * 0.12, u * 0.64, u * 0.075, u * 0.085);
        oval(g, INK, u * 0.92 + s * u * 0.12, u * 0.64, u * 0.03, u * 0.07);
      }
    }
    if (n % 6 === 2) for (let i = 0; i < 26; i++) {
      g.strokeStyle = pick(r, ['#c22c2a', '#26304a', '#3f7cac']);
      g.lineWidth = u * 0.03;
      g.beginPath();
      g.moveTo(r(-1.2, 1.2) * u, r(-1.2, 2) * u);
      g.lineTo(r(-1.2, 1.2) * u, r(-1.2, 2) * u);
      g.stroke();
    }
  });
  brush(g, w, h, r, 420);
};
const blocks: Painter = (g, w, h) => {
  g.fillStyle = '#f7f4ea';
  g.fillRect(0, 0, w, h);
  for (const [c, x, y, a, b] of [['#2f58b0', 0.32, 0, 0.3, 0.34], ['#f2c12e', 0.72, 0.22, 0.28, 0.4], ['#8a5a34', 0, 0.62, 0.42, 0.38], ['#e4702c', 0.42, 0.76, 0.34, 0.24], ['#cfd3d8', 0, 0, 0.32, 0.2]] as const) {
    g.fillStyle = c;
    g.fillRect(x * w, y * h, a * w, b * h);
  }
};

/** The ones with a place of their own, in the order in which the map hangs them. */
export const HIGHLIGHTS: Painter[] = [skyline, gold, flowers, swimmer, robe, recliner, sheep];
/** Whatever else there is, by the dozen. */
export const MODERN: Painter[] = [pop(0), ink(1), pop(1), ABSTRACTS[1], ink(0), pop(2), ABSTRACTS[8], pop(4), pop(3), ink(3), ABSTRACTS[6]];
export const PATRONS: Painter[] = [1, 0, 2, 3, 4, 5].map(patron);
/** High up on the lavender wall, from left to right as seen from the balcony. */
export const HIGH: Painter[] = [ABSTRACTS[11], pop(6), ink(2), beast, ink(5), ABSTRACTS[3], ink(4)];
export const BIG_INK = ink(6);
export const NEBULA = nebula;
export const BLOCKS = blocks;
