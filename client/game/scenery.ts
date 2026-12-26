import * as THREE from 'three';
import type { World } from '../../shared/world';
import type { Kit } from './kit';

/** Colours at four o'clock and at nightfall. */
export const DAY = { sky: '#9ad4cf', sun: '#fff0d0', sunPower: 3.1, hemiSky: '#dff3f0', hemiGround: '#d8a878', hemi: 1.12 };
const DUSK = { sky: '#4a3a66', sun: '#ff9d63', sunPower: 1.55, hemiSky: '#9a8fd0', hemiGround: '#a4627a', hemi: 1.25 };
const mix = (a: string, b: string, t: number, out: THREE.Color) => out.set(a).lerp(new THREE.Color(b), t);

/** A map brought to life: its models, its light, and whatever moves without being a character. */
export abstract class Scenery {
  readonly group = new THREE.Group();
  private readonly glow = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#ffb347' });
  private readonly sun = new THREE.DirectionalLight();
  private readonly hemi = new THREE.HemisphereLight();
  private readonly lamps: THREE.PointLight[] = [];
  private readonly sky = new THREE.Color();
  private dusk = -1;
  protected readonly plain = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  constructor(private readonly scene: THREE.Scene, protected readonly world: World, lamps: [number, number][]) {
    this.sun.position.set(14, 26, 20);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -32, right: 32, top: 30, bottom: -30, near: 1, far: 80 });
    this.group.add(this.sun, this.sun.target, this.hemi);
    for (const [x, z] of lamps) {
      const l = new THREE.PointLight('#ffb866', 0, 15, 1.4);
      l.position.set(x, 3.6, z);
      this.lamps.push(l);
      this.group.add(l);
    }
    scene.add(this.group);
  }

  /** Adds the welded models: ordinary ones, and those that light up in the evening. */
  protected build(k: Kit, glow: Kit) {
    const solid = new THREE.Mesh(k.build(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide }));
    solid.castShadow = solid.receiveShadow = true;
    this.group.add(solid, new THREE.Mesh(glow.build(), this.glow));
  }

  /** 0 is afternoon, 1 is nightfall with the lamps on. */
  setDusk(d: number) {
    if (Math.abs(d - this.dusk) < 0.002) return;
    this.dusk = d;
    this.scene.background = mix(DAY.sky, DUSK.sky, d, this.sky);
    mix(DAY.sun, DUSK.sun, d, this.sun.color);
    this.sun.intensity = DAY.sunPower + (DUSK.sunPower - DAY.sunPower) * d;
    mix(DAY.hemiSky, DUSK.hemiSky, d, this.hemi.color);
    mix(DAY.hemiGround, DUSK.hemiGround, d, this.hemi.groundColor);
    this.hemi.intensity = DAY.hemi + (DUSK.hemi - DAY.hemi) * d;
    this.sun.position.set(14 + d * 12, 26 - d * 8, 20 - d * 4);
    const lit = Math.max(0, Math.min(1, (d - 0.3) / 0.45));
    this.glow.emissiveIntensity = 0.08 + lit * 0.85;
    for (const l of this.lamps) l.intensity = lit * 26;
  }

  /** `left` is the fraction of the round remaining. */
  abstract animate(t: number, left: number): void;
}

/** A painted board, or lettering with nothing behind it when there is no background colour. */
export function lettering(text: string, bg: string | null, color = '#fff0d2', width = 512, height = 96, size = 56): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d')!;
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, width, height);
    g.strokeStyle = 'rgba(255,240,210,.65)';
    g.lineWidth = 4;
    g.strokeRect(9, 9, width - 18, height - 18);
  }
  g.fillStyle = color;
  g.font = `${size}px "Bagel Fat One", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = text.split('\n');
  lines.forEach((l, i) => g.fillText(l, width / 2, height / 2 + 3 + (i - (lines.length - 1) / 2) * size * 1.12));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
