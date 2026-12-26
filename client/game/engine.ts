import * as THREE from 'three';
import { DETECTIVE_SPEED, DT, STAMINA, TAG_RANGE } from '../../shared/constants';
import { Act, kindInfo, type Slot } from '../../shared/map';
import { worldOf, type MapId } from '../../shared/maps';
import { Press, type GameEvent } from '../../shared/protocol';
import { Stage, visibleAct, type Dir } from '../../shared/sim';
import type { EntityState } from '../../shared/snapshot';
import { Town } from '../../shared/town';
import { actions, live, onGameEvent } from '../net';
import { getState, setState } from '../store';
import { Awake, controls, isTouch, Stick, watchInputKind } from './controls';
import { People } from './people';
import { Minimap, type Dot } from './minimap';
import type { Scenery } from './scenery';
import { SchoolScenery } from './school';
import { sound } from './sound';
import { SquareScenery } from './square';

const YAW = Math.PI / 4;
const PITCH = 0.62;
const TO_CAMERA = new THREE.Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH));
const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; spin: number }

/** Draws the square and turns keys and clicks into intentions. The server decides what they amount to. */
export class Engine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 160);
  /** Built the first time each map is shown. */
  private readonly sceneries = new Map<MapId, Scenery>();
  private map: MapId = 'square';
  private world = worldOf('square');
  private scenery!: Scenery;
  private readonly crowd: People;
  private readonly sleuth: People;
  /** Local strollers behind the menus. Has nothing to do with any real round. */
  private extras!: Town;
  private extrasBefore: { x: number; z: number }[] = [];
  private extrasCarry = 0;

  private readonly focus = new THREE.Vector3(0, 0, 1);
  private zoom = 24;
  private userZoom = Math.min(innerWidth, innerHeight) < 500 ? 12.5 : 15;
  private readonly free = new THREE.Vector3();
  private wasPlaying = false;

  private readonly keys = new Set<string>();
  private pressed: Press = Press.None;
  /** Where somebody was goofing off a moment ago. */
  private alerts: { x: number; z: number; at: number; text: string }[] = [];
  private readonly minimap = new Minimap();
  private minimapAt = 0;
  private readonly mouse = { x: 0, y: 0, movedAt: -1e9 };
  private targetId: number | null = null;
  private lockedId: number | null = null;
  private lockedAt = 0;

  private readonly stick: Stick;
  private readonly awake: Awake;
  /** Fingers on the scene, other than the one steering. */
  private readonly fingers = new Map<number, { x: number; y: number; x0: number; y0: number; at: number }>();
  private pinch = 0;

  private entities: EntityState[] = [];
  private readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly mine: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly reach: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly sparks: THREE.InstancedMesh;
  private readonly sparkData: Spark[] = [];
  private readonly labels = new Map<string, HTMLElement>();
  private labelsUsed = new Set<string>();

  private last = performance.now();
  private raf = 0;
  private roundStartedAt = 0;
  private revealStartedAt = 0;
  private revealStep = -1;
  private shake = 0;
  private readonly abort = new AbortController();

  constructor(private readonly host: HTMLElement, private readonly labelHost: HTMLElement, stickBase: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    host.appendChild(this.renderer.domElement);

    this.visit('square');
    this.crowd = new People(this.scene, 128);
    this.sleuth = new People(this.scene, 4, true);
    this.crowd.setOutfit(this.extrasOutfit, 'square');
    this.crowd.onStep = this.sleuth.onStep = (id) => {
      if (id === getState().role.entity && this.inRound) sound.step();
    };

    const flat = (inner: number, outer: number, color: string, opacity: number, onTop = false) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 40).rotateX(-Math.PI / 2) as THREE.BufferGeometry,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: !onTop }),
      );
      m.visible = false;
      m.renderOrder = 2;
      this.scene.add(m);
      return m;
    };
    this.ring = flat(0.46, 0.62, '#ffb52e', 0.95, true);
    this.mine = flat(0.42, 0.5, '#fff6df', 0.9);
    this.reach = flat(TAG_RANGE - 0.06, TAG_RANGE, '#fff6df', 0.4);

    this.sparks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.11), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 260);
    this.sparks.count = 0;
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);

    const { signal } = this.abort;
    addEventListener('keydown', this.onKey, { signal });
    addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    addEventListener('blur', () => this.keys.clear(), { signal });
    // Phones resize the page without a resize event when their toolbars slide away.
    const watcher = new ResizeObserver(this.resize);
    watcher.observe(host);
    signal.addEventListener('abort', () => watcher.disconnect());
    // iOS only counts the end of a touch as permission to play sound.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, () => sound.unlock(), { signal });
    watchInputKind(signal);
    this.stick = new Stick(stickBase);
    this.awake = new Awake(signal);
    controls.act = this.act;
    controls.goof = this.goof;
    controls.next = () => this.cycleTarget();
    host.addEventListener('pointermove', (e) => {
      if (isTouch(e)) return this.touchMove(e);
      Object.assign(this.mouse, { x: e.clientX, y: e.clientY, movedAt: performance.now() });
      this.lockedId = null;
    }, { signal });
    host.addEventListener('pointerdown', (e) => {
      if (isTouch(e)) return this.touchStart(e);
      if (e.button !== 0) return;
      Object.assign(this.mouse, { x: e.clientX, y: e.clientY, movedAt: performance.now() });
      if (this.hunting) this.tryTag(this.pick());
    }, { signal });
    host.addEventListener('pointerup', (e) => this.touchEnd(e, true), { signal });
    host.addEventListener('pointercancel', (e) => this.touchEnd(e, false), { signal });
    host.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    host.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(Math.exp(e.deltaY * 0.0012));
    }, { signal, passive: false });
    onGameEvent.add(this.onEvent);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Moves everything over to another map. */
  private visit(id: MapId) {
    if (this.map === id && this.scenery) return;
    this.map = id;
    this.world = live.world = worldOf(id);
    if (!this.sceneries.has(id)) this.sceneries.set(id, id === 'school' ? new SchoolScenery(this.scene) : new SquareScenery(this.scene));
    this.scenery = this.sceneries.get(id)!;
    for (const s of this.sceneries.values()) s.group.visible = s === this.scenery;
    this.extras = new Town(this.world, 38, true);
    this.extrasBefore = this.extras.bodies.map((b) => ({ x: b.x, z: b.z }));
    this.marks.clear();
  }
  private readonly extrasOutfit = Math.floor(Math.random() * 6);

  dispose() {
    this.abort.abort();
    cancelAnimationFrame(this.raf);
    onGameEvent.delete(this.onEvent);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelHost.replaceChildren();
  }

  // ---- State shortcuts ----

  private get inRound() {
    const p = getState().room?.phase;
    return p === 'countdown' || p === 'playing';
  }
  private get hunting() {
    const s = getState();
    return s.room?.phase === 'playing' && s.role.role === 'detective';
  }

  // ---- Input ----

  private onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!this.inRound) return;
    if (e.code in MOVE_KEYS || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code === 'KeyE' || (e.code === 'Space' && this.hunting)) this.act();
    else if (e.code === 'Space') this.goof();
    if ((e.code === 'KeyQ' || e.code === 'Tab') && this.hunting) this.cycleTarget();
  };

  /** What E, Space or the on-screen button does. */
  private act = () => {
    if (this.hunting) this.tryTag(this.targetId);
    else if (this.inRound && getState().role.role === 'undercover') {
      this.pressed = Press.Interact;
      if (getState().prompt) sound.interact();
    }
  };

  private goof = () => {
    if (getState().room?.phase === 'playing' && getState().role.role === 'undercover' && live.rest <= 0) this.pressed = Press.Goof;
  };

  // The left side of the screen walks. Anywhere, a tap marks a character and two fingers zoom.
  private touchStart(e: PointerEvent) {
    if (!this.inRound) return;
    e.preventDefault();
    this.host.setPointerCapture(e.pointerId);
    if (this.stick.pointer === null && !this.fingers.size && e.clientX < this.host.clientWidth * 0.55) {
      this.stick.start(e.pointerId, e.clientX, e.clientY);
      this.stickTap = { x: e.clientX, y: e.clientY, at: performance.now() };
      return;
    }
    if (this.stick.pointer !== null && !this.stick.engaged) {
      // A second finger before the first has gone anywhere: this is a pinch, not a walk.
      const { x, y, at } = this.stickTap;
      this.fingers.set(this.stick.pointer, { x, y, x0: x, y0: y, at });
      this.stick.end();
    }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: performance.now() });
    this.pinch = this.spread();
  }
  private stickTap = { x: 0, y: 0, at: 0 };

  private touchMove(e: PointerEvent) {
    if (e.pointerId === this.stick.pointer) return this.stick.move(e.clientX, e.clientY);
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    f.x = e.clientX;
    f.y = e.clientY;
    const now = this.spread();
    if (now && this.pinch) this.zoomBy(this.pinch / now);
    this.pinch = now;
  }

  private touchEnd(e: PointerEvent, tapped: boolean) {
    const now = performance.now();
    if (e.pointerId === this.stick.pointer) {
      if (tapped && !this.stick.engaged && now - this.stickTap.at < 300) this.mark(e.clientX, e.clientY);
      this.stick.end();
      return;
    }
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (tapped && this.fingers.size === 1 && now - f.at < 300 && Math.hypot(f.x - f.x0, f.y - f.y0) < 14) this.mark(e.clientX, e.clientY);
    this.fingers.delete(e.pointerId);
    this.pinch = this.spread();
  }

  private spread(): number {
    const [a, b] = [...this.fingers.values()];
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  private zoomBy(factor: number) {
    this.userZoom = Math.max(9, Math.min(27, this.userZoom * factor));
  }

  /** Fingers are blunt, so a tap only marks somebody. Tagging them takes the button. */
  private mark(x: number, y: number) {
    if (!this.hunting) return;
    Object.assign(this.mouse, { x, y });
    const id = this.pick(46);
    if (id === null) return;
    this.lockedId = id;
    this.lockedAt = performance.now();
    sound.click();
  }

  private get running() {
    return controls.run || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  /** Held keys as one of eight world directions. "Up" is away from the camera. */
  private direction(): Dir {
    let sx = 0;
    let sy = 0;
    if (this.stick.sector !== null) {
      const a = (this.stick.sector * Math.PI) / 4;
      sx = Math.round(Math.cos(a));
      sy = -Math.round(Math.sin(a));
    }
    for (const k of this.keys) {
      const m = MOVE_KEYS[k];
      if (m) {
        sx += m[0];
        sy += m[1];
      }
    }
    sx = Math.sign(sx);
    sy = Math.sign(sy);
    if (!sx && !sy) return 0;
    const x = sx * Math.cos(YAW) - sy * Math.sin(YAW);
    const z = -sx * Math.sin(YAW) - sy * Math.cos(YAW);
    return 1 + ((Math.round(Math.atan2(z, x) / (Math.PI / 4)) + 8) % 8);
  }

  private resize = () => {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.sharpness));
    this.renderer.setSize(w, h);
  };

  /** Upper limit on pixel density. Lowered step by step on devices that cannot keep up. */
  private sharpness = 2;
  private slow = 0;
  private counted = 0;
  private pace(ms: number) {
    // Ignore hiccups like tab switches; look only at sustained slowness.
    if (ms > 120) return;
    this.counted++;
    if (ms > 25) this.slow++;
    if (this.counted < 120) return;
    if (this.slow > 70 && this.sharpness > 1) {
      this.sharpness = Math.max(1, Math.min(this.sharpness, devicePixelRatio) - 0.35);
      this.resize();
    }
    this.counted = this.slow = 0;
  }

  // ---- Tagging ----

  private taggable(): EntityState[] {
    const r = getState().room?.round;
    if (!r) return [];
    return this.entities.filter((e) => !r.detectives.some((d) => d.entity === e.id) && !r.cleared.includes(e.id) && !r.prisoners.some((p) => p.entity === e.id));
  }
  private distance(id: number): number {
    const me = this.entities.find((e) => e.id === getState().role.entity);
    const t = this.entities.find((e) => e.id === id);
    return me && t ? Math.hypot(me.x - t.x, me.z - t.z) : Infinity;
  }
  /** The character under the mouse or finger. */
  private pick(reach = 34): number | null {
    let best: number | null = null;
    let bestD = reach * Math.max(1, 15 / this.zoom);
    for (const e of this.taggable()) {
      const [x, y] = this.project(e.x, 0.85, e.z);
      const d = Math.hypot((x - this.mouse.x) * 1.25, (y - this.mouse.y) * 0.8);
      if (d < bestD) {
        bestD = d;
        best = e.id;
      }
    }
    return best;
  }
  private cycleTarget() {
    const near = this.taggable().map((e) => ({ id: e.id, d: this.distance(e.id) })).filter((e) => e.d < TAG_RANGE).sort((a, b) => a.d - b.d);
    if (!near.length) return;
    const i = near.findIndex((e) => e.id === this.targetId);
    this.lockedId = near[(i + 1) % near.length].id;
    this.lockedAt = -1e9;
    this.mouse.movedAt = -1e9;
    sound.click();
  }
  private updateTarget(now: number) {
    let id: number | null = null;
    if (this.hunting) {
      if (this.lockedId !== null && (this.distance(this.lockedId) < TAG_RANGE + 1 || now - this.lockedAt < 1500)) id = this.lockedId;
      else if (now - this.mouse.movedAt < 2500) id = this.pick();
      if (id === null) {
        let best = TAG_RANGE;
        const me = this.entities.find((e) => e.id === getState().role.entity);
        for (const e of this.taggable()) {
          if (!me) break;
          const d = Math.hypot(e.x - me.x, e.z - me.z);
          const facing = ((e.x - me.x) * Math.cos(me.h) + (e.z - me.z) * Math.sin(me.h)) / (d || 1);
          const score = d * (1.5 - facing * 0.5);
          if (d < TAG_RANGE && score < best) {
            best = score;
            id = e.id;
          }
        }
      }
    }
    this.targetId = id;
    const e = id === null ? undefined : this.entities.find((x) => x.id === id);
    this.ring.visible = !!e;
    const state = !e ? 'none' : this.distance(e.id) <= TAG_RANGE ? 'ready' : 'far';
    if (e) {
      this.ring.position.set(e.x, 0.12, e.z);
      this.ring.scale.setScalar(1 + Math.sin(now * 0.008) * 0.05);
      this.ring.material.color.set(state === 'ready' ? '#ff5a3c' : '#8d97a0');
    }
    if (state !== getState().target) setState({ target: state });
  }
  private tryTag(id: number | null) {
    if (id !== null) void actions.tag(id);
  }

  private onEvent = (e: GameEvent) => {
    if (e.type === 'goof') {
      this.alerts.push({ x: e.x, z: e.z, at: performance.now(), text: 'Somebody’s goofing off!' });
      this.burst(e.x, e.z, 12, ['#ffb52e', '#fff3d9', '#ee8fa5']);
    }
    if (e.type === 'escape') {
      this.burst(e.x, e.z, 50, ['#ffb52e', '#fff3d9', '#9fe0b8']);
      if (getState().role.role === 'detective') this.alerts.push({ x: e.x, z: e.z, at: performance.now(), text: e.how === 'slipped' ? 'They slipped away!' : 'Jailbreak!' });
    }
    if (e.type !== 'tag') return;
    const t = this.entities.find((x) => x.id === e.entity);
    if (t) this.burst(t.x, t.z, e.hit ? 70 : 14, e.hit ? ['#ffb52e', '#e4553a', '#fff3d9', '#3fa08f', '#ee8fa5'] : ['#8d97a0', '#c8ccd0']);
    this.shake = e.hit ? 0.35 : 0.15;
    if (this.lockedId === e.entity) this.lockedId = null;
  };

  private burst(x: number, z: number, n: number, colors: string[]) {
    for (let i = 0; i < n; i++) {
      const slot = this.sparkData.length < 260 ? this.sparkData.length : Math.floor(Math.random() * 260);
      const a = Math.random() * Math.PI * 2;
      const v = 1 + Math.random() * 3;
      this.sparkData[slot] = { x, y: 0.9, z, vx: Math.cos(a) * v, vy: 3 + Math.random() * 5, vz: Math.sin(a) * v, life: 1.2 + Math.random() * 0.8, spin: Math.random() * 9 };
      this.sparks.setColorAt(slot, tint.set(colors[i % colors.length]));
    }
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
  }
  private updateSparks(dt: number) {
    this.sparkData.forEach((s, i) => {
      s.life -= dt;
      s.vy -= 11 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.05, s.y + s.vy * dt);
      s.z += s.vz * dt;
      if (s.y <= 0.05) s.vx = s.vz = 0;
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.spin + s.life * 7, s.spin * 2, s.life * 5);
      dummy.scale.setScalar(s.life > 0 ? Math.min(1, s.life * 3) : 0);
      dummy.updateMatrix();
      this.sparks.setMatrixAt(i, dummy.matrix);
    });
    this.sparks.count = this.sparkData.length;
    this.sparks.instanceMatrix.needsUpdate = true;
    if (this.sparkData.length && this.sparkData.every((s) => s.life <= 0)) this.sparkData.length = 0;
  }

  // ---- Labels ----

  /** World position to page pixels. */
  project(x: number, y: number, z: number): [number, number] {
    v.set(x, y, z).project(this.camera);
    return [(v.x * 0.5 + 0.5) * this.host.clientWidth, (-v.y * 0.5 + 0.5) * this.host.clientHeight];
  }
  private label(key: string, text: string, kind: string, x: number, y: number, z: number, clamp = false) {
    let el = this.labels.get(key);
    if (!el) {
      el = document.createElement('div');
      this.labelHost.appendChild(el);
      this.labels.set(key, el);
    }
    this.labelsUsed.add(key);
    let [px, py] = this.project(x, y, z);
    let edge = false;
    if (clamp) {
      const mx = kind === 'alert' || kind === 'deliver' ? Math.min(140, this.host.clientWidth * 0.36) : Math.min(80, this.host.clientWidth * 0.16);
      let cx = Math.max(mx, Math.min(this.host.clientWidth - mx, px));
      let cy = Math.max(60, Math.min(this.host.clientHeight - 60, py));
      // Keep clear of the panels, leaving by the nearest side that faces the middle of the screen.
      for (const p of this.panels) {
        if (cx < p.left - mx || cx > p.right + mx || cy < p.top - 30 || cy > p.bottom + 30) continue;
        const down = p.top < this.host.clientHeight / 2;
        const toY = down ? p.bottom + 30 : p.top - 30;
        const centred = Math.abs((p.left + p.right) / 2 - this.host.clientWidth / 2) < 40;
        const toX = p.left < this.host.clientWidth / 2 ? p.right + mx : p.left - mx;
        if (centred || Math.abs(toY - cy) < Math.abs(toX - cx)) cy = toY;
        else cx = toX;
      }
      // Two errands in the same direction would print on top of each other.
      const step = cy < this.host.clientHeight / 2 ? 27 : -27;
      for (let i = 0; i < 4 && this.placed.some((p) => Math.abs(p.x - cx) < 105 && Math.abs(p.y - cy) < 26); i++) cy += step;
      this.placed.push({ x: cx, y: cy });
      edge = Math.abs(cx - px) > 1 || Math.abs(cy - py) > 1;
      if (edge) el.style.setProperty('--point', `${Math.atan2(py - cy, px - cx)}rad`);
      px = cx;
      py = cy;
    }
    const cls = `label ${kind}${edge ? ' edge' : ''}`;
    if (el.className !== cls) el.className = cls;
    if (el.textContent !== text) el.textContent = text;
    el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
  }
  private readonly placed: { x: number; y: number }[] = [];
  private panels: DOMRect[] = [];
  private panelsAt = 0;
  private measurePanels(now: number) {
    if (now - this.panelsAt < 400) return;
    this.panelsAt = now;
    this.panels = [...document.querySelectorAll('.hud .timer, .hud .card, .roster, .briefing, .action > *, .pad, .minimap, .stamina')].map((e) => e.getBoundingClientRect());
  }
  private sweepLabels() {
    for (const [key, el] of this.labels) {
      if (this.labelsUsed.has(key)) continue;
      el.remove();
      this.labels.delete(key);
    }
    this.labelsUsed.clear();
    this.placed.length = 0;
  }

  // ---- Frame ----

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    this.pace(now - this.last);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const s = getState();
    const { room, role } = s;
    const phase = room?.phase ?? 'lobby';
    const isLive = phase !== 'lobby' && !!room?.round;

    this.visit(isLive ? room.round!.map : (room?.settings.map ?? 'square'));
    if (isLive !== this.wasPlaying) {
      this.wasPlaying = isLive;
      this.crowd.forget();
      this.sleuth.forget();
      this.keys.clear();
      this.alerts = [];
    }

    if (!this.inRound && this.stick.pointer !== null) this.stick.end();
    if (!this.inRound) this.fingers.clear();
    this.awake.want(isLive);

    let list: EntityState[];
    if (isLive) {
      this.crowd.setOutfit(room.round!.outfit, this.map);
      if (this.inRound) {
        const dir = this.direction();
        live.sprint = room.settings.sprint;
        live.advance(dt, dir, this.running, () => {
          const p = this.pressed;
          this.pressed = Press.None;
          return p;
        });
      }
      list = live.view(now, role.entity);
    } else {
      this.crowd.setOutfit(this.extrasOutfit, this.map);
      list = this.stroll(dt);
    }
    this.entities = list;

    const detectives = new Set(isLive ? room.round!.detectives.map((d) => d.entity) : []);
    this.crowd.draw(list.filter((e) => !detectives.has(e.id)), now / 1000, dt);
    this.sleuth.draw(list.filter((e) => detectives.has(e.id)), now / 1000, dt);

    const left = phase === 'playing' ? live.timeLeft / room!.settings.duration : phase === 'reveal' ? 0.12 : 1;
    this.scenery.animate(now / 1000, Math.min(1, left));
    const dusk = phase === 'playing' ? 0.08 + (1 - left) * 0.85 : phase === 'reveal' ? 0.9 : phase === 'countdown' ? 0.08 : 0.42;
    this.dusk += (dusk - this.dusk) * (1 - Math.exp(-dt * 1.6));
    this.scenery.setDusk(this.dusk);
    sound.setTension(phase === 'playing' && live.timeLeft < 30);

    this.moveCamera(dt, now, list);
    this.measurePanels(now);
    this.updateHud(now, list);
    this.updateTarget(now);
    this.updateSparks(dt);
    this.sweepLabels();
    this.updateMinimap(now, list);
    this.renderer.render(this.scene, this.camera);
  };
  private dusk = 0.42;

  private stroll(dt: number): EntityState[] {
    const t = this.extras;
    this.extrasCarry = Math.min(this.extrasCarry + dt, 0.2);
    while (this.extrasCarry >= DT) {
      this.extrasCarry -= DT;
      this.extrasBefore = t.bodies.map((b) => ({ x: b.x, z: b.z }));
      t.stepNpcs();
      t.separate();
    }
    const k = this.extrasCarry / DT;
    return t.bodies.map((b, id) => {
      const a = this.extrasBefore[id];
      return { id, act: visibleAct(this.world, b), h: b.h, x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
    });
  }

  private moveCamera(dt: number, now: number, list: EntityState[]) {
    const { room, role } = getState();
    const phase = room?.phase ?? 'lobby';
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const wide = w > 900;
    // Upright phones would otherwise show a sliver of the square.
    const fit = Math.max(1, (0.76 * h) / w);
    // Results slide in from the side, or from below when there is no room at the side.
    const sheet = w < h || w <= 640;
    let tx: number;
    let tz: number;
    let zoom = this.userZoom;
    /** Where on screen the subject sits, so panels do not cover it: fraction of width from centre. */
    let shift = 0;
    let raise = 0;
    let ease = 6;

    if (phase === 'lobby') {
      tx = Math.sin(now * 0.00006) * 4 - 1;
      tz = Math.cos(now * 0.00005) * 4 - 1;
      zoom = 19;
      shift = wide ? 0.17 : 0;
      ease = 1.5;
    } else if (phase === 'reveal') {
      [tx, tz, zoom] = this.tour(now, list);
      if (sheet) raise = 0.27;
      else shift = wide ? -0.17 : -0.25;
      ease = 2.6;
    } else {
      this.revealStartedAt = 0;
      const me = role.entity === null ? undefined : list.find((e) => e.id === role.entity);
      if (me) {
        tx = me.x;
        tz = me.z;
        this.free.set(tx, 0, tz);
        ease = 7;
      } else {
        // Spectators float around with the same keys.
        const d = this.direction();
        if (d) {
          const a = ((d - 1) * Math.PI) / 4;
          const speed = DETECTIVE_SPEED * 3.6 * dt;
          this.free.x = Math.max(-this.world.half, Math.min(this.world.half, this.free.x + Math.cos(a) * speed));
          this.free.z = Math.max(-this.world.half, Math.min(this.world.half, this.free.z + Math.sin(a) * speed));
        }
        tx = this.free.x;
        tz = this.free.z;
        zoom = Math.max(this.userZoom, 18);
      }
    }
    const k = 1 - Math.exp(-dt * ease);
    this.focus.x += (tx - this.focus.x) * k;
    this.focus.z += (tz - this.focus.z) * k;
    this.zoom += (zoom - this.zoom) * (1 - Math.exp(-dt * 5));
    this.shift += (shift - this.shift) * (1 - Math.exp(-dt * 3));

    this.raise += (raise - this.raise) * (1 - Math.exp(-dt * 3));

    const halfH = (this.zoom * fit) / 2;
    const halfW = (halfH * w) / h;
    const off = this.shift * halfW * 2;
    this.shake = Math.max(0, this.shake - dt);
    const jolt = this.shake * 0.35;
    this.camera.left = -halfW - off;
    this.camera.right = halfW - off;
    const drop = this.raise * halfH * 2;
    this.camera.top = halfH - drop + Math.sin(now * 0.07) * jolt;
    this.camera.bottom = -halfH - drop + Math.sin(now * 0.07) * jolt;
    this.camera.position.copy(TO_CAMERA).multiplyScalar(70).add(v.set(this.focus.x, 0.6, this.focus.z));
    this.camera.lookAt(this.focus.x, 0.6, this.focus.z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  private shift = 0;
  private raise = 0;

  /** Visits every undercover player in turn, then pulls back to show them all. */
  private tour(now: number, list: EntityState[]): [number, number, number] {
    const { reveal } = getState();
    if (!reveal) return [this.focus.x, this.focus.z, 15];
    if (!this.revealStartedAt) {
      this.revealStartedAt = now;
      this.revealStep = -1;
    }
    const stops = reveal.players.filter((p) => p.role === 'undercover' && list.some((e) => e.id === p.entity));
    const step = Math.floor((now - this.revealStartedAt - 900) / 2600);
    if (step !== this.revealStep) {
      this.revealStep = step;
      const p = stops[step];
      setState({ spotlight: p?.id ?? null });
      if (p) {
        const e = list.find((x) => x.id === p.entity)!;
        this.burst(e.x, e.z, 40, ['#ffb52e', '#fff3d9', '#ee8fa5', '#3fa08f']);
        sound.spotlight();
      }
    }
    if (step < 0) return [this.focus.x, this.focus.z, 14];
    const p = stops[step];
    if (!p) return [0, 1, 32];
    const e = list.find((x) => x.id === p.entity)!;
    return [e.x, e.z, 9];
  }

  private updateHud(now: number, list: EntityState[]) {
    const { room, role, reveal } = getState();
    const phase = room?.phase ?? 'lobby';
    const me = role.entity === null ? undefined : list.find((e) => e.id === role.entity);
    this.mine.visible = this.reach.visible = false;
    let prompt = null as ReturnType<typeof getState>['prompt'];
    let progress = null as ReturnType<typeof getState>['progress'];

    if (phase === 'reveal' && reveal) {
      // Names come off one by one as the camera gets there.
      reveal.players.forEach((p) => {
        const e = list.find((x) => x.id === p.entity);
        const order = reveal.players.filter((q) => q.role === 'undercover').indexOf(p);
        if (e && (p.role === 'detective' || this.revealStep >= order)) this.label(`r${p.id}`, p.name, `name ${p.fate}`, e.x, 1.95, e.z);
      });
    }
    if (this.inRound && room?.round) {
      if (phase === 'countdown') this.roundStartedAt = now;
      for (const id of room.round.cleared) {
        const e = list.find((x) => x.id === id);
        if (e) this.label(`c${id}`, '✓', 'cleared', e.x, 1.85, e.z);
      }
      for (const p of room.round.prisoners) {
        const e = list.find((x) => x.id === p.entity);
        if (e) this.label(`p${p.entity}`, p.name, 'name caught', e.x, 1.95, e.z);
      }
      this.jailSigns(role.role);
      if (me && role.role === 'undercover') {
        this.mine.visible = true;
        this.mine.position.set(me.x, 0.1, me.z);
        if (now - this.roundStartedAt < 6000) this.label('you', 'You', 'you', me.x, 1.9, me.z);
        const body = live.me;
        if (body?.stage === Stage.Acting) {
          const k = kindInfo(this.world.slots[body.slot].kind);
          const value = Math.min(1, body.t / k.duration);
          progress = { value: Math.round(value * 50) / 50, label: k.label, seated: !!k.seated };
        } else if (body?.stage === Stage.Free) {
          const s = this.world.findSlot(me.x, me.z, (id) => this.occupied(id, me.id));
          const rescue = s?.kind === this.world.jail?.kind && room.round.prisoners.some((p) => p.jailed);
          if (s) prompt = { label: rescue ? `Let them out of ${this.world.jail!.name}` : kindInfo(s.kind).label, rescue, onList: role.objectives.some((o) => o.kind === s.kind && !o.done) };
        }
        for (const o of live.custody ? [] : role.objectives) {
          if (o.done || (body?.stage === Stage.Acting && this.world.slots[body.slot].kind === o.kind)) continue;
          let best: Slot | null = null;
          let bestD = Infinity;
          for (const s of this.world.slots) {
            if (s.kind !== o.kind) continue;
            // Prefer a free one, and do not flicker between two that are equally near.
            const d = Math.hypot(s.x - me.x, s.z - me.z) + (this.occupied(s.id, me.id) ? 8 : 0) - (this.marks.get(o.kind) === s.id ? 0.8 : 0);
            if (d < bestD) {
              best = s;
              bestD = d;
            }
          }
          if (best) {
            this.marks.set(o.kind, best.id);
            this.label(`o${o.kind}`, kindInfo(o.kind).place, 'errand', best.x, 2.3, best.z, true);
          }
        }
      }
      // The detective is told where it happened. By the time they get there, the clown has moved on.
      this.alerts = this.alerts.filter((a) => now - a.at < 4000);
      if (role.role !== 'undercover' && phase === 'playing') {
        for (const a of this.alerts) this.label(`g${a.at}`, a.text, 'alert', a.x, 2.2, a.z, true);
      }
      if (me && role.role === 'detective' && phase === 'playing') {
        this.reach.visible = true;
        this.reach.position.set(me.x, 0.1, me.z);
      }
    }
    const s = getState();
    if (prompt?.label !== s.prompt?.label || prompt?.onList !== s.prompt?.onList || prompt?.rescue !== s.prompt?.rescue) setState({ prompt });
    const custody = { state: live.custody, slip: Math.ceil(live.slip) };
    if (custody.state !== s.custody.state || custody.slip !== s.custody.slip) setState({ custody });
    const stamina = { level: Math.round(((live.me?.stamina ?? STAMINA) / STAMINA) * 40) / 40, winded: live.me?.winded ?? false };
    if (stamina.level !== s.stamina.level || stamina.winded !== s.stamina.winded) setState({ stamina });
    const camp = Math.ceil(live.camp);
    if (camp !== s.camp) setState({ camp });
    const giggle = { left: Math.ceil(live.giggle), rest: Math.ceil(live.rest) };
    if (giggle.left !== s.giggle.left || giggle.rest !== s.giggle.rest) setState({ giggle });
    if (progress?.value !== s.progress?.value || progress?.label !== s.progress?.label) setState({ progress });
  }
  private readonly marks = new Map<string, number>();

  /** Points free players at the jail when there is somebody to rescue, and the detective when there is somebody to deliver. */
  private jailSigns(role: string) {
    const { jail } = this.world;
    const prisoners = getState().room?.round?.prisoners ?? [];
    if (!jail || !prisoners.length) return;
    const inside = prisoners.filter((p) => p.jailed).length;
    const { x, z } = jail.door;
    if (role === 'detective' && prisoners.length > inside) this.label('jail', `Take them to ${jail.name}`, 'deliver', x, 2.2, z, true);
    if (role === 'undercover' && inside && !live.custody) this.label('jail', `Free ${inside === 1 ? prisoners.find((p) => p.jailed)!.name : `${inside} friends`}`, 'deliver', x, 2.2, z, true);
  }

  /** Shows the viewer themselves, the detectives, and places. Undercover friends are never on it. */
  private updateMinimap(now: number, list: EntityState[]) {
    const canvas = controls.minimap;
    const { room, role } = getState();
    if (!canvas || !room?.round || now - this.minimapAt < 50) return;
    this.minimapAt = now;
    const dots: Dot[] = [];
    if (this.world.jail) dots.push({ ...this.world.jail.door, kind: 'jail' });
    if (role.role === 'undercover' && !live.custody) {
      for (const o of role.objectives) {
        const s = o.done ? undefined : this.world.slots[this.marks.get(o.kind) ?? -1];
        if (s) dots.push({ x: s.x, z: s.z, kind: 'errand' });
      }
    }
    if (role.role !== 'undercover') for (const a of this.alerts) dots.push({ x: a.x, z: a.z, kind: 'alert' });
    for (const d of room.round.detectives) {
      const e = d.entity === role.entity ? undefined : list.find((x) => x.id === d.entity);
      if (e) dots.push({ x: e.x, z: e.z, kind: 'detective' });
    }
    const me = role.entity === null ? undefined : list.find((e) => e.id === role.entity);
    if (me) dots.push({ x: me.x, z: me.z, kind: 'me' });
    this.minimap.draw(canvas, this.world, dots, now);
  }

  /** Whether somebody is visibly using a spot. Worked out from the picture alone. */
  private occupied(slot: number, me: number): boolean {
    const s = this.world.slots[slot];
    return this.entities.some((e) => e.id !== me && e.act >= Act.Sit && e.act <= Act.Play && Math.hypot(e.x - s.px, e.z - s.pz) < 0.35);
  }

  /** For automated tests only. */
  debug() {
    const { role } = getState();
    return {
      me: role.entity,
      map: this.map,
      zoom: this.userZoom,
      target: this.targetId,
      rest: live.rest,
      entities: this.entities.map((e) => ({ ...e, screen: this.project(e.x, 0.85, e.z) })),
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }
}

const v = new THREE.Vector3();
const tint = new THREE.Color();
const dummy = new THREE.Object3D();
