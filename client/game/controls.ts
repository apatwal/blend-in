import { getState, setState } from '../store';

/**
 * On-screen controls. Buttons act on touch-down rather than on "click", because iOS sends no
 * click for a second finger while the first is still on the walking stick.
 */
export const controls = {
  /** Interact, or tag the marked character. */
  act: () => {},
  /** Jump about and pull a face. */
  goof: () => {},
  /** Hold down to run. */
  run: false,
  /** Where the minimap is to be drawn, while it is on screen. */
  minimap: null as HTMLCanvasElement | null,
  /** Mark another character within reach. */
  next: () => {},
};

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
/** The camera looks down at an angle, which squashes "up" on screen. Pushing the stick partly undoes that. */
const SQUASH = 0.78;

/** A walking stick that appears under the thumb. Reports one of eight directions, like the keyboard. */
export class Stick {
  /** 0..7 in 45° steps clockwise from screen-right, or null when at rest. */
  sector: number | null = null;
  pointer: number | null = null;
  /** The thumb has moved far enough to mean it. */
  engaged = false;
  private x = 0;
  private y = 0;

  constructor(private readonly base: HTMLElement) {}

  start(id: number, x: number, y: number) {
    this.pointer = id;
    this.engaged = false;
    this.sector = null;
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
      this.sector = null;
      return;
    }
    this.engaged = true;
    const turn = Math.atan2(dy / SQUASH, dx) / (Math.PI / 4);
    // Stay in the current sector a little past its edge, or a resting thumb would flicker between two.
    if (this.sector !== null) {
      const off = Math.abs(((turn - this.sector + 12) % 8) - 4);
      if (off < 0.68) return;
    }
    this.sector = ((Math.round(turn) % 8) + 8) % 8;
  }

  end() {
    this.pointer = null;
    this.engaged = false;
    this.sector = null;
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
