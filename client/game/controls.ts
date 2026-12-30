import { getState, setState } from '../store';

/**
 * On-screen controls. Buttons act on touch-down rather than on "click", because iOS sends no
 * click for a second finger while the first is still on the walking stick.
 */
export const controls = {
  /** Interact, or tag the marked character. */
  act: () => {},
  /** Fire at the crosshair. */
  shoot: () => {},
  /** Jump about and pull a face. */
  goof: () => {},
  /** Pick somebody up, or put them down with a tap and throw them by holding on for a while. */
  grab: (_down: boolean) => {},
  /** Hold down to run. */
  run: false,
  /** Where the minimap is to be drawn, while it is on screen. */
  minimap: null as HTMLCanvasElement | null,
  /** Mark another character within reach. */
  next: () => {},
  /** Crawl through the vent underfoot. */
  vent: () => {},
  /** Turn the camera by this many pixels of a finger. */
  look: (_right: number, _down: number) => {},
};

/** A short vibration, on phones that allow it. iPhones don't. Milliseconds on, or on and off by turns. */
export function buzz(pattern: number | number[]) {
  // Before the first touch it is refused, with a complaint in the console.
  if (getState().touch && 'vibrate' in navigator && navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern);
}

/** Fingers and pens. Anything unidentified is treated as a mouse. */
export const isTouch = (e: PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';

/** The layout follows whichever input was used last, so tablets with keyboards get both. */
export function watchInputKind(signal: AbortSignal) {
  const set = (touch: boolean) => {
    if (getState().touch !== touch) setState({ touch });
  };
  set(matchMedia('(pointer: coarse)').matches);
  addEventListener('pointerdown', (e) => set(isTouch(e)), { signal, capture: true });
  addEventListener('keydown', (e) => {
    if (!(e.target instanceof HTMLInputElement) && /^(Key|Arrow|Space|Shift)/.test(e.code)) set(false);
  }, { signal, capture: true });
}

const RADIUS = 52;
const DEAD = 12;

/** A walking stick that appears under the thumb. */
export class Stick {
  /** Clockwise from straight ahead, in radians, or null when at rest. */
  angle: number | null = null;
  pointer: number | null = null;
  /** The thumb has moved far enough to mean it. */
  engaged = false;
  private x = 0;
  private y = 0;

  constructor(private readonly base: HTMLElement) {}

  start(id: number, x: number, y: number) {
    this.pointer = id;
    this.engaged = false;
    this.angle = null;
    this.x = x;
    this.y = y;
    this.show(0, 0);
    this.base.style.left = `${x}px`;
    this.base.style.top = `${y}px`;
    this.base.classList.add('held');
  }

  move(x: number, y: number) {
    let dx = x - this.x;
    let dy = y - this.y;
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      // Drag the base along, so reversing direction never needs a long trip back.
      this.x += dx * (1 - RADIUS / d);
      this.y += dy * (1 - RADIUS / d);
      dx = x - this.x;
      dy = y - this.y;
      this.base.style.left = `${this.x}px`;
      this.base.style.top = `${this.y}px`;
    }
    this.show(dx, dy);
    if (d < DEAD) {
      this.angle = null;
      return;
    }
    this.engaged = true;
    this.angle = Math.atan2(dx, -dy);
  }

  end() {
    this.pointer = null;
    this.engaged = false;
    this.angle = null;
    this.base.classList.remove('held');
    this.base.removeAttribute('style');
    this.show(0, 0);
  }

  private show(dx: number, dy: number) {
    this.base.style.setProperty('--dx', `${dx}px`);
    this.base.style.setProperty('--dy', `${dy}px`);
  }
}

/** Keeps the phone from dimming and dropping the connection while its owner sits perfectly still. */
export class Awake {
  private lock: WakeLockSentinel | null = null;
  private wanted = false;
  private asking = false;

  constructor(signal: AbortSignal) {
    // The lock is lost whenever the page is hidden.
    document.addEventListener('visibilitychange', () => void this.update(), { signal });
  }
  want(on: boolean) {
    if (on === this.wanted) return;
    this.wanted = on;
    void this.update();
  }
  private async update() {
    if (!('wakeLock' in navigator) || this.asking) return;
    if (!this.wanted) {
      await this.lock?.release().catch(() => {});
      this.lock = null;
    } else if (document.visibilityState === 'visible' && (!this.lock || this.lock.released)) {
      this.asking = true;
      // Refused in battery saver mode; the game works without it.
      this.lock = await navigator.wakeLock.request('screen').catch(() => null);
      this.asking = false;
      if (!this.wanted) void this.update();
    }
  }
}
