import { isTouch } from './controls';

/** Radians per pixel. */
const SPEED = 0.0024;
/** Pushing against the side of the window keeps turning: from this many pixels away, and at most this many radians a second. */
const EDGE = 56;
const EDGE_SPEED = 2.4;
/** After being refused this often in a round, stop asking for the mouse. It works without. */
const PATIENCE = 6;

/**
 * The mouse during a round. For a detective, who sees the place from above, it is a plain pointer.
 * For everybody else the camera follows it, no button needed.
 *
 * Browsers only hand over the mouse for good right after a click or a key press, so the game asks
 * when a round starts and at every key. Until they agree, and where they never do, the camera
 * follows the ordinary cursor instead, and keeps turning while that is pushed against the side.
 */
export class Mouse {
  onLook = (_right: number, _down: number) => {};
  onClick = () => {};
  /** A detective points somewhere else. */
  onPoint = () => {};
  private mode: 'look' | 'point' | null = null;
  /** Somebody asked for their cursor back, or went to another window. */
  private loose = false;
  /** Where the cursor is, while it is over the scene and not handed over. */
  private at: { x: number; y: number; since: number } | null = null;
  private refusals = 0;
  private focusedAt = -1e9;

  constructor(private readonly host: HTMLElement, signal: AbortSignal) {
    host.addEventListener('pointermove', this.move, { signal });
    host.addEventListener('pointerleave', () => { this.at = null; }, { signal });
    host.addEventListener('pointerdown', (e) => {
      if (isTouch(e) || !this.mode) return;
      // A click that brings the game back to the front, or the mouse back to the game, does only that.
      const meant = !this.loose && performance.now() - this.focusedAt > 300;
      this.grab();
      if (meant && e.button === 0) this.onClick();
    }, { signal });
    document.addEventListener('pointerlockchange', () => {
      this.at = null;
      if (this.captured) this.refusals = 0;
      else if (this.mode) this.loose = true;
      // It can come after all, when nobody wants it any more.
      if (!this.looking) this.release();
    }, { signal });
    document.addEventListener('pointerlockerror', () => { this.refusals++; }, { signal });
    addEventListener('blur', () => {
      this.loose = true;
      this.at = null;
    }, { signal });
    addEventListener('focus', () => {
      this.loose = false;
      this.focusedAt = performance.now();
    }, { signal });
    signal.addEventListener('abort', () => this.release());
  }

  get captured() {
    return document.pointerLockElement === this.host;
  }
  /** Whether moving the mouse turns the camera. */
  get looking() {
    return this.mode === 'look' && !this.loose;
  }
  /** Where a detective is pointing, if they are, and since when. */
  get pointer() {
    return this.mode === 'point' ? this.at : null;
  }

  /** Switches it on for a round, and gives the cursor back afterwards: the menus need it. */
  want(mode: 'look' | 'point' | null) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.at = null;
    this.refusals = 0;
    this.loose = !document.hasFocus();
    if (mode !== 'look') this.release();
    else if (!this.loose) this.grab();
  }
  /** Back to looking around, with the mouse to itself if the browser agrees. */
  grab() {
    if (!this.mode) return;
    this.loose = false;
    if (this.mode === 'point' || this.captured || this.refusals >= PATIENCE || !matchMedia('(any-pointer: fine)').matches) return;
    try {
      // Some browsers answer with a promise. All of them send the events.
      const asked = this.host.requestPointerLock() as Promise<void> | undefined;
      asked?.catch(() => {});
    } catch {
      this.refusals++;
    }
  }
  /** Gives the cursor back in the middle of a round. A detective has it already. */
  free() {
    if (this.mode !== 'look') return;
    this.loose = true;
    this.release();
  }
  private release() {
    if (this.captured) document.exitPointerLock();
  }

  /** Radians to turn right by in this frame, for a cursor held against the side of the window. */
  drift(dt: number): number {
    if (!this.looking || this.captured || !this.at) return 0;
    const near = (gap: number) => Math.max(0, 1 - gap / EDGE);
    return (near(this.host.clientWidth - 1 - this.at.x) - near(this.at.x)) * EDGE_SPEED * dt;
  }

  private move = (e: PointerEvent) => {
    if (isTouch(e)) return;
    const from = this.at;
    if (!this.captured) this.at = { x: e.clientX, y: e.clientY, since: performance.now() };
    if (this.mode === 'point') this.onPoint();
    if (!this.looking) return;
    const [dx, dy] = this.captured ? [e.movementX, e.movementY] : from ? [e.clientX - from.x, e.clientY - from.y] : [0, 0];
    // Now and then a browser reports one enormous jump.
    const clean = (d: number) => (Math.abs(d) > 300 ? 0 : d) * SPEED;
    this.onLook(clean(dx), clean(dy));
  };
}
