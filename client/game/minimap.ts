import type { World } from '../../shared/world';

export interface Dot {
  x: number;
  z: number;
  kind: 'me' | 'detective' | 'errand' | 'jail' | 'alert';
}

/** Up on the map is up on the screen: the same eighth-turn as the camera, flattened by its tilt. */
const TILT = 0.6;
const project = (x: number, z: number): [number, number] => [(x - z) * Math.SQRT1_2, (x + z) * Math.SQRT1_2 * TILT];

/** A small plan of the world. It only ever shows what its owner may know. */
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
    const scale = Math.min(w / (world.half * 2 * Math.SQRT2), h / (world.half * 2 * Math.SQRT2 * TILT)) * 0.97;
    const key = `${world.id} ${w} ${h}`;
    if (this.planOf !== key) {
      this.planOf = key;
      this.plan = this.drawPlan(world, w, h, scale);
    }
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    g.drawImage(this.plan!, 0, 0);
    const u = ratio * Math.max(1, canvas.clientWidth / 170);
    for (const d of dots) {
      const [px, py] = project(d.x, d.z);
      const x = w / 2 + px * scale;
      const y = h / 2 + py * scale;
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
        case 'me':
          disc(4.6, '#2b1a26');
          disc(3.5, '#fffdf5');
          break;
        case 'alert':
          disc(3 + beat * 9, `rgba(255, 125, 153, ${0.8 * (1 - beat)})`);
          disc(2.6, '#ff7d99');
          break;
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
    g.setTransform(scale * Math.SQRT1_2, scale * Math.SQRT1_2 * TILT, -scale * Math.SQRT1_2, scale * Math.SQRT1_2 * TILT, w / 2, h / 2);
    const s = world.half;
    g.fillStyle = 'rgba(247, 236, 212, .3)';
    g.fillRect(-s, -s, s * 2, s * 2);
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
