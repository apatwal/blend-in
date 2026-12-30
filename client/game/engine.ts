import * as THREE from 'three';
import { crosshairAim, shotTarget } from '../../shared/assassin-aim';
import { ASSASSIN_EYE_HEIGHT, ASSASSIN_NPC_HIT_COOLDOWN, ASSASSIN_SHOT_COOLDOWN, CARRY_HEIGHT, DETECTIVE_SPEED, DT, LIFT_RANGE, STAMINA, TAG_RANGE, VENT_RANGE, VENT_SECONDS } from '../../shared/constants';
import { Act, isBusy, kindInfo, type Slot } from '../../shared/map';
import { worldOf, type MapId } from '../../shared/maps';
import { FULL_FORCE, Press, THROW } from '../../shared/protocol';
import { DIR_ANGLE, dirOf, Stage, visibleAct, wrap, type Dir } from '../../shared/sim';
import type { EntityState } from '../../shared/snapshot';
import { Town, withinReach } from '../../shared/town';
import { actions, live, onGameEvent, type VisualEvent } from '../net';
import { getState, learn, ownDetective, setState } from '../store';
import { Rig } from './camera';
import { Awake, buzz, controls, isTouch, Stick, watchInputKind } from './controls';
import { GalleryScenery } from './gallery';
import { Minimap, type Dot } from './minimap';
import { Mouse } from './mouse';
import { MuseumScenery } from './museum';
import { People } from './people';
import type { Scenery } from './scenery';
import { SchoolScenery } from './school';
import { sound } from './sound';
import { SquareScenery } from './square';

/** Radians per pixel of a finger. The mouse has its own. */
const FINGER_SPEED = 0.0075;
/** Two fingers landing within this many milliseconds are a pinch. Any later, and each has a job of its own. */
const TOGETHER = 220;
/** Pixels a finger has to turn the camera before it counts as knowing how. */
const TURNED = 60;
const ASSASSIN_CAMERA_LENGTH = 3.6;
const ASSASSIN_MAX_PITCH = 0.55;
/** Vertical field of view, and the least the horizontal one may be: upright phones would otherwise see a sliver. */
const FOV = 60;
const LEAST_WIDE = 50;
const NEAR = 0.1;
const RAD = Math.PI / 180;
/** Milliseconds of holding the key that still count as a tap, and then those until a throw is as hard as it gets. */
const TAP = 220;
const WIND_UP = 900;
/** People landing can be heard from this far away. */
const THUD_NOISE = 16;
/** Vents can be heard from this far away. */
const VENT_NOISE = 18;
/** Milliseconds that a detective's markers stay up. */
const ALERT_TIME = 7000;
/**
 * A detective looks down on the place from the south-east, through a long lens: hardly any
 * perspective, and no turning. Steep enough to see over walls. The span is how many metres fit
 * on the screen from top to bottom.
 */
const ABOVE = { yaw: -Math.PI * 0.75, pitch: 0.92, fov: 26, span: 18, least: 9, most: 30 };
/** Names over heads are readable from this far away. */
const LABEL_RANGE = 14;
const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; spin: number }

/** Draws the world and turns keys and clicks into intentions. The server decides what they amount to. */
export class Engine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, NEAR, 400);
  /** What the player looks around with. */
  private readonly rig = new Rig();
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

  /** What the camera is looking at when it is not in the player's hands. */
  private readonly focus = new THREE.Vector3(0, 1, 0);
  private readonly pose = { distance: 46, yaw: 0, pitch: 0.75 };
  private readonly free = new THREE.Vector3();
  private wasPlaying = false;
  private roundNumber: number | undefined;
  private lastShot = -Infinity;
  /** The character the camera last sat behind. */
  private following: number | null = null;

  private readonly keys = new Set<string>();
  private pressed = 0;
  /** When winding up for a throw began, or 0. */
  private windUp = 0;
  /** What everybody was up to a frame ago, as far as it makes a noise. */
  private readonly loose = new Map<number, Act>();
  /** Where somebody was goofing off a moment ago. */
  private alerts: { x: number; z: number; at: number; duration: number; text: string }[] = [];
  private readonly minimap = new Minimap();
  private minimapAt = 0;
  private readonly mouse: Mouse;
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
  /** Points at the marked character, over everybody's heads. */
  private readonly arrow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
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
    this.renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' });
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

    const flat = (inner: number, outer: number, color: string, opacity: number) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 40).rotateX(-Math.PI / 2) as THREE.BufferGeometry,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      );
      m.visible = false;
      m.renderOrder = 2;
      this.scene.add(m);
      return m;
    };
    this.ring = flat(0.46, 0.62, '#ffb52e', 0.95);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false }));
    this.arrow.renderOrder = 3;
    this.arrow.visible = false;
    this.scene.add(this.arrow);
    this.reach = flat(TAG_RANGE - 0.06, TAG_RANGE, '#fff6df', 0.4);

    this.sparks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.11), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 260);
    this.sparks.count = 0;
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);

    const { signal } = this.abort;
    addEventListener('keydown', this.onKey, { signal });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyF') this.grab(false);
    }, { signal });
    addEventListener('blur', () => {
      this.keys.clear();
      this.windUp = 0;
    }, { signal });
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
    controls.shoot = this.shoot;
    controls.goof = this.goof;
    controls.grab = this.grab;
    controls.next = () => this.cycleTarget();
    controls.vent = this.vent;
    controls.look = (right, down) => { if (!this.above) this.look(right * FINGER_SPEED, down * FINGER_SPEED); };
    this.mouse = new Mouse(host, signal);
    this.mouse.onLook = this.look;
    this.mouse.onPoint = () => { this.lockedId = null; };
    this.mouse.onClick = () => {
      // A click on nobody is not a guess at whoever happens to be nearest.
      if (this.hunting) this.tryTag(this.pointedAt());
      else if (this.assassin) this.shoot();
      else this.act();
    };
    host.addEventListener('pointermove', (e) => { if (isTouch(e)) this.touchMove(e); }, { signal });
    host.addEventListener('pointerdown', (e) => { if (isTouch(e)) this.touchStart(e); }, { signal });
    host.addEventListener('pointerup', (e) => this.touchEnd(e, true), { signal });
    host.addEventListener('pointercancel', (e) => this.touchEnd(e, false), { signal });
    // Walking starts near the edge of the screen, where iPhones would take it for "back".
    host.addEventListener('touchstart', (e) => { if (this.inRound && e.cancelable) e.preventDefault(); }, { signal, passive: false });
    document.addEventListener('visibilitychange', () => {
      const hidden = document.visibilityState === 'hidden';
      if (!hidden || getState().touch) sound.pause(hidden);
    }, { signal });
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
    if (!this.sceneries.has(id)) this.sceneries.set(id, new { square: SquareScenery, school: SchoolScenery, museum: MuseumScenery, gallery: GalleryScenery }[id](this.scene));
    this.scenery = this.sceneries.get(id)!;
    for (const s of this.sceneries.values()) s.group.visible = s === this.scenery;
    this.scenery.enter();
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
  /** Detectives see the place from above. */
  private get above() {
    return this.inRound && getState().role.role === 'detective';
  }
  private get assassin() {
    const room = getState().room;
    return room?.mode === 'assassin' && room.round !== null;
  }
  /** The way that "up" on the screen, or straight ahead, points in the world. */
  private get heading() {
    return this.above ? ABOVE.yaw : this.rig.yaw;
  }
  private get hunting() {
    const s = getState();
    return s.room?.phase === 'playing' && s.role.role === 'detective' && ownDetective(s)?.guessesLeft !== 0;
  }

  // ---- Input ----

  private look = (right: number, down: number) => {
    this.rig.look(right, down, this.assassin ? ASSASSIN_MAX_PITCH : undefined);
  };

  private onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!this.inRound) return;
    if (e.code === 'Escape') return this.mouse.free();
    if (e.code in MOVE_KEYS || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code in MOVE_KEYS || ['Space', 'Tab', 'KeyE', 'KeyF', 'KeyQ', 'KeyV'].includes(e.code) || (e.code === 'KeyG' && this.assassin)) this.mouse.grab();
    if (e.code === 'KeyE' && this.ventTo !== null) this.vent();
    else if (e.code === 'KeyE' || (e.code === 'Space' && this.hunting)) this.act();
    else if (e.code === 'Space' && this.assassin) this.shoot();
    else if (e.code === 'Space' || (e.code === 'KeyG' && this.assassin)) this.goof();
    if ((e.code === 'KeyQ' || e.code === 'Tab') && this.hunting) this.cycleTarget();
    if (e.code === 'KeyF') this.grab(true);
    if (e.code === 'KeyV' && !this.above && !this.assassin) this.rig.toggle();
  };

  private shoot = () => {
    const { room, role, shotWait } = getState();
    const now = performance.now();
    if (room?.phase !== 'playing' || role.role !== 'assassin' || !live.me || live.me.goof > 0 || shotWait || now - this.lastShot < ASSASSIN_SHOT_COOLDOWN * 1000) return;
    this.lastShot = now;
    const { x, y, z } = this.camera.position;
    const { x: dx, y: dy, z: dz } = this.camera.getWorldDirection(v);
    const targets = this.entities.filter((e) => e.id !== role.entity).map((e) => shotTarget(this.world, e));
    const { yaw, pitch } = crosshairAim(this.world, { x, y, z, dx, dy, dz }, live.me, targets);
    void actions.shoot(yaw, pitch);
  };

  private act = () => {
    const { role } = getState();
    if (this.hunting) this.tryTag(this.targetId);
    else if (this.inRound && (role.role === 'undercover' || (role.role === 'assassin' && live.me))) {
      this.pressed = Press.Interact;
      if (getState().prompt) sound.interact();
    }
  };

  /** Picks somebody up when pressed. With somebody overhead, a tap puts them down and holding on throws them. */
  private grab = (down: boolean) => {
    if (getState().room?.phase !== 'playing') return;
    const full = live.hands >= 0;
    if (down) {
      if (full) this.windUp = performance.now();
      else if (getState().hands.can) this.pressed = Press.Grab;
      return;
    }
    if (!this.windUp) return;
    const { force } = this;
    this.windUp = 0;
    if (full) this.pressed = force ? THROW * Math.max(1, Math.round(force * FULL_FORCE)) : Press.Grab;
  };
  /** How hard a throw would be right now, 0..1. */
  private get force() {
    return this.windUp ? Math.max(0, Math.min(1, (performance.now() - this.windUp - TAP) / WIND_UP)) : 0;
  }
  /** Where a throw goes: the way the camera looks or, seen from above, towards the mouse. */
  private aim(): Dir {
    if (!this.above) return dirOf(this.rig.yaw);
    const me = this.myself;
    const at = me && this.mouse.pointer && this.ground(this.mouse.pointer.x, this.mouse.pointer.y);
    return me && at ? dirOf(Math.atan2(at.z - me.z, at.x - me.x)) : 0;
  }

  /** The vent that the one underfoot would lead to, if any. */
  private ventTo: number | null = null;
  private vent = () => {
    if (this.ventTo !== null) void actions.vent(this.ventTo);
  };

  private goof = () => {
    const { room, role } = getState();
    if (room?.phase === 'playing' && live.rest <= 0 && (role.role === 'undercover' || (role.role === 'assassin' && live.me))) this.pressed = Press.Goof;
  };

  // The left side of the screen walks, the rest looks around. A tap marks a character and two fingers zoom.
  private touchStart(e: PointerEvent) {
    if (!this.inRound) return;
    e.preventDefault();
    this.host.setPointerCapture(e.pointerId);
    const now = performance.now();
    // The other thumb may be looking around already.
    const [other, third] = this.fingers.values();
    const free = !other || (!third && now - other.at > TOGETHER);
    if (this.stick.pointer === null && free && e.clientX < this.host.clientWidth * 0.55) {
      this.stick.start(e.pointerId, e.clientX, e.clientY);
      this.stickTap = { x: e.clientX, y: e.clientY, at: now };
      return;
    }
    if (this.stick.pointer !== null && !this.stick.engaged && (this.above || now - this.stickTap.at < TOGETHER)) {
      // A second finger before the first has gone anywhere: this is a pinch, not a walk.
      const { x, y, at } = this.stickTap;
      this.fingers.set(this.stick.pointer, { x, y, x0: x, y0: y, at });
      this.stick.end();
    }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: now });
    this.pinch = this.spread();
  }
  private stickTap = { x: 0, y: 0, at: 0 };

  private touchMove(e: PointerEvent) {
    if (e.pointerId === this.stick.pointer) {
      this.stick.move(e.clientX, e.clientY);
      if (this.stick.engaged) learn('walk');
      return;
    }
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (this.fingers.size === 1 && !this.above) {
      controls.look(e.clientX - f.x, e.clientY - f.y);
      if (Math.abs(e.clientX - f.x0) > TURNED) learn('look');
    }
    f.x = e.clientX;
    f.y = e.clientY;
    const now = this.spread();
    if (now && this.pinch) {
      this.zoomBy(this.pinch / now);
      if (!this.assassin) learn('zoom');
    }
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
  private span = ABOVE.span;
  private zoomBy(factor: number) {
    if (this.assassin) return;
    if (this.above) this.span = Math.max(ABOVE.least, Math.min(ABOVE.most, this.span * factor));
    else this.rig.zoomBy(factor);
  }

  /** Fingers are blunt, so a tap only marks somebody. Tagging them takes the button. Undercover, it picks up whoever is close enough. */
  private mark(x: number, y: number) {
    if (!this.hunting && !getState().hands.can) return;
    const id = this.pick(x, y, 46);
    if (id === null) return;
    if (!this.hunting) {
      if (this.distance(id) < LIFT_RANGE + 0.3) this.grab(true);
      return;
    }
    this.lockedId = id;
    this.lockedAt = performance.now();
    sound.click();
    buzz(8);
    learn('mark');
  }

  private get running() {
    return controls.run || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  /** Held keys, or the stick, as a direction in the world. "Up" is wherever the camera looks. */
  private direction(): Dir {
    let { angle } = this.stick;
    if (angle === null) {
      let right = 0;
      let ahead = 0;
      for (const k of this.keys) {
        const m = MOVE_KEYS[k];
        if (m) {
          right += m[0];
          ahead += m[1];
        }
      }
      if (!right && !ahead) return 0;
      angle = Math.atan2(Math.sign(right), Math.sign(ahead));
    }
    return dirOf(this.heading + angle);
  }

  private resize = () => {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.sharpness));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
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
    if (this.slow > 70) {
      if (Math.min(this.sharpness, devicePixelRatio) > 1) {
        this.sharpness = Math.max(1, Math.min(this.sharpness, devicePixelRatio) - 0.35);
        this.resize();
      } else this.renderer.shadowMap.autoUpdate = false;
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
    return me && t ? this.world.gap(me, t) : Infinity;
  }
  private get myself(): EntityState | undefined {
    const { entity } = getState().role;
    return entity === null ? undefined : this.entities.find((e) => e.id === entity);
  }
  /** Taggable characters that are not behind a wall. */
  private suspects(): EntityState[] {
    const me = this.myself;
    return me ? this.taggable().filter((e) => this.world.sees(me.x, me.z, e.x, e.z)) : [];
  }
  /** The character under a detective's mouse. */
  private pointedAt(): number | null {
    const at = this.mouse.pointer;
    return at ? this.pick(at.x, at.y, 10) : null;
  }
  /** The character at a spot on the screen. `blunt` is how many pixels off still counts. */
  private pick(atX: number, atY: number, blunt: number): number | null {
    let best: number | null = null;
    let bestScore = Infinity;
    for (const e of this.taggable()) {
      const [x, y, depth] = this.project(e.x, 0.85, e.z);
      if (depth <= 0) continue;
      /** Pixels to a metre, over there. */
      const scale = this.host.clientHeight / (2 * depth * Math.tan((this.camera.fov / 2) * RAD));
      const off = Math.hypot((x - atX) / (scale * 0.42 + blunt), (y - atY) / (scale * 0.95 + blunt));
      // Of two people in line, the one in front.
      const score = off + depth * 0.03;
      if (off < 1 && score < bestScore) {
        bestScore = score;
        best = e.id;
      }
    }
    return best;
  }
  private cycleTarget() {
    const near = this.suspects().map((e) => ({ id: e.id, d: this.distance(e.id) })).filter((e) => e.d < TAG_RANGE).sort((a, b) => a.d - b.d);
    if (!near.length) return;
    const i = near.findIndex((e) => e.id === this.targetId);
    this.lockedId = near[(i + 1) % near.length].id;
    this.lockedAt = -1e9;
    sound.click();
  }
  private updateTarget(now: number) {
    let id: number | null = null;
    if (this.hunting) {
      if (this.lockedId !== null && (this.distance(this.lockedId) < TAG_RANGE + 1 || now - this.lockedAt < 1500)) id = this.lockedId;
      else if (now - (this.mouse.pointer?.since ?? -1e9) < 2500) id = this.pointedAt();
      const me = this.myself;
      if (id === null && me) {
        // Nobody in particular: whoever is nearest, and preferably in front.
        let best = TAG_RANGE;
        for (const e of this.suspects()) {
          const d = this.world.gap(e, me);
          const ahead = ((e.x - me.x) * Math.cos(me.h) + (e.z - me.z) * Math.sin(me.h)) / (d || 1);
          const score = d * (1.5 - ahead * 0.5);
          if (d < TAG_RANGE && score < best) {
            best = score;
            id = e.id;
          }
        }
      }
    }
    this.targetId = id;
    const e = id === null ? undefined : this.entities.find((x) => x.id === id);
    this.ring.visible = this.arrow.visible = !!e;
    const me = this.myself;
    const state = !e || !me ? 'none' : this.distance(e.id) > TAG_RANGE ? 'far' : this.world.sees(me.x, me.z, e.x, e.z) ? 'ready' : 'walled';
    if (e) {
      const floor = this.world.floorAt(e.x, e.z);
      this.ring.position.set(e.x, floor + 0.12, e.z);
      this.ring.scale.setScalar(1 + Math.sin(now * 0.008) * 0.05);
      this.arrow.position.set(e.x, floor + 2.12 + Math.sin(now * 0.006) * 0.05, e.z);
      this.arrow.rotation.y = now * 0.002;
      for (const m of [this.ring, this.arrow]) m.material.color.set(state === 'ready' ? '#ff5a3c' : '#8d97a0');
    }
    if (state !== getState().target) setState({ target: state });
  }
  private tryTag(id: number | null) {
    if (id !== null) void actions.tag(id);
  }

  private onEvent = (e: VisualEvent) => {
    if (e.type === 'npc-hit') {
      this.alerts.push({ x: e.x, z: e.z, at: performance.now(), duration: ASSASSIN_NPC_HIT_COOLDOWN * 1000, text: 'NPC shot here' });
    }
    if (e.type === 'goof') {
      this.alerts.push({ x: e.x, z: e.z, at: performance.now(), duration: ALERT_TIME, text: 'Somebody’s goofing off!' });
      this.burst(e.x, e.z, 12, ['#ffb52e', '#fff3d9', '#ee8fa5']);
    }
    if (e.type === 'escape') {
      this.burst(e.x, e.z, 50, ['#ffb52e', '#fff3d9', '#9fe0b8']);
      if (getState().role.role === 'detective') this.alerts.push({ x: e.x, z: e.z, at: performance.now(), duration: ALERT_TIME, text: e.how === 'slipped' ? 'They slipped away!' : 'Jailbreak!' });
    }
    if (e.type === 'vent') {
      // Both lids rattle. Whoever is near the second one has a moment to look innocent.
      [e.from, e.to].forEach((i, late) => setTimeout(() => {
        const at = this.world.vents[i];
        const me = this.myself;
        const near = me ? 1 - Math.hypot(me.x - at.x, me.z - at.z) / VENT_NOISE : 0.3;
        if (near > 0) sound.vent(near);
        this.burst(at.x, at.z, 16, ['#aab4bf', '#d8d2c4', '#8b95a1']);
      }, late * VENT_SECONDS * 350));
    }
    if (e.type !== 'tag') return;
    const t = this.entities.find((x) => x.id === e.entity);
    if (t) this.burst(t.x, t.z, e.hit ? 70 : 14, e.hit ? ['#ffb52e', '#e4553a', '#fff3d9', '#3fa08f', '#ee8fa5'] : ['#8d97a0', '#c8ccd0']);
    this.shake = e.hit ? 0.35 : 0.15;
    if (this.lockedId === e.entity) this.lockedId = null;
  };

  private burst(x: number, z: number, n: number, colors: string[]) {
    const y = this.world.floorAt(x, z) + 0.9;
    for (let i = 0; i < n; i++) {
      const slot = this.sparkData.length < 260 ? this.sparkData.length : Math.floor(Math.random() * 260);
      const a = Math.random() * Math.PI * 2;
      const v = 1 + Math.random() * 3;
      this.sparkData[slot] = { x, y, z, vx: Math.cos(a) * v, vy: 3 + Math.random() * 5, vz: Math.sin(a) * v, life: 1.2 + Math.random() * 0.8, spin: Math.random() * 9 };
      this.sparks.setColorAt(slot, tint.set(colors[i % colors.length]));
    }
    if (this.sparks.instanceColor) this.sparks.instanceColor.needsUpdate = true;
  }
  private updateSparks(dt: number) {
    this.sparkData.forEach((s, i) => {
      s.life -= dt;
      s.vy -= 11 * dt;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      const floor = this.world.floorAt(s.x, s.z) + 0.05;
      s.y = Math.max(floor, s.y + s.vy * dt);
      if (s.y <= floor) s.vx = s.vz = 0;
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

  /** A spot in the world, `y` metres above the floor there, to page pixels, and how far in front of the camera it is. */
  project(x: number, y: number, z: number): [number, number, number] {
    const depth = -v.set(x, this.world.floorAt(x, z) + y, z).applyMatrix4(this.camera.matrixWorldInverse).z;
    // Whatever is behind goes off the side it is nearest to: that is the way to turn.
    if (depth < 0.1) return [v.x < 0 ? -1e5 : 1e5, this.host.clientHeight * 0.45, depth];
    v.applyMatrix4(this.camera.projectionMatrix);
    return [(v.x * 0.5 + 0.5) * this.host.clientWidth, (-v.y * 0.5 + 0.5) * this.host.clientHeight, depth];
  }
  /** The spot under a page pixel, on the storey that the viewer is on. */
  private ground(x: number, y: number): { x: number; z: number } {
    const from = this.camera.position;
    v.set((x / this.host.clientWidth) * 2 - 1, 1 - (y / this.host.clientHeight) * 2, 0.5).unproject(this.camera).sub(from);
    const k = (this.free.y - from.y) / v.y;
    return { x: from.x + v.x * k, z: from.z + v.z * k };
  }
  /** Whether a label over somebody's head should show: close by, and not through a wall. */
  private legible(e: EntityState): boolean {
    if (getState().role.role !== 'undercover') return true;
    const { x, y, z } = this.camera.position;
    return Math.hypot(e.x - x, e.z - z) < LABEL_RANGE && this.world.sees(x, z, e.x, e.z, 0, y);
  }
  private label(key: string, text: string, kind: string, x: number, y: number, z: number, clamp = false) {
    let [px, py, depth] = this.project(x, y, z);
    if (depth <= 0 && !clamp) return;
    let edge = false;
    let point = 0;
    if (clamp) {
      const mx = kind === 'alert' || kind === 'deliver' ? Math.min(140, this.host.clientWidth * 0.36) : Math.min(80, this.host.clientWidth * 0.16);
      const x0 = Math.max(mx, Math.min(this.host.clientWidth - mx, px));
      const y0 = Math.max(60, Math.min(this.host.clientHeight - 60, py));
      const spot = this.clear(x0, y0, mx);
      // On a tiny screen there may be no room left. Errands are on the minimap as well.
      if (!spot && kind === 'errand') return;
      const [cx, cy] = spot ?? [x0, y0];
      edge = Math.abs(cx - px) > 1 || Math.abs(cy - py) > 1;
      if (edge) point = Math.atan2(py - cy, px - cx);
      px = cx;
      py = cy;
    }
    if (clamp || kind === 'you') this.placed.push({ x: px, y: py });
    let el = this.labels.get(key);
    if (!el) {
      el = document.createElement('div');
      this.labelHost.appendChild(el);
      this.labels.set(key, el);
    }
    this.labelsUsed.add(key);
    if (edge) el.style.setProperty('--point', `${point}rad`);
    const cls = `label ${kind}${edge ? ' edge' : ''}`;
    if (el.className !== cls) el.className = cls;
    if (el.textContent !== text) el.textContent = text;
    el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
  }
  /** The nearest spot on the screen for a label where it covers no panel and no other label, if there is any. */
  private clear(x: number, y: number, mx: number): [number, number] | null {
    const [w, h] = [this.host.clientWidth, this.host.clientHeight];
    const taken = [
      ...this.panels.map((p) => ({ l: p.left - mx, r: p.right + mx, t: p.top - 30, b: p.bottom + 30 })),
      ...this.placed.map((p) => ({ l: p.x - 105, r: p.x + 105, t: p.y - 26, b: p.y + 26 })),
    ];
    const free = (cx: number, cy: number) => !taken.some((o) => cx > o.l && cx < o.r && cy > o.t && cy < o.b);
    if (free(x, y)) return [x, y];
    // The nearest one always lies level with the side of something.
    const xs = [x, ...taken.flatMap((o) => [o.l, o.r])].filter((cx) => cx >= mx && cx <= w - mx);
    const ys = [y, ...taken.flatMap((o) => [o.t, o.b])].filter((cy) => cy >= 60 && cy <= h - 60);
    let best: [number, number] | null = null;
    let nearest = Infinity;
    for (const cx of xs) {
      for (const cy of ys) {
        const d = Math.hypot(cx - x, cy - y);
        if (d >= nearest || !free(cx, cy)) continue;
        nearest = d;
        best = [cx, cy];
      }
    }
    return best;
  }
  private readonly placed: { x: number; y: number }[] = [];
  private panels: DOMRect[] = [];
  private panelsAt = 0;
  private measurePanels(now: number) {
    if (now - this.panelsAt < 400) return;
    this.panelsAt = now;
    this.panels = [...document.querySelectorAll('.hud .timer, .hud .card, .roster, .briefing, .action > *, .pad, .steer.on .stick, .minimap, .stamina')].map((e) => e.getBoundingClientRect());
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
    const roundNumber = room?.round?.number;

    this.visit(isLive ? room.round!.map : (room?.settings.map ?? 'square'));
    if (isLive !== this.wasPlaying || roundNumber !== this.roundNumber) {
      this.wasPlaying = isLive;
      this.roundNumber = roundNumber;
      this.crowd.forget();
      this.sleuth.forget();
      this.keys.clear();
      this.alerts = [];
      this.pressed = Press.None;
      this.following = null;
      this.lastShot = -Infinity;
      this.windUp = 0;
      this.loose.clear();
      if (this.assassin) this.free.set(this.world.start.x, this.world.floorAt(this.world.start.x, this.world.start.z), this.world.start.z);
    }

    if (!this.inRound && this.stick.pointer !== null) this.stick.end();
    if (!this.inRound) this.fingers.clear();
    this.mouse.want(!this.inRound ? null : this.above ? 'point' : 'look');
    this.look(this.mouse.drift(dt), 0);
    const { looking } = this.mouse;
    if (looking !== s.looking) {
      setState({ looking });
      this.host.classList.toggle('looking', looking);
    }
    this.awake.want(isLive);

    let list: EntityState[];
    if (isLive) {
      this.crowd.setOutfit(room.round!.outfit, this.map);
      if (this.inRound) {
        // Whatever was pressed while down and out, or in mid-air, is not for later.
        if ((this.assassin && !live.me) || live.aloft) this.pressed = Press.None;
        const dir = this.direction();
        live.sprint = room.settings.sprint;
        live.advance(dt, dir, this.running, () => {
          const p = this.pressed;
          this.pressed = Press.None;
          return p;
        }, this.pressed >= THROW ? this.aim() : 0);
      }
      list = live.view(now, role.entity);
    } else {
      this.crowd.setOutfit(this.extrasOutfit, this.map);
      list = this.stroll(dt);
    }
    this.entities = list;

    this.moveCamera(dt, now, list);
    if (this.inRound) this.listen(list);
    // Somebody standing right where the camera is would fill the screen with the back of their head.
    const { x: cx, y: cy, z: cz } = this.camera.position;
    const head = this.world.floorAt(cx, cz) + 2;
    const drawn = list.filter((e) => (e.id === this.following ? this.above || !this.rig.inside : cy > head || Math.hypot(e.x - cx, e.z - cz) > 0.45));
    const detectives = new Set(isLive ? room.round!.detectives.map((d) => d.entity) : []);
    // From above, walls hide whoever is right behind them.
    const { above } = this;
    this.crowd.draw(this.world, drawn.filter((e) => !detectives.has(e.id)), now / 1000, dt, above);
    this.sleuth.setOutfit(0, this.map);
    this.sleuth.draw(this.world, drawn.filter((e) => detectives.has(e.id)), now / 1000, dt, above);

    const left = phase === 'playing' ? live.timeLeft / room!.settings.duration : phase === 'reveal' ? 0.12 : 1;
    this.scenery.animate(now / 1000, Math.min(1, left));
    const dusk = phase === 'playing' ? 0.08 + (1 - left) * 0.85 : phase === 'reveal' ? 0.9 : phase === 'countdown' ? 0.08 : 0.42;
    this.dusk += (dusk - this.dusk) * (1 - Math.exp(-dt * 1.6));
    this.scenery.setDusk(this.dusk);
    sound.setTension(phase === 'playing' && live.timeLeft < 30);

    this.measurePanels(now);
    this.updateHud(now, list);
    this.updateTarget(now);
    this.updateSparks(dt);
    this.sweepLabels();
    if (!this.assassin) this.updateMinimap(now, list);
    // The last thing to save on: drawing the shadows takes a second look at the whole place.
    if (!this.renderer.shadowMap.autoUpdate) this.renderer.shadowMap.needsUpdate = ++this.frames % 3 === 0;
    this.renderer.render(this.scene, this.camera);
  };
  private dusk = 0.42;
  private frames = 0;

  /** Grunts, yelps and thuds, from wherever people are being thrown about. */
  private listen(list: EntityState[]) {
    for (const e of list) {
      const before = this.loose.get(e.id);
      const now = e.act === Act.Held || e.act === Act.Fly || e.act === Act.Down ? e.act : undefined;
      if (before === now) continue;
      if (now === undefined) this.loose.delete(e.id);
      else this.loose.set(e.id, now);
      const near = 1 - Math.hypot(e.x - this.free.x, e.z - this.free.z) / THUD_NOISE;
      if (near <= 0) continue;
      if (now === Act.Held) sound.lift(near);
      if (now === Act.Fly) sound.toss(near);
      if (now === Act.Down && before === Act.Fly) {
        sound.thud(near);
        this.burst(e.x, e.z, 10, ['#e8e2d4', '#cfc8b8', '#fffaf0']);
        if (e.id === getState().role.entity) {
          this.shake = 0.35;
          buzz(120);
        }
      }
    }
  }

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
    // Results slide in from the side, or from below on an upright phone. The stylesheet decides the same way.
    const sheet = w <= 700 && h >= w;
    /** Where on screen the subject sits, so panels do not cover it: fractions from the centre. */
    let shift = 0;
    let raise = 0;
    const { camera, rig, focus, pose } = this;
    const me = this.inRound && role.entity !== null ? list.find((e) => e.id === role.entity) : undefined;
    if (phase !== 'reveal') this.revealStartedAt = 0;

    if (this.assassin) {
      if (me && live.me) {
        if (this.following !== me.id) {
          rig.yaw = me.h;
          rig.pitch = 0.2;
        }
        this.following = me.id;
        this.free.set(me.x, this.world.floorAt(me.x, me.z), me.z);
      } else this.following = null;
      rig.follow(camera, this.world, this.free.x, this.free.y, this.free.z, dt, ASSASSIN_CAMERA_LENGTH);
      focus.set(this.free.x, this.free.y + ASSASSIN_EYE_HEIGHT, this.free.z);
      pose.distance = ASSASSIN_CAMERA_LENGTH;
      pose.yaw = rig.yaw;
      pose.pitch = rig.pitch;
    } else if (me) {
      if (this.following !== me.id) {
        this.following = me.id;
        rig.yaw = me.h;
        this.free.set(me.x, this.world.floorAt(me.x, me.z), me.z);
      }
      // Smooths over the small slides onto a bench. Being carried off somewhere is a cut.
      const far = Math.hypot(me.x - this.free.x, me.z - this.free.z) > 3;
      const k = far || !rig.length ? 1 : 1 - Math.exp(-dt * 20);
      this.free.x += (me.x - this.free.x) * k;
      this.free.z += (me.z - this.free.z) * k;
      // Up and down with stairs, and with whatever else happens to people.
      const floor = me.y ?? this.world.floorAt(me.x, me.z) + (me.act === Act.Held ? CARRY_HEIGHT * 0.6 : 0);
      this.free.y += (floor - this.free.y) * (far ? 1 : 1 - Math.exp(-dt * 14));
      if (this.above) {
        // Upright phones would otherwise show a sliver of the place.
        const span = this.span * Math.max(1, (0.76 * h) / w);
        rig.aim(camera, this.free.x, this.free.y + 0.6, this.free.z, span / 2 / Math.tan((ABOVE.fov / 2) * RAD), ABOVE.yaw, ABOVE.pitch);
      } else rig.follow(camera, this.world, this.free.x, this.free.y, this.free.z, dt);
      focus.set(this.free.x, this.free.y + 1.4, this.free.z);
      // Where the camera sets off from when the results come in.
      Object.assign(pose, this.above ? { distance: this.span / 2 / Math.tan((FOV / 2) * RAD), yaw: ABOVE.yaw, pitch: ABOVE.pitch } : { distance: rig.length, yaw: rig.yaw, pitch: rig.pitch });
    } else {
      this.following = null;
      let to = { x: 0, y: 0, z: 0, distance: 51, yaw: now * 0.00005, pitch: 0.72 };
      let ease = 1.6;
      if (phase === 'lobby') {
        shift = wide ? 0.17 : 0;
      } else if (phase === 'reveal') {
        to = this.tour(now, list);
        if (sheet) raise = 0.27;
        else shift = wide ? -0.17 : -0.25;
        ease = 2.8;
      } else {
        // Spectators float over the rooftops with the same controls.
        const d = this.direction();
        if (d) {
          const speed = DETECTIVE_SPEED * 3.6 * dt;
          const limit = (v: number) => Math.max(-this.world.half, Math.min(this.world.half, v));
          this.free.x = limit(this.free.x + Math.cos(DIR_ANGLE[d]) * speed);
          this.free.z = limit(this.free.z + Math.sin(DIR_ANGLE[d]) * speed);
        }
        this.free.y = this.world.floorAt(this.free.x, this.free.z);
        to = { x: this.free.x, y: this.free.y + 0.8, z: this.free.z, distance: 8 + rig.length * 2.2, yaw: rig.yaw, pitch: Math.max(0.6, rig.pitch) };
        ease = 9;
      }
      const k = 1 - Math.exp(-dt * ease);
      focus.lerp(v.set(to.x, to.y, to.z), k);
      pose.distance += (to.distance - pose.distance) * k;
      pose.pitch += (to.pitch - pose.pitch) * k;
      pose.yaw += wrap(to.yaw - pose.yaw) * k;
      rig.aim(camera, focus.x, focus.y, focus.z, pose.distance, pose.yaw, pose.pitch);
    }

    this.shake = Math.max(0, this.shake - dt);
    camera.position.y += Math.sin(now * 0.07) * this.shake * 0.12;
    // From above, buildings are shown with the roof off.
    this.scenery.cutaway(camera.position.y > this.world.ceiling);
    const slide = this.assassin ? 1 : 1 - Math.exp(-dt * 3);
    this.shift += (shift - this.shift) * slide;
    this.raise += (raise - this.raise) * slide;
    // From far away, the depth buffer has none to spare for what is right in front.
    camera.near = this.above ? 6 : NEAR;
    camera.fov = this.above ? ABOVE.fov : Math.min(86, Math.max(FOV, (2 * Math.atan(Math.tan((LEAST_WIDE / 2) * RAD) / camera.aspect)) / RAD));
    camera.setViewOffset(w, h, -this.shift * w, this.raise * h, w, h);
    camera.updateMatrixWorld();
  }
  private shift = 0;
  private raise = 0;

  /** Visits every undercover player in turn, then pulls back to show them all. */
  private tour(now: number, list: EntityState[]) {
    const { reveal } = getState();
    const everybody = { x: 0, y: 0, z: 0, distance: 51, yaw: now * 0.00005, pitch: 0.85 };
    if (!reveal) return everybody;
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
        this.angle = this.bestAngle(e);
      }
    }
    if (step < 0) return { x: this.focus.x, y: this.world.floorAt(this.focus.x, this.focus.z) + 1, z: this.focus.z, distance: 9, yaw: this.pose.yaw, pitch: 0.5 };
    const p = stops[step];
    if (!p) return everybody;
    const e = list.find((x) => x.id === p.entity)!;
    return { x: e.x, y: this.world.floorAt(e.x, e.z) + 1, z: e.z, distance: this.angle.room, yaw: this.angle.yaw, pitch: 0.35 };
  }
  private angle = { yaw: 0, room: 5 };
  /** The way to look at somebody that leaves the camera the most room, preferably from the front. */
  private bestAngle(e: EntityState) {
    let best = { yaw: 0, room: 0, score: -1 };
    for (let i = 0; i < 12; i++) {
      const yaw = (i * Math.PI) / 6;
      const room = this.world.clip(e.x, this.world.floorAt(e.x, e.z) + 1.2, e.z, -Math.cos(yaw) * Math.cos(0.35), Math.sin(0.35), -Math.sin(yaw) * Math.cos(0.35), 5);
      const score = room - Math.cos(yaw - e.h);
      if (score > best.score) best = { yaw, room, score };
    }
    return best;
  }

  private updateHud(now: number, list: EntityState[]) {
    const { room, role, reveal } = getState();
    const phase = room?.phase ?? 'lobby';
    const me = role.entity === null ? undefined : list.find((e) => e.id === role.entity);
    this.reach.visible = false;
    let prompt = null as ReturnType<typeof getState>['prompt'];
    let progress = null as ReturnType<typeof getState>['progress'];
    let vent = null as ReturnType<typeof getState>['vent'];
    let can = false;

    if (phase === 'reveal' && reveal && !this.assassin) {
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
        if (e && this.legible(e)) this.label(`c${id}`, '✓', 'cleared', e.x, 1.85, e.z);
      }
      for (const p of room.round.prisoners) {
        const e = list.find((x) => x.id === p.entity);
        if (e && this.legible(e)) this.label(`p${p.entity}`, p.name, 'name caught', e.x, 1.95, e.z);
      }
      this.jailSigns(role.role);
      if (me && (role.role === 'undercover' || role.role === 'assassin')) {
        if (role.role === 'undercover' && now - this.roundStartedAt < 6000 && !this.rig.inside) this.label('you', 'You', 'you', me.x, 1.9, me.z);
        const body = live.me;
        if (body?.stage === Stage.Acting) {
          const k = kindInfo(this.world.slots[body.slot].kind);
          const value = Math.min(1, body.t / k.duration);
          progress = { value: Math.round(value * 50) / 50, label: k.label, seated: !!k.seated };
        } else if (body?.stage === Stage.Free) {
          const s = this.world.findSlot(me.x, me.z, (id) => this.occupied(id, me.id));
          const rescue = s?.kind === this.world.jail.kind && room.round.prisoners.some((p) => p.jailed);
          if (s) prompt = { label: rescue ? `Let them out of ${this.world.jail.name}` : kindInfo(s.kind).label, rescue, onList: role.objectives.some((o) => o.kind === s.kind && !o.done) };
        }
        for (const o of live.custody ? [] : role.objectives) {
          if (o.done || (body?.stage === Stage.Acting && this.world.slots[body.slot].kind === o.kind)) continue;
          let best: Slot | null = null;
          let bestD = Infinity;
          for (const s of this.world.slots) {
            if (s.kind !== o.kind) continue;
            // Prefer a free one, and do not flicker between two that are equally near.
            const d = this.world.gap(s, me) + (this.occupied(s.id, me.id) ? 8 : 0) - (this.marks.get(o.kind) === s.id ? 0.8 : 0);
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
      this.alerts = this.alerts.filter((a) => now - a.at < a.duration);
      if (role.role !== 'undercover' && phase === 'playing') {
        for (const a of this.alerts) this.label(`g${a.at}`, a.text, 'alert', a.x, 2.2, a.z, true);
      }
      if (me && role.role === 'detective' && phase === 'playing' && live.me?.stage === Stage.Free) {
        this.reach.visible = true;
        this.reach.position.set(me.x, this.world.floorAt(me.x, me.z) + 0.1, me.z);
        vent = this.chooseVent(me);
      }
      if (me && phase === 'playing' && !this.assassin && room.settings.throwing && live.hands === -1 && !live.custody && live.me?.stage === Stage.Free) {
        const off = new Set([...room.round.detectives, ...room.round.prisoners].map((p) => p.entity));
        // Leading somebody to jail takes both hands.
        can = !(role.role === 'detective' && live.slip > 0) && !!withinReach(this.world, me, list.filter((e) => e.id !== me.id && !off.has(e.id) && (e.act < Act.Vent || e.act === Act.Stand)));
      }
    }
    if (live.hands < 0) this.windUp = 0;
    const hands = { can, full: live.hands >= 0 && phase === 'playing', aloft: live.aloft, force: Math.round(this.force * 20) / 20 };
    const held = getState().hands;
    if (hands.can !== held.can || hands.full !== held.full || hands.aloft !== held.aloft || hands.force !== held.force) setState({ hands });
    if (!vent) this.ventTo = null;
    const was = getState().vent;
    if (vent?.to !== was?.to || vent?.wait !== was?.wait || vent?.towing !== was?.towing) setState({ vent });
    const s = getState();
    if (prompt?.label !== s.prompt?.label || prompt?.onList !== s.prompt?.onList || prompt?.rescue !== s.prompt?.rescue) setState({ prompt });
    const custody = { state: live.custody, slip: Math.ceil(live.slip) };
    if (custody.state !== s.custody.state || custody.slip !== s.custody.slip) setState({ custody });
    const stamina = { level: Math.round(((live.me?.stamina ?? STAMINA) / STAMINA) * 40) / 40, winded: live.me?.winded ?? false };
    if (stamina.level !== s.stamina.level || stamina.winded !== s.stamina.winded) setState({ stamina });
    const camp = Math.ceil(live.camp);
    if (camp !== s.camp) setState({ camp });
    const giggle = { left: Math.ceil(live.giggle), rest: Math.ceil(live.rest) };
    if (giggle.left !== s.giggle.left || giggle.rest !== s.giggle.rest) {
      if (phase === 'playing' && giggle.left > 0 && giggle.left <= 5 && giggle.left < s.giggle.left) buzz(15);
      setState({ giggle });
    }
    if (progress?.value !== s.progress?.value || progress?.label !== s.progress?.label) setState({ progress });
  }
  private readonly marks = new Map<string, number>();

  /** At a vent, points out all the others. It goes to the one in the direction of the mouse, or else the way they face. */
  private chooseVent(me: EntityState): ReturnType<typeof getState>['vent'] {
    const { vents } = this.world;
    const here = vents.findIndex((v) => Math.hypot(v.x - me.x, v.z - me.z) < VENT_RANGE);
    if (here < 0) return null;
    const at = this.mouse.pointer && this.ground(this.mouse.pointer.x, this.mouse.pointer.y);
    const way = at && Math.hypot(at.x - me.x, at.z - me.z) > 1 ? Math.atan2(at.z - me.z, at.x - me.x) : me.h;
    const off = (i: number) => Math.abs(wrap(Math.atan2(vents[i].z - me.z, vents[i].x - me.x) - way));
    const to = vents.map((_, i) => i).filter((i) => i !== here).reduce((a, b) => (off(b) < off(a) ? b : a));
    // A detective's `slip` is that of whoever they have in tow.
    const state = { to: vents[to].name, wait: Math.ceil(live.rest), towing: live.slip > 0 };
    this.ventTo = state.wait || state.towing ? null : to;
    if (this.ventTo !== null) vents.forEach((v, i) => { if (i !== here) this.label(`v${i}`, v.name.replace('the ', ''), i === to ? 'vent on' : 'vent', v.x, 0.9, v.z, true); });
    return state;
  }

  /** Points free players at the jail when there is somebody to rescue, and the detective when there is somebody to deliver. */
  private jailSigns(role: string) {
    const { jail } = this.world;
    const prisoners = getState().room?.round?.prisoners ?? [];
    if (!prisoners.length) return;
    const inside = prisoners.filter((p) => p.jailed).length;
    const { x, z } = jail.door;
    if (role === 'detective' && prisoners.length > inside) this.label('jail', `Take them to ${jail.name}`, 'deliver', x, 2.2, z, true);
    if (role === 'undercover' && inside && !live.custody) this.label('jail', `Free ${inside === 1 ? prisoners.find((p) => p.jailed)!.name : `${inside} friends`}`, 'deliver', x, 2.2, z, true);
  }

  /** Shows the viewer themselves, the detectives, and places. Undercover players also see each other. */
  private updateMinimap(now: number, list: EntityState[]) {
    const canvas = controls.minimap;
    const { room, role } = getState();
    if (!canvas || !room?.round || now - this.minimapAt < 50) return;
    this.minimapAt = now;
    const dots: Dot[] = [];
    this.world.vents.forEach((v, i) => dots.push({ x: v.x, z: v.z, kind: i === this.ventTo ? 'exit' : 'vent' }));
    dots.push({ ...this.world.jail.door, kind: 'jail' });
    if (role.role === 'undercover' && !live.custody) {
      for (const o of role.objectives) {
        const s = o.done ? undefined : this.world.slots[this.marks.get(o.kind) ?? -1];
        if (s) dots.push({ x: s.x, z: s.z, kind: 'errand' });
      }
    }
    if (role.role !== 'undercover') for (const a of this.alerts) dots.push({ x: a.x, z: a.z, kind: 'alert' });
    for (const id of role.friends) {
      const e = list.find((x) => x.id === id);
      if (e) dots.push({ x: e.x, z: e.z, kind: 'friend' });
    }
    for (const d of room.round.detectives) {
      const e = d.entity === role.entity ? undefined : list.find((x) => x.id === d.entity);
      if (e) dots.push({ x: e.x, z: e.z, kind: 'detective' });
    }
    const me = role.entity === null ? undefined : list.find((e) => e.id === role.entity);
    if (me) dots.push({ x: me.x, z: me.z, kind: 'me', facing: this.above ? me.h : this.rig.yaw });
    this.minimap.draw(canvas, this.world, dots, now);
  }

  /** Whether somebody is visibly using a spot. Worked out from the picture alone. */
  private occupied(slot: number, me: number): boolean {
    const s = this.world.slots[slot];
    return this.entities.some((e) => e.id !== me && isBusy(e.act) && Math.hypot(e.x - s.px, e.z - s.pz) < 0.35);
  }

  /** For automated tests only. */
  debug() {
    const { role } = getState();
    return {
      me: role.entity,
      map: this.map,
      zoom: this.rig.length,
      yaw: this.heading,
      above: this.above,
      pitch: this.rig.pitch,
      captured: this.mouse.captured,
      looking: this.mouse.looking,
      target: this.targetId,
      rest: live.rest,
      hands: getState().hands,
      height: this.free.y,
      entities: this.entities.map((e) => ({ ...e, screen: this.project(e.x, 0.85, e.z).slice(0, 2) })),
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }
}

const v = new THREE.Vector3();
const tint = new THREE.Color();
const dummy = new THREE.Object3D();
