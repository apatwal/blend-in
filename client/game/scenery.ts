import * as THREE from 'three';
import type { World } from '../../shared/world';
import { Kit } from './kit';

interface Light { sky: string; horizon: string; sun: string; sunPower: number; hemiSky: string; hemiGround: string; hemi: number }
/** How a place is lit at four o'clock and at nightfall, and from where. */
export interface Mood {
  day: Light;
  dusk: Light;
  /** Where the light comes from, early and late. */
  from: [[number, number, number], [number, number, number]];
  /** Distance at which the view fades into the sky. */
  haze: [number, number];
}
export const OUTDOORS: Mood = {
  day: { sky: '#5fb3cf', horizon: '#d5ece2', sun: '#fff0d0', sunPower: 3.1, hemiSky: '#dff3f0', hemiGround: '#d8a878', hemi: 1.3 },
  dusk: { sky: '#3a3263', horizon: '#e58f78', sun: '#ff9d63', sunPower: 1.55, hemiSky: '#9a8fd0', hemiGround: '#a4627a', hemi: 1.35 },
  from: [[14, 26, 20], [26, 18, 16]],
  haze: [48, 150],
};
/** Lamps on the ceiling: nearly straight down, so that walls do not throw shadows across whole rooms. */
export const INDOORS: Mood = {
  day: { sky: '#8fcac6', horizon: '#b9dcd4', sun: '#fff4e0', sunPower: 1.7, hemiSky: '#fffaf0', hemiGround: '#fff3e2', hemi: 2.5 },
  dusk: { sky: '#4a3a66', horizon: '#6a4f7c', sun: '#ffcf9a', sunPower: 1.3, hemiSky: '#e2d3ee', hemiGround: '#e8bfa8', hemi: 1.9 },
  from: [[7, 34, 11], [9, 34, 9]],
  haze: [400, 900],
};
const mix = (a: string, b: string, t: number, out: THREE.Color) => out.set(a).lerp(other.set(b), t);
const other = new THREE.Color();

/** A map brought to life: its models, its light, and whatever moves without being a character. */
export abstract class Scenery {
  readonly group = new THREE.Group();
  /** Ceilings, taken off when looking in from above. */
  private readonly roof = new THREE.Group();
  private readonly glow = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#ffb347' });
  private readonly sun = new THREE.DirectionalLight();
  private readonly hemi = new THREE.HemisphereLight();
  private readonly lamps: THREE.PointLight[] = [];
  private readonly dome = { high: { value: new THREE.Color() }, low: { value: new THREE.Color() } };
  private readonly fog: THREE.Fog;
  private dusk = -1;
  protected readonly plain = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  constructor(private readonly scene: THREE.Scene, protected readonly world: World, lamps: [x: number, z: number, y?: number][], private readonly mood: Mood) {
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -32, right: 32, top: 30, bottom: -30, near: 1, far: 80 });
    this.fog = new THREE.Fog('#fff', ...mood.haze);
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(280, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.dome,
        vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 high; uniform vec3 low; varying float h; void main() { gl_FragColor = vec4(mix(low, high, smoothstep(0.0, 0.55, h)), 1.0);\n#include <colorspace_fragment>\n}',
      }),
    );
    sky.renderOrder = -1;
    this.group.add(sky, this.sun, this.sun.target, this.hemi, this.roof);
    for (const [x, z, y = 3.4] of lamps) {
      const l = new THREE.PointLight('#ffb866', 0, 15, 1.4);
      l.position.set(x, y, z);
      this.lamps.push(l);
      this.group.add(l);
    }
    const grates = new Kit();
    for (const v of world.vents) {
      grates.origin(v.x, world.floorAt(v.x, v.z), v.z).box(1.3, 0.05, 1.3, '#59616b').box(1.06, 0.056, 1.06, '#17141d');
      for (let i = -2; i <= 2; i++) grates.box(1.06, 0.075, 0.07, '#8b95a1', 0, 0, i * 0.2);
      for (const x of [-0.58, 0.58]) for (const z of [-0.58, 0.58]) grates.cyl(0.035, 0.03, 0.065, 6, '#c9d0d8', x, 0, z);
    }
    this.group.add(new THREE.Mesh(grates.build(), this.plain));
    scene.add(this.group);
  }

  /** Adds the welded models: ordinary ones, and those that light up in the evening. Then the same for the ceiling. */
  protected build(k: Kit, glow: Kit, roof?: Kit, roofGlow?: Kit) {
    const solid = new THREE.Mesh(k.build(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide }));
    solid.castShadow = solid.receiveShadow = true;
    this.group.add(solid, new THREE.Mesh(glow.build(), this.glow));
    if (roof) this.roof.add(new THREE.Mesh(roof.build(), this.plain));
    if (roofGlow) this.roof.add(new THREE.Mesh(roofGlow.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));
  }

  /** Takes the ceiling off, or puts it back. */
  cutaway(open: boolean) {
    this.roof.visible = !open;
  }
  /** Adds something that comes off together with the ceiling. */
  protected overhead(...things: THREE.Object3D[]) {
    this.roof.add(...things);
  }

  /** Called when this map comes into view. */
  enter() {
    this.scene.fog = this.fog;
    this.scene.background = null;
  }

  /** 0 is afternoon, 1 is nightfall with the lamps on. */
  setDusk(d: number) {
    if (Math.abs(d - this.dusk) < 0.002) return;
    this.dusk = d;
    const { day, dusk, from } = this.mood;
    const between = (a: number, b: number) => a + (b - a) * d;
    mix(day.sky, dusk.sky, d, this.dome.high.value);
    mix(day.horizon, dusk.horizon, d, this.dome.low.value);
    this.fog.color.copy(this.dome.low.value);
    mix(day.sun, dusk.sun, d, this.sun.color);
    this.sun.intensity = between(day.sunPower, dusk.sunPower);
    mix(day.hemiSky, dusk.hemiSky, d, this.hemi.color);
    mix(day.hemiGround, dusk.hemiGround, d, this.hemi.groundColor);
    this.hemi.intensity = between(day.hemi, dusk.hemi);
    this.sun.position.set(between(from[0][0], from[1][0]), between(from[0][1], from[1][1]), between(from[0][2], from[1][2]));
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

/** Lettering or a picture as something to hang up or paint on the floor. */
export function board(map: THREE.Texture, w: number, h: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
}
