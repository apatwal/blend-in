import type { World } from '../../shared/world';

export interface Dot {
  x: number;
  z: number;
  kind: 'me' | 'detective' | 'friend' | 'errand' | 'jail' | 'vent' | 'exit' | 'alert';
  /** Which way the viewer is looking. */
  facing?: number;
}

/** A small plan of the world, always the same way up. It only ever shows what its owner may know. */
export class Minimap {
  private plan: HTMLCanvasElement | null = null;
  private planOf = '';

  draw(canvas: HTMLCanvasElement, world: World, dots: Dot[], now: number) {
    const ratio = Math.min(devicePixelRatio, 2);
    const w = Math.round(canvas.clientWidth * ratio);
    const h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const scale = (Math.min(w, h) / (world.half * 2)) * 0.92;
    const key = `${world.id} ${w} ${h}`;
    if (this.planOf !== key) {
      this.planOf = key;
      this.plan = this.drawPlan(world, w, h, scale);
    }
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    g.drawImage(this.plan!, 0, 0);
    const u = ratio * Math.max(1, canvas.clientWidth / 150);
    // The way the viewer looks goes underneath: it must not wash out a detective.
    const me = dots.find((d) => d.facing !== undefined);
    if (me) {
      const [x, y, a, reach] = [w / 2 + me.x * scale, h / 2 + me.z * scale, me.facing!, 26 * u];
      const beam = g.createRadialGradient(x, y, 0, x, y, reach);
      beam.addColorStop(0, 'rgba(255, 253, 245, .6)');
      beam.addColorStop(1, 'rgba(255, 253, 245, 0)');
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(x, y);
      g.arc(x, y, reach, a - 0.5, a + 0.5);
      g.fill();
    }
    for (const d of dots) {
      const x = w / 2 + d.x * scale;
      const y = h / 2 + d.z * scale;
      const beat = (now / 900) % 1;
      const disc = (r: number, color: string) => {
        g.beginPath();
        g.arc(x, y, r * u, 0, Math.PI * 2);
        g.fillStyle = color;
        g.fill();
      };
      switch (d.kind) {
        case 'detective':
          disc(4 + beat * 6, `rgba(255, 106, 74, ${0.5 * (1 - beat)})`);
          disc(4.6, '#2b1a26');
          disc(3.5, '#ff6a4a');
          break;
        case 'friend':
          disc(4.2, '#2b1a26');
          disc(3.1, '#7fe3a1');
          break;
        case 'me':
          disc(4.6, '#2b1a26');
          disc(3.5, '#fffdf5');
          break;
        case 'alert':
          disc(3 + beat * 9, `rgba(255, 125, 153, ${0.8 * (1 - beat)})`);
          disc(2.6, '#ff7d99');
          break;
        case 'vent':
        case 'exit': {
          const r = (d.kind === 'exit' ? 3.6 : 2.6) * u;
          g.fillStyle = '#2b1a26';
          g.fillRect(x - r - u, y - r - u, (r + u) * 2, (r + u) * 2);
          g.fillStyle = d.kind === 'exit' ? '#ffb52e' : '#aab4bf';
          for (const o of [-1, 0, 1]) g.fillRect(x - r, y + o * r * 0.8 - r * 0.24, r * 2, r * 0.48);
          break;
        }
        case 'errand':
        case 'jail': {
          const r = (d.kind === 'jail' ? 4 : 2.9) * u;
          g.fillStyle = d.kind === 'jail' ? '#ffb52e' : 'rgba(255, 181, 46, .9)';
          g.beginPath();
          g.moveTo(x, y - r);
          g.lineTo(x + r, y);
          g.lineTo(x, y + r);
          g.lineTo(x - r, y);
          g.fill();
          break;
        }
      }
    }
  }

  private drawPlan(world: World, w: number, h: number, scale: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, w / 2, h / 2);
    const s = world.half;
    g.fillStyle = 'rgba(247, 236, 212, .3)';
    g.fillRect(-s, -s, s * 2, s * 2);
    // Upstairs is lighter, and stairs are striped.
    for (const f of world.floors) {
      const [x, z] = [f.x - f.w / 2, f.z - f.d / 2];
      g.clearRect(x, z, f.w, f.d);
      g.fillStyle = 'rgba(247, 236, 212, .44)';
      g.fillRect(x, z, f.w, f.d);
      if (f.from === f.to) continue;
      g.fillStyle = 'rgba(43, 26, 38, .4)';
      const n = Math.round(f.along === 'x' ? f.w : f.d);
      for (let i = 0; i < n; i++) g.fillRect(...(f.along === 'x' ? [x + (i / n) * f.w, z, f.w / n / 2, f.d] as const : [x, z + (i / n) * f.d, f.w, f.d / n / 2] as const));
    }
    g.fillStyle = 'rgba(247, 236, 212, .6)';
    for (const o of world.colliders) {
      if ('r' in o) {
        if (o.r < 0.3) continue;
        g.beginPath();
        g.arc(o.x, o.z, o.r, 0, Math.PI * 2);
        g.fill();
      } else {
        // Thin walls would vanish at this size.
        const ow = Math.max(o.w, 0.7);
        const od = Math.max(o.d, 0.7);
        g.fillRect(o.x - ow / 2, o.z - od / 2, ow, od);
      }
    }
    return c;
  }
}
