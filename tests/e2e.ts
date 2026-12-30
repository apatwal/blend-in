/**
 * Plays the built game in real browsers with real key presses and clicks.
 * Seven rooms run side by side: one shared by Chrome and WebKit (Safari's engine), one made of
 * several tabs of the same browser, one of phones played by touch, one at school, one at the museum,
 * one at the gallery, and one with the computer as everybody else. Afterwards, one goes through all sorts of screens.
 *
 *   npm run build && npm run test:e2e
 *   npm run test:e2e -- phones          only the named rooms
 *
 * CLIENT_DIR points it at a build other than dist/client.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, type Browser, type CDPSession, type Page } from 'playwright';
import { SETTING_LIMITS } from '../shared/constants';
import { Act, KIND_LIST, KINDS, type Kind } from '../shared/map';
import { worldOf, type MapId } from '../shared/maps';
import { wrap } from '../shared/sim';
import type { EntityState } from '../shared/snapshot';
import { createApp } from '../server/app';
import type { Round } from '../server/round';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = `${root}test-results`;
mkdirSync(shots, { recursive: true });

const app = createApp({
  staticDir: process.env.CLIENT_DIR ?? `${root}dist/client`,
  countdown: 3,
  limits: { ...SETTING_LIMITS, duration: { min: 15, max: 600, step: 15 } },
});
const url = `http://localhost:${await app.listen(0)}`;

type View = { me: number | null; map: MapId; zoom: number; yaw: number; pitch: number; captured: boolean; looking: boolean; above: boolean; target: number | null; rest: number; hands: { can: boolean; full: boolean; force: number }; height: number; entities: (EntityState & { screen: [number, number] })[] };
/** Eighth turns from straight ahead, clockwise. */
const KEYS: string[][] = [['w'], ['w', 'd'], ['d'], ['d', 's'], ['s'], ['s', 'a'], ['a'], ['a', 'w']];
const angle = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.z - from.z, to.x - from.x);
const problems: string[] = [];

/** Several fingers on one screen: genuine touches in Chrome, equivalent pointer events in WebKit. */
class Fingers {
  private down = new Map<number, { x: number; y: number }>();
  constructor(private readonly page: Page, private readonly cdp: CDPSession | null) {}
  private async send(type: 'touchStart' | 'touchMove' | 'touchEnd', id: number, x: number, y: number) {
    if (this.cdp) {
      await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...this.down].map(([i, p]) => ({ id: i, ...p })) });
      return;
    }
    await this.page.evaluate(([t, i, px, py]) => {
      const w = window as unknown as { touched?: Record<number, Element> };
      const map = (w.touched ??= {});
      if (t === 'touchStart') map[i as number] = document.elementFromPoint(px as number, py as number)!;
      const name = { touchStart: 'pointerdown', touchMove: 'pointermove', touchEnd: 'pointerup' }[t as string]!;
      map[i as number].dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 100 + (i as number), clientX: px as number, clientY: py as number }));
    }, [type, id, x, y] as const);
  }
  async press(id: number, x: number, y: number) {
    this.down.set(id, { x, y });
    await this.send('touchStart', id, x, y);
  }
  async move(id: number, x: number, y: number) {
    this.down.set(id, { x, y });
    await this.send('touchMove', id, x, y);
  }
  async lift(id: number) {
    const { x, y } = this.down.get(id)!;
    this.down.delete(id);
    await this.send('touchEnd', id, x, y);
  }
  async tap(id: number, x: number, y: number) {
    await this.press(id, x, y);
    await this.page.waitForTimeout(50);
    await this.lift(id);
  }
}

class Tab {
  private held: string[] = [];
  fingers: Fingers | null = null;
  private thumb = false;
  /**
   * Playwright's WebKit reports wrong coordinates for mouse input on macOS 26, even on a blank page.
   * There, clicks are dispatched to the page directly; the keyboard is unaffected.
   */
  constructor(readonly name: string, readonly page: Page, private readonly brokenMouse = false) {
    // esbuild wraps named functions in a helper that does not exist inside the page.
    void page.addInitScript('globalThis.__name = (f) => f');
    page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`${name}: ${m.text()}`); });
  }
  /** A computer. Some browsers never hand over the mouse, for example inside a frame: `free` acts like one. */
  static async open(browser: Browser, name: string, free = false) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 760 } });
    const page = await context.newPage();
    const safari = browser.browserType().name() === 'webkit';
    // Mouse events made by hand cannot say how far a captured mouse moved.
    if (safari || free) {
      await page.addInitScript(() => {
        Element.prototype.requestPointerLock = () => {
          document.dispatchEvent(new Event('pointerlockerror'));
          return Promise.reject(new Error('refused'));
        };
      });
    }
    return new Tab(name, page, safari);
  }
  /** A phone, upright or on its side. */
  static async phone(browser: Browser, name: string, width: number, height: number) {
    const safari = browser.browserType().name() === 'webkit';
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    // Made-up pointer events cannot be captured; real ones can.
    if (safari) await page.addInitScript(() => { Element.prototype.setPointerCapture = () => {}; });
    const tab = new Tab(name, page, safari);
    tab.fingers = new Fingers(page, safari ? null : await context.newCDPSession(page));
    return tab;
  }
  view = () => this.page.evaluate(() => (window as unknown as { blendin: { debug(): unknown } }).blendin.debug()) as Promise<View>;
  sees = (text: string | RegExp, timeout = 15_000) => this.page.getByText(text).first().waitFor({ timeout });
  has = async (text: string | RegExp) => (await this.page.getByText(text).count()) > 0;
  click = async (name: string | RegExp) => {
    const button = this.page.getByRole('button', { name });
    if (!this.brokenMouse) return this.fingers ? button.tap() : button.click();
    await button.and(this.page.locator(':enabled')).waitFor();
    await button.dispatchEvent('click');
  };
  /** Mouse events made by hand, for where the real ones are broken. */
  private fake = (type: string, x: number, y: number) => this.page.evaluate(([t, cx, cy]) => {
    document.querySelector('.stage')!.dispatchEvent(new PointerEvent(t as string, { bubbles: true, pointerType: 'mouse', button: 0, clientX: cx as number, clientY: cy as number }));
  }, [type, x, y] as const);
  private at = { x: 640, y: 420 };
  /** Turns the camera the way a person would: by moving the mouse, or a finger on the right. */
  async face(yaw: number) {
    // Detectives look down from above, always the same way.
    if ((await this.view()).above) return;
    // Wherever the cursor was last, the first event only says where it is now.
    if (!this.fingers) await this.slide(this.at.x, this.at.y);
    const turn = wrap(yaw - (await this.view()).yaw);
    if (Math.abs(turn) < 0.02) return;
    if (this.fingers) {
      const { width, height } = this.page.viewportSize()!;
      const reach = width * 0.36;
      let left = turn / 0.0075;
      while (Math.abs(left) > 1) {
        const step = Math.max(-reach, Math.min(reach, left));
        const [x, y] = [width * 0.79 - step / 2, height * 0.42];
        await this.fingers.press(7, x, y);
        for (let i = 1; i <= 4; i++) await this.fingers.move(7, x + (step * i) / 4, y);
        await this.fingers.lift(7);
        left -= step;
      }
      return;
    }
    const far = turn / 0.0024;
    const steps = Math.ceil(Math.abs(far) / 200);
    for (let i = 0; i < steps; i++) {
      const next = this.at.x + far / steps;
      // Stays clear of the sides, where a free cursor goes on turning. The game ignores one big jump.
      if (next < 100 || next > 1180) await this.slide((this.at.x = far > 0 ? 100 : 1180), this.at.y);
      await this.slide((this.at.x += far / steps), this.at.y);
    }
  }
  private slide = (x: number, y: number) => (this.brokenMouse ? this.fake('pointermove', x, y) : this.page.mouse.move(x, y));
  /** Moves the mouse by this many pixels. */
  async nudge(dx: number, dy: number) {
    await this.page.mouse.move((this.at.x += dx), (this.at.y += dy));
    await this.page.waitForTimeout(100);
  }
  shot = (file: string) => this.page.screenshot({ path: `${shots}/${file}.png` });

  async create() {
    await this.page.goto(`${url}/?debug=1`);
    await this.page.getByLabel('Your nickname').fill(this.name);
    await this.click('Create a room');
    return (await this.page.getByTitle('Copy the code').textContent())!;
  }
  /** Leaves the room. The game asks again during a round, but only for a moment. */
  async quit() {
    for (let i = 0; i < 6 && !(await this.has('Create a room')); i++) {
      await this.click(/^Leave/);
      await this.page.waitForTimeout(200);
    }
    await this.sees('Create a room');
  }
  async join(code: string) {
    await this.page.goto(`${url}/?room=${code}&debug=1`);
    await this.page.getByLabel('Your nickname').fill(this.name);
    await this.click(`Join room ${code}`);
    await this.click('I’m ready');
  }
  /** Heads for an angle in the world, or stops. */
  private async steer(want: number | null) {
    const ahead = want === null ? 0 : wrap(want - (await this.view()).yaw);
    if (this.fingers) {
      const { width, height } = this.page.viewportSize()!;
      const [x, y] = [width * 0.24, height * 0.74];
      if (want !== null && !this.thumb) await this.fingers.press(1, x, y);
      if (want === null && this.thumb) await this.fingers.lift(1);
      this.thumb = want !== null;
      if (want !== null) await this.fingers.move(1, x + Math.sin(ahead) * 42, y - Math.cos(ahead) * 42);
      return;
    }
    const keys = want === null ? [] : KEYS[(Math.round(ahead / (Math.PI / 4)) + 8) % 8];
    for (const k of this.held) if (!keys.includes(k)) await this.page.keyboard.up(k);
    for (const k of keys) if (!this.held.includes(k)) await this.page.keyboard.down(k);
    this.held = keys;
  }
  /** Waits until the square is in view, and the blindfold off. */
  crowded = () => this.page.waitForFunction(() => (window as unknown as { blendin: { debug(): View } }).blendin.debug().entities.length > 1);
  /** Waits until goofing off is possible: the giggles may have struck on their own just now. */
  rested = () => this.page.waitForFunction(() => (window as unknown as { blendin: { debug(): View } }).blendin.debug().rest <= 0, null, { timeout: 25_000 });
  /** Presses E, or the big button. */
  async act() {
    if (!this.fingers) return this.page.keyboard.press('e');
    const box = (await this.page.locator('.pad .act').boundingBox())!;
    await this.fingers.tap(2, box.x + box.width / 2, box.y + box.height / 2);
  }
  /** Points at somebody and tags them, the way each device does it. */
  async accuse(id: number) {
    const spot = (await this.view()).entities.find((e) => e.id === id)?.screen;
    if (!spot) return;
    if (this.fingers) {
      await this.fingers.tap(3, ...spot);
      await this.page.waitForTimeout(120);
      if ((await this.view()).target === id) await this.act();
      return;
    }
    await this.slide(...spot);
    await this.page.waitForTimeout(40);
    if ((await this.view()).target !== id) return;
    if (this.brokenMouse) return this.fake('pointerdown', ...spot);
    await this.page.mouse.down();
    await this.page.mouse.up();
  }
  /** Metres covered in half a second of heading for somewhere, running or not. */
  async pace(running: boolean, towards: { x: number; z: number }) {
    const spot = async () => { const v = await this.view(); return v.entities.find((e) => e.id === v.me)!; };
    await this.face(angle(await spot(), towards));
    const box = running && this.fingers ? (await this.page.locator('.pad .run').boundingBox())! : null;
    if (box) await this.fingers!.press(5, box.x + box.width / 2, box.y + box.height / 2);
    else if (running) await this.page.keyboard.down('Shift');
    const way = angle(await spot(), towards);
    await this.steer(way);
    await this.page.waitForTimeout(150);
    const [b, t] = [await spot(), Date.now()];
    await this.page.waitForTimeout(500);
    const [c, u] = [await spot(), Date.now()];
    await this.steer(null);
    if (box) await this.fingers!.lift(5);
    else if (running) await this.page.keyboard.up('Shift');
    return (Math.hypot(c.x - b.x, c.z - b.z) / (u - t)) * 1000;
  }
  /** How much of a colour there is on the minimap. */
  dots = (rgb: number[]) => this.page.evaluate((want) => {
    const c = document.querySelector<HTMLCanvasElement>('.minimap')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (want.every((v, k) => Math.abs(d[i + k] - v) < 14) && d[i + 3] > 240) n++;
    return n;
  }, rgb);
  /** Fails if a panel leaves the screen or covers another. */
  async tidy(where: string) {
    const bad = await this.page.evaluate(() => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways');
      const seen = ['.hud .timer', '.hud .card', '.corner', '.pad', '.action > *', '.briefing', '.stick', '.roster', '.sign', '.minimap', '.stamina']
        .flatMap((s) => [...document.querySelectorAll(s)].map((e) => ({ s, r: e.getBoundingClientRect() })))
        .filter(({ r }) => r.width > 0);
      for (const { s, r } of seen) if (r.left < -1 || r.right > innerWidth + 1 || (s !== '.sign' && (r.top < -1 || r.bottom > innerHeight + 1))) out.push(`${s} is off screen`);
      seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => {
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (x > 2 && y > 2) out.push(`${a.s} overlaps ${b.s} by ${Math.round(x)}×${Math.round(y)}`);
      }));
      for (const e of document.querySelectorAll('.sign, .card')) if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className} content is cut off`);
      // Buttons side by side stay inside their panel.
      for (const e of document.querySelectorAll('.sign .row')) if (e.scrollWidth > e.clientWidth + 1) out.push('buttons stick out of their row');
      return out;
    });
    assert.deepEqual(bad, [], `${this.name}, ${where}`);
  }
  /** Walks with WASD or the stick until within `near` of a moving or fixed target. */
  async walk(target: (v: View) => { x: number; z: number }, near: number) {
    for (const end = Date.now() + 40_000; Date.now() < end; ) {
      const v = await this.view();
      const me = v.entities.find((e) => e.id === v.me)!;
      const t = target(v);
      if (Math.hypot(me.x - t.x, me.z - t.z) < near) {
        await this.steer(null);
        return;
      }
      const wp = worldOf(v.map).nav.findPath(me.x, me.z, t.x, t.z).find((p) => Math.hypot(p.x - me.x, p.z - me.z) > 0.25) ?? t;
      await this.steer(angle(me, wp));
      await this.page.waitForTimeout(40);
    }
    throw new Error(`${this.name} could not get there`);
  }
}

const roles = async (tabs: Tab[]) => {
  await Promise.all(tabs.map((t) => t.sees(/You’re the detective|You’re undercover/)));
  const flags = await Promise.all(tabs.map((t) => t.has('You’re the detective')));
  assert.equal(flags.filter(Boolean).length, 1, 'exactly one detective');
  return { det: tabs[flags.indexOf(true)], under: tabs.filter((_, i) => !flags[i]) };
};
const say = (room: string, what: string) => console.log(`  ✓ [${room}] ${what}`);

const errands: Record<string, Kind> = Object.fromEntries(KIND_LIST.map((k) => [KINDS[k].label, k]));
async function runErrand(tab: Tab) {
  for (const text of await tab.page.locator('.errands li').allTextContents()) {
    const v = await tab.view();
    const me = v.entities.find((e) => e.id === v.me)!;
    const free = worldOf(v.map).slots.filter((s) => s.kind === errands[text] && !v.entities.some((e) => Math.hypot(e.x - s.px, e.z - s.pz) < 0.5))
      .sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z));
    if (!free.length) continue;
    await tab.walk(() => free[0], 0.7);
    await tab.act();
    if (await tab.page.locator('.errands .done').first().waitFor({ timeout: 8000 }).then(() => true, () => false)) return;
  }
  assert.fail(`${tab.name} never got an errand ticked off`);
}

/** Chrome and WebKit together: errands, tagging, spectating, reveal, reload, replay. */
async function mixedRoom(chrome: Browser, safari: Browser) {
  const tabs = await Promise.all([Tab.open(chrome, 'Mara'), Tab.open(safari, 'Teo'), Tab.open(chrome, 'Priya')]);
  const code = await tabs[0].create();
  await Promise.all(tabs.slice(1).map((t) => t.join(code)));
  say('mixed', `Chrome and WebKit share room ${code}`);
  await tabs[0].click('Start the round');
  const { det, under } = await roles(tabs);
  const blind = await det.view();
  assert.deepEqual(blind.entities.filter((e) => e.id !== blind.me), [], 'the blindfolded detective is sent nobody else');
  await det.sees('The case');
  await det.crowded();
  say('mixed', 'one detective, two undercover, blindfold on then off');

  // Undercover: walk to an errand and do it with E.
  const [a, b] = under;
  await runErrand(a);
  await a.shot('undercover');
  say('mixed', 'walked with WASD and finished an errand with E');

  // Running, on the open plaza where nothing is in the way.
  await b.walk(() => ({ x: -10, z: 3.6 }), 1);
  const walking = await b.pace(false, { x: 10, z: 3.6 });
  await b.walk(() => ({ x: -10, z: 3.6 }), 1);
  const running = await b.pace(true, { x: 10, z: 3.6 });
  assert.ok(running > walking * 1.4, `Shift runs (${walking.toFixed(1)} → ${running.toFixed(1)} m/s)`);
  assert.ok(await b.page.locator('.stamina:not(.full)').count(), 'running uses up the bar');
  assert.ok((await b.dots([255, 106, 74])) > 8, 'the detective is on the minimap');
  assert.ok((await b.dots([127, 227, 161])) > 8, 'and so are friends');
  assert.equal(await det.dots([127, 227, 161]), 0, 'but the detective is not shown any');
  await b.shot('sprint');
  say('mixed', `${b.name} ran at ${running.toFixed(1)} m/s with Shift; the detective shows on the minimap`);

  // Goofing off: everybody sees the face, and the detective gets a marker.
  let paid = false;
  // The giggles may strike by themselves just before the key does.
  for (let i = 0; i < 3 && !paid; i++) {
    await b.rested();
    // From the front, to see the face.
    const posing = await b.view();
    await b.face(posing.entities.find((e) => e.id === posing.me)!.h + Math.PI);
    await b.page.waitForTimeout(250);
    await b.page.keyboard.press('Space');
    // Labels on the map have no size of their own, so "visible" does not apply to them.
    await det.page.locator('.label.alert').first().waitFor({ state: 'attached', timeout: 3000 });
    await b.sees(/for cheek|cracked up/, 3000);
    paid = await b.has(/for cheek/);
    await b.shot('goof');
    await det.shot('goof-alert');
  }
  assert.ok(paid, 'goofing off on purpose pays');
  assert.ok((await a.page.locator('.label.alert').count()) === 0, 'only the detective gets the marker');
  say('mixed', `${b.name} goofed off and the detective was alerted`);

  // Detective: catch one by clicking, the other with the keyboard.
  const first = (await a.view()).me!;
  const at = (id: number) => (v: View) => v.entities.find((e) => e.id === id)!;
  await det.walk(at(first), 1.6);
  await det.shot('detective');
  for (let i = 0; i < 14 && !(await a.has('You’ve been caught')); i++) {
    await det.walk(at(first), 1.8);
    await det.accuse(first);
    await det.page.waitForTimeout(350);
  }
  await a.sees('You’ve been caught', 1000);
  await det.shot('square-escort');
  await det.walk(() => worldOf('square').jail.door, 1.4);
  await a.sees('Locked in the bandstand', 3000);
  await det.sees('1 in the bandstand');
  await a.page.waitForTimeout(600);
  await a.shot('square-jailed');
  await b.shot('square-jail-afar');
  await Promise.all(tabs.map((t) => t.tidy('somebody in the bandstand')));
  say('mixed', 'tagged with the mouse, then walked to the bandstand and locked in');

  const second = (await b.view()).me!;
  await b.page.reload();
  await b.sees('Your errands');
  assert.equal((await b.view()).me, second);
  say('mixed', 'reloading mid-round gives the same character back');

  await det.walk(at(second), 1.2);
  for (let i = 0; i < 40 && !(await det.has('The detective wins')); i++) {
    const v = await det.view();
    const me = v.entities.find((e) => e.id === v.me)!;
    // Only press Space once the ring is on the right person: the nearest one.
    const near = v.entities.filter((e) => e.id !== v.me).sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z));
    if (near[0].id === second) await det.page.keyboard.press('Space');
    else await det.walk(at(second), 0.75);
    await det.page.waitForTimeout(250);
  }
  await Promise.all(tabs.map((t) => t.sees('The detective wins')));
  await det.page.waitForTimeout(2200);
  await tabs[0].shot('reveal');
  say('mixed', 'tagged with the keyboard; everybody sees the reveal');

  await tabs[0].click('Next round');
  const again = await roles(tabs);
  assert.notEqual(again.det.name, det.name, 'the detective rotates');
  await tabs[0].page.waitForTimeout(200);
  say('mixed', `replayed with a new detective (${det.name} → ${again.det.name})`);
}

/** Four tabs of one browser: wrong guess, timeout, late joiner, lobby, scores. */
async function tabRoom(chrome: Browser) {
  const context = await chrome.newContext({ viewport: { width: 1280, height: 760 } });
  const tabs: Tab[] = [];
  for (const name of ['Ana', 'Ben', 'Cy', 'Dee']) tabs.push(new Tab(name, await context.newPage()));
  const [host] = tabs;
  const code = await host.create();
  for (const t of tabs.slice(1, 3)) await t.join(code);
  for (let i = 0; i < 10; i++) await host.click('Lower: Round length');
  await host.sees('0:30');
  await host.shot('lobby');
  say('tabs', 'several tabs of one browser are separate players; host sets a 30 s round');
  await host.click('Start the round');
  const { det, under } = await roles(tabs.slice(0, 3));
  await det.sees('5 wrong guesses left');
  await det.crowded();

  const mine = new Set(await Promise.all(under.map(async (t) => (await t.view()).me)));
  const v = await det.view();
  const me = v.entities.find((e) => e.id === v.me)!;
  const npc = v.entities.filter((e) => e.id !== v.me && !mine.has(e.id)).sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z))[0].id;
  for (let i = 0; i < 12 && !(await det.has('4 wrong guesses left')); i++) {
    await det.walk((w) => w.entities.find((e) => e.id === npc)!, 1.6);
    await det.accuse(npc);
    await det.page.waitForTimeout(350);
  }
  await det.sees('4 wrong guesses left', 1000);
  say('tabs', 'tagging an NPC costs one guess');

  await tabs[3].page.goto(`${url}/?room=${code}&debug=1`);
  await tabs[3].page.getByLabel('Your nickname').fill('Dee');
  await tabs[3].click(`Join room ${code}`);
  await tabs[3].sees(/You’re watching/);
  assert.equal((await tabs[3].view()).me, null);
  say('tabs', 'a latecomer spectates');

  await Promise.all(tabs.map((t) => t.sees('Undercover wins', 40_000)));
  await host.sees(/2 of them were never found/);
  say('tabs', 'the clock runs out and the undercover side wins');
  await host.click('Back to lobby');
  await host.sees('100 pts');
  assert.equal(await host.page.locator('.players li').count(), 4);
  say('tabs', 'back in the lobby with scores and the new player');

  // Two detectives, with the extras switched off.
  await host.click('Raise: Detectives');
  for (const name of ['Sprinting', 'Minimap']) await host.page.getByRole('switch', { name }).click();
  await host.tidy('settings');
  await host.shot('settings');
  await Promise.all(tabs.slice(1).map((t) => t.click('I’m ready')));
  await tabs[1].page.getByText('Off').nth(1).waitFor();
  await host.click('Start the round');
  await Promise.all(tabs.map((t) => t.sees(/You’re a detective|You’re undercover/)));
  const duty = await Promise.all(tabs.map((t) => t.has('You’re a detective')));
  assert.equal(duty.filter(Boolean).length, 2, 'two detectives');
  const pair = tabs.filter((_, i) => duty[i]);
  assert.ok(await pair[0].has(`You’re working with ${pair[1].name}.`));
  await pair[0].sees('The case');
  await pair[0].crowded();
  assert.equal(await host.page.locator('.minimap, .stamina').count(), 0);
  const seen = await pair[0].view();
  assert.ok(seen.entities.some((e) => e.id === seen.me), 'on the scene');
  await pair[0].page.waitForTimeout(600);
  await pair[0].shot('two-detectives');
  say('tabs', `${pair[0].name} and ${pair[1].name} hunted together, without sprinting or a minimap`);
}

/** Three phones: layouts either way up, walking stick, two-finger input, tap to mark, pinch, app switching. */
async function phoneRoom(chrome: Browser, safari: Browser) {
  const tabs = await Promise.all([Tab.phone(chrome, 'Pia', 390, 760), Tab.phone(safari, 'Ivo', 844, 390), Tab.phone(chrome, 'Sol', 360, 640)]);
  await tabs[0].page.goto(url);
  await tabs[0].page.getByLabel('Your nickname').waitFor();
  await tabs[0].tidy('home');
  await tabs[0].shot('phone-home');
  const code = await tabs[0].create();
  await Promise.all(tabs.slice(1).map((t) => t.join(code)));
  await tabs[0].sees('Start the round');
  await Promise.all(tabs.map((t) => t.tidy('lobby')));
  await Promise.all([tabs[0].shot('phone-lobby'), tabs[1].shot('phone-lobby-side')]);
  say('phones', 'home and lobby fit upright and sideways screens');

  await tabs[0].click('Start the round');
  const { det, under } = await roles(tabs);
  await Promise.all(under.map((t) => t.tidy('briefing')));
  await det.sees('The case');
  await Promise.all(tabs.map((t) => t.tidy('playing')));
  await Promise.all(tabs.map((t) => t.shot(`phone-play-${t === det ? 'detective' : t.name}`)));
  say('phones', 'nothing overlaps during play');

  const [a, b] = under;
  await runErrand(a);
  await a.tidy('busy');
  await a.shot('phone-errand');
  say('phones', `${a.name} walked with the stick and did an errand with the button`);

  // Two fingers: keep walking with one thumb while the other presses the button.
  const start = await b.view();
  const at = (id: number) => (v: View) => v.entities.find((e) => e.id === id)!;
  await b.fingers!.press(1, 90, b.page.viewportSize()!.height * 0.74);
  await b.fingers!.move(1, 134, b.page.viewportSize()!.height * 0.74);
  await b.page.waitForTimeout(500);
  await b.act();
  await b.page.waitForTimeout(300);
  await b.fingers!.lift(1);
  await b.page.waitForTimeout(300);
  const [p, q] = [at(start.me!)(start), at(start.me!)(await b.view())];
  assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 0.2, 'the stick keeps working with a second finger down');

  // Looking around first and walking second is not a pinch, and the thumb that runs can look as well.
  const middle = b.page.viewportSize()!;
  await b.fingers!.press(6, middle.width * 0.7, middle.height * 0.3);
  await b.page.waitForTimeout(350);
  const still = await b.view();
  await b.fingers!.press(1, 90, middle.height * 0.74);
  for (const x of [105, 120, 134]) await b.fingers!.move(1, x, middle.height * 0.74);
  await b.fingers!.move(6, middle.width * 0.7 + 30, middle.height * 0.3);
  await b.page.waitForTimeout(500);
  const strolled = await b.view();
  await b.fingers!.lift(1);
  await b.fingers!.lift(6);
  assert.equal(strolled.zoom, still.zoom, 'the second thumb does not zoom');
  assert.ok(Math.hypot(at(start.me!)(strolled).x - at(start.me!)(still).x, at(start.me!)(strolled).z - at(start.me!)(still).z) > 0.2, 'the second thumb walks');
  assert.ok(Math.abs(wrap(strolled.yaw - still.yaw)) > 0.15, 'while the first looks');
  const run = (await b.page.locator('.pad .run').boundingBox())!;
  await b.fingers!.press(5, run.x + run.width / 2, run.y + run.height / 2);
  await b.fingers!.move(5, run.x + run.width / 2 - 60, run.y + run.height / 2);
  assert.ok(wrap((await b.view()).yaw - strolled.yaw) < -0.3, 'sliding off Run turns the camera');
  await b.fingers!.lift(5);
  assert.ok(!(await b.has('Drag on the left to walk')), 'nobody is told what they know already');
  say('phones', `${b.name} looked with one thumb and walked with the other`);

  // Swiping back in the middle of a round goes nowhere.
  await b.page.goBack();
  await b.sees('Still here!', 3000);
  assert.equal((await b.view()).me, start.me);
  say('phones', `${b.name} swiped back by accident and stayed`);

  await b.rested();
  const goof = (await b.page.getByRole('button', { name: 'Goof' }).boundingBox())!;
  await b.fingers!.tap(2, goof.x + goof.width / 2, goof.y + goof.height / 2);
  await b.sees(/for cheek/, 3000);
  await b.shot('phone-goof');
  await b.page.waitForTimeout(1600);
  say('phones', `${b.name} goofed off with the button`);

  // Goofing off comes with a free run; let it wear off, and find somewhere with nothing in the way.
  await b.page.waitForTimeout(1500);
  await b.walk(() => ({ x: -10, z: 3.6 }), 1);
  const slow = await b.pace(false, { x: 10, z: 3.6 });
  await b.walk(() => ({ x: -10, z: 3.6 }), 1);
  const quick = await b.pace(true, { x: 10, z: 3.6 });
  assert.ok(quick > slow * 1.4, `Run runs (${slow.toFixed(1)} → ${quick.toFixed(1)} m/s)`);
  say('phones', `${b.name} held Run: ${slow.toFixed(1)} → ${quick.toFixed(1)} m/s`);

  // Pinching out brings the square closer.
  const { width: w, height: h } = b.page.viewportSize()!;
  const before = (await b.view()).zoom;
  await b.fingers!.press(3, w * 0.62, h * 0.45);
  await b.fingers!.press(4, w * 0.72, h * 0.45);
  for (let i = 1; i <= 5; i++) await b.fingers!.move(4, w * (0.72 + i * 0.03), h * 0.45);
  await b.fingers!.lift(4);
  await b.fingers!.lift(3);
  assert.ok((await b.view()).zoom < before * 0.9, 'pinching zooms');
  say('phones', `${b.name} used two fingers at once and pinched to zoom`);

  // Leaving for another app and coming back.
  await b.page.evaluate(async () => {
    let state = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 3300));
    state = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await b.page.waitForTimeout(600);
  assert.equal((await b.view()).me, start.me);
  await b.walk(() => ({ x: 0, z: 5 }), 1.5);
  say('phones', `${b.name} switched apps and carried on as the same character`);

  // A tap marks; only the button tags.
  const prey = (await a.view()).me!;
  await det.walk(at(prey), 1.5);
  let marked = false;
  for (let i = 0; i < 12 && !(await a.has('You’ve been caught')); i++) {
    const seen = await det.view();
    await det.face(angle(at(seen.me!)(seen), at(prey)(seen)));
    await det.page.waitForTimeout(90);
    await det.fingers!.tap(3, ...at(prey)(await det.view()).screen);
    await det.page.waitForTimeout(150);
    if ((await det.view()).target !== prey) {
      await det.walk(at(prey), 0.9);
      continue;
    }
    if (!marked) {
      await det.sees('5 wrong guesses left').catch(() => {});
      assert.ok(!(await a.has('You’ve been caught')), 'a tap alone does not tag');
      await det.shot('phone-tag');
    }
    marked = true;
    await det.act();
    await det.page.waitForTimeout(400);
  }
  await a.sees('You’ve been caught', 2000);
  await Promise.all(tabs.map((t) => t.tidy('somebody caught')));
  assert.ok(marked);
  say('phones', `${det.name} marked by tapping and tagged with the button`);

  await a.quit();
  await a.sees('Create a room');
  await b.quit();
  await det.sees('The detective wins');
  await det.page.waitForTimeout(3500);
  await det.tidy('reveal');
  await det.shot('phone-reveal');
  say('phones', 'the reveal fits');
}

/** South Brunswick High: caught, led away, locked up in Manny's Room, and broken out again. */
async function schoolRoom(chrome: Browser) {
  const tabs = await Promise.all([Tab.open(chrome, 'Max'), Tab.open(chrome, 'Zoe'), Tab.phone(chrome, 'Kit', 390, 760)]);
  const code = await tabs[0].create();
  await tabs[0].page.getByRole('radio', { name: 'South Brunswick High' }).click();
  await Promise.all(tabs.slice(1).map((t) => t.join(code)));
  await tabs[1].sees('South Brunswick High');
  await tabs[0].page.waitForTimeout(600);
  await tabs[0].shot('school-lobby');
  await Promise.all(tabs.map((t) => t.tidy('school lobby')));
  await tabs[2].shot('school-lobby-phone');
  await tabs[0].click('Start the round');
  const { det, under: [a, b] } = await roles(tabs);
  await det.sees('The case');
  await det.crowded();
  assert.equal((await a.view()).map, 'school');
  const { jail } = worldOf('school');
  const at = (id: number) => (v: View) => v.entities.find((e) => e.id === id)!;
  const prey = (await a.view()).me!;
  /** Other people are drawn slightly in the past, so the picture gets a moment to catch up. */
  const seenBehindBars = async (expected: boolean) => {
    for (let i = 0; i < 15; i++) {
      const p = at(prey)(await b.view());
      if (worldOf('school').nav.isReachable(p.x, p.z) !== expected) return true;
      await b.page.waitForTimeout(100);
    }
    return false;
  };

  for (let i = 0; i < 15 && !(await a.has('You’ve been caught')); i++) {
    await det.walk(at(prey), 1.5);
    await det.accuse(prey);
    await det.page.waitForTimeout(350);
  }
  await a.sees('You’ve been caught', 1000);
  await det.page.locator('.label.deliver').waitFor({ state: 'attached' });
  await det.walk(() => ({ x: 9, z: -1 }), 1.2).catch(() => {});
  await Promise.all(tabs.map((t) => t.tidy('somebody caught')));
  await det.shot('school-escort');
  if (await a.has('You’ve been caught')) await det.walk(() => jail.door, 1.4);
  await a.sees('Locked in Manny’s Room', 3000);
  assert.ok(await seenBehindBars(true), 'the prisoner is behind bars');
  await b.page.locator('.label.deliver').waitFor({ state: 'attached' });
  await Promise.all(tabs.map((t) => t.tidy('somebody in jail')));
  await a.shot('school-jailed');
  await tabs[2].shot('school-phone');
  say('school', `${det.name} caught ${a.name} and walked them to Manny’s Room`);

  await det.walk(() => ({ x: 0, z: 12 }), 1.5);
  const spots = worldOf('school').slots.filter((s) => s.kind === jail.kind);
  for (let i = 0; i < 12 && (await a.has('Locked in Manny’s Room')); i++) {
    await b.walk(() => spots[i % 2], 0.7);
    if (!(await b.has('Let them out of Manny’s Room'))) continue;
    await b.act();
    if (i === 0) await b.shot('school-rescue');
    await a.sees('Your errands', 5000).catch(() => {});
  }
  await a.sees('Your errands', 1000);
  await det.sees(`Jailbreak! ${a.name} got out!`, 3000);
  assert.ok(await b.has(/for the rescue/), 'the rescuer is paid');
  await det.sees(`2 still hiding`);
  assert.ok(await seenBehindBars(false), 'back among the crowd');
  await a.walk(() => ({ x: 9, z: 0 }), 1.5);
  say('school', `${b.name} let ${a.name} out, who walked away`);
}

/** The museum: looking around with the mouse, first person, and a chase through the arches. */
async function museumRoom(chrome: Browser) {
  const tabs = await Promise.all([Tab.open(chrome, 'Uma'), Tab.open(chrome, 'Gus'), Tab.phone(chrome, 'Lin', 390, 760)]);
  const code = await tabs[0].create();
  await tabs[0].page.getByRole('radio', { name: 'Museum of Odd Art' }).click();
  // A lot happens in this one.
  for (let i = 0; i < 12; i++) await tabs[0].click('Raise: Round length');
  await tabs[0].sees('6:00');
  await Promise.all(tabs.slice(1).map((t) => t.join(code)));
  await tabs[1].sees('Museum of Odd Art');
  await tabs[0].page.waitForTimeout(1500);
  await tabs[0].shot('museum-lobby');
  await Promise.all(tabs.map((t) => t.tidy('museum lobby')));
  await tabs[2].shot('museum-lobby-phone');
  await tabs[0].click('Start the round');
  const { det, under } = await roles(tabs);
  await det.sees('The case');
  await det.crowded();
  assert.equal((await det.view()).map, 'museum');
  const { jail } = worldOf('museum');
  const at = (id: number) => (v: View) => v.entities.find((e) => e.id === id)!;
  const plain = (await det.view()).looking || (await det.view()).captured;
  assert.ok(!plain && (await det.view()).above, 'the detective looks down from above, with an ordinary cursor');
  const self = async (t: Tab) => { const v = await t.view(); return at(v.me!)(v); };

  // Whoever is at a computer tries out the mouse.
  const [a, b] = [...under].sort((p, q) => Number(!!p.fingers) - Number(!!q.fingers));
  await a.walk(() => ({ x: 0, z: 13 }), 1.5);
  assert.ok((await a.view()).captured, 'a key hands over the mouse');
  await a.nudge(0, 0);
  const before = await a.view();
  await a.nudge(200, 0);
  const turned = wrap((await a.view()).yaw - before.yaw);
  assert.ok(Math.abs(turned - 200 * 0.0024) < 0.08, `moving the mouse right turns right (${turned.toFixed(2)})`);
  await a.nudge(0, 50);
  assert.ok((await a.view()).pitch > before.pitch + 0.05, 'moving it down looks down');
  await a.nudge(0, -50);
  await a.page.keyboard.press('Escape');
  await a.sees('to look around');
  const freed = await a.view();
  await a.nudge(-150, 0);
  assert.deepEqual([(await a.view()).yaw, freed.captured], [freed.yaw, false], 'Escape gives the cursor back');
  await a.page.mouse.click(640, 420);
  await a.sees('free the cursor');
  assert.ok((await a.view()).looking, 'a click returns to looking around');
  for (const yaw of [-1.9, -1.2]) {
    // Brushing past somebody nudges people sideways, so only a walk with nobody in the way counts.
    let way: number | null = null;
    for (let i = 0; i < 12 && way === null; i++) {
      await a.walk(() => ({ x: 0, z: 13 }), 1.5);
      await a.face(yaw);
      const from = await self(a);
      let room = Infinity;
      await a.page.keyboard.down('w');
      for (let k = 0; k < 7; k++) {
        await a.page.waitForTimeout(100);
        const v = await a.view();
        const me = at(v.me!)(v);
        for (const e of v.entities) if (e.id !== v.me) room = Math.min(room, Math.hypot(e.x - me.x, e.z - me.z));
      }
      await a.page.keyboard.up('w');
      if (room > 0.9) way = angle(from, await self(a));
    }
    assert.ok(way !== null && Math.abs(wrap(way - yaw)) < 0.12, `W walks where the camera looks (${way?.toFixed(2)} for ${yaw})`);
  }
  await a.shot('museum-play');
  await a.page.keyboard.press('v');
  await a.page.waitForTimeout(400);
  assert.equal((await a.view()).zoom, 0, 'V switches to first person');
  await a.shot('museum-first-person');
  await a.page.keyboard.press('v');
  assert.ok((await a.view()).zoom > 1, 'and back');
  say('museum', `${a.name} looked around with the mouse, walked where they looked, and tried first person`);

  await runErrand(a);
  await a.shot('museum-errand');
  await Promise.all(tabs.map((t) => t.tidy('museum')));
  await b.shot('museum-other');
  say('museum', `${a.name} finished an errand`);

  for (const t of [a, b]) {
    const prey = (await t.view()).me!;
    // Right by the door, being caught and being locked up are the same moment.
    const caught = async () => (await t.has(/You’ve been caught|Locked in the display case/)) || (await t.has('The detective wins'));
    for (let i = 0; i < 20 && !(await caught()); i++) {
      await det.walk(at(prey), 1.7);
      if (i === 0) await det.shot(`museum-hunt-${t === a ? 1 : 2}`);
      await det.accuse(prey);
      await det.page.waitForTimeout(350);
    }
    assert.ok(await caught(), `${det.name} caught ${t.name}`);
    if (t === b) break;
    await det.walk(() => jail.door, 1.4);
    await a.sees('Locked in the display case', 3000);
    await a.page.waitForTimeout(600);
    await Promise.all(tabs.map((each) => each.tidy('somebody on display')));
    await a.shot('museum-jailed');
    await det.shot('museum-exhibit');
    say('museum', `${a.name} was put on display`);

    // Freed by whoever is left, then caught all over again.
    await det.walk(() => ({ x: 0, z: 14 }), 1.5);
    const spots = worldOf('museum').slots.filter((s) => s.kind === jail.kind);
    for (let i = 0; i < 12 && (await a.has('Locked in the display case')); i++) {
      await b.walk(() => spots[i % 2], 0.7);
      if (!(await b.has('Let them out of the display case'))) continue;
      await b.act();
      await a.sees('Your errands', 5000).catch(() => {});
    }
    await a.sees('Your errands', 1000);
    say('museum', `${b.name} let ${a.name} out`);
    // Nobody stays around after that.
    await a.walk(() => ({ x: 14, z: -10.5 }), 1);
    for (let i = 0; i < 20 && !(await caught()); i++) {
      await det.walk(at(prey), 1.7);
      await det.accuse(prey);
      await det.page.waitForTimeout(350);
    }
    assert.ok(await caught(), `${det.name} caught ${a.name} again`);
    await det.walk(() => jail.door, 1.4);
    await a.sees('Locked in the display case', 3000);
  }
  await Promise.all(tabs.map((t) => t.sees('The detective wins')));
  assert.equal((await a.view()).captured, false, 'the cursor is back for the results');
  await det.page.waitForTimeout(2600);
  await tabs[0].shot('museum-reveal');
  say('museum', `${det.name} caught both of them`);
}

/** The Grand Gallery: up the stairs, and other people down again without using them. */
async function galleryRoom(chrome: Browser) {
  const world = worldOf('gallery');
  const tabs = await Promise.all([Tab.open(chrome, 'Ivy'), Tab.open(chrome, 'Ned'), Tab.phone(chrome, 'Sol', 390, 760)]);
  const code = await tabs[0].create();
  await tabs[0].page.getByRole('radio', { name: 'The Grand Gallery' }).click();
  for (let i = 0; i < 12; i++) await tabs[0].click('Raise: Round length');
  await tabs[0].sees('6:00');
  await Promise.all(tabs.slice(1).map((t) => t.join(code)));
  await tabs[1].sees('The Grand Gallery');
  await tabs[0].page.waitForTimeout(1500);
  await tabs[0].shot('gallery-lobby');
  await Promise.all(tabs.map((t) => t.tidy('gallery lobby')));
  await tabs[0].click('Start the round');
  const { det, under } = await roles(tabs);
  await det.sees('The case');
  await det.crowded();
  assert.equal((await det.view()).map, 'gallery');
  const [a, b] = [...under].sort((p, q) => Number(!!p.fingers) - Number(!!q.fingers));
  const at = (id: number) => (v: View) => v.entities.find((e) => e.id === id)!;
  const players = new Set(await Promise.all(tabs.map(async (t) => (await t.view()).me!)));

  await a.walk(() => ({ x: 5.8, z: -12.2 }), 0.8);
  assert.ok((await a.view()).height < 0.1, 'the gallery is downstairs');
  await a.shot('gallery-stairs');
  await a.walk(() => ({ x: -5.4, z: -14.6 }), 0.8);
  assert.ok((await a.view()).height > 3.2, 'the stairs lead up');
  say('gallery', `${a.name} climbed the stairs to the balcony`);

  /** Gets hold of an NPC in some part of the building, however each device does that. */
  const lift = async (t: Tab, where: (e: EntityState) => boolean): Promise<number> => {
    for (const end = Date.now() + 60_000; Date.now() < end; ) {
      const v = await t.view();
      const me = at(v.me!)(v);
      const near = v.entities.filter((e) => !players.has(e.id) && (e.act < Act.Vent || e.act === Act.Stand) && where(e)).sort((p, q) => world.gap(p, me) - world.gap(q, me))[0];
      if (!near) {
        await t.page.waitForTimeout(200);
        continue;
      }
      await t.walk((w) => at(near.id)(w) ?? near, 1).catch(() => {});
      if (!(await t.view()).hands.can) continue;
      if (!t.fingers) await t.page.keyboard.press('f');
      else {
        const button = t.page.getByRole('button', { name: 'Lift' });
        if (await button.count()) await button.tap({ timeout: 500 }).catch(() => {});
        else await t.fingers.tap(3, ...at(near.id)(await t.view()).screen);
      }
      for (let i = 0; i < 6; i++) {
        await t.page.waitForTimeout(80);
        const w = await t.view();
        if (w.hands.full) return w.entities.find((e) => e.act === Act.Held)!.id;
      }
    }
    throw new Error(`${t.name} never got hold of anybody`);
  };
  /** Holds on for a moment, then lets go. Returns what others saw happen. */
  const toss = async (t: Tab, id: number, witness: Tab, shot: string) => {
    const box = t.fingers && (await t.page.locator('.pad .throw').boundingBox())!;
    if (box) await t.fingers!.press(4, box.x + box.width / 2, box.y + box.height / 2);
    else await t.page.keyboard.down('f');
    await t.page.waitForTimeout(1250);
    assert.ok((await t.view()).hands.force > 0.8, 'holding on winds up');
    await t.tidy('winding up');
    if (box) await t.fingers!.lift(4);
    else await t.page.keyboard.up('f');
    const seen = new Set<number>();
    for (let i = 0; i < 40 && !seen.has(Act.Down); i++) {
      await witness.page.waitForTimeout(40);
      seen.add(at(id)(await witness.view()).act);
      if (i === 5) await t.shot(shot);
    }
    assert.ok(seen.has(Act.Fly) && seen.has(Act.Down), `${id} flew and came down (${[...seen]})`);
    return at(id)(await witness.view());
  };

  const balcony = (e: EntityState) => e.x > -7.6 && e.x < -3.8 && e.z > -13.5 && e.z < 1.5;
  let fell: EntityState | null = null;
  for (let i = 0; i < 4 && !fell; i++) {
    const id = await lift(a, balcony);
    if (i === 0) {
      await a.sees('Put down');
      await a.tidy('hands full');
      // A tap is not a throw.
      await a.page.keyboard.press('f');
      await a.page.waitForTimeout(300);
      assert.equal(at(id)(await a.view()).act === Act.Fly, false);
      assert.equal((await a.view()).hands.full, false, 'a tap puts people down');
      continue;
    }
    // Up to the railing, and over it.
    await a.walk((v) => ({ x: -4.2, z: Math.max(-12.5, Math.min(1, at(v.me!)(v).z)) }), 0.5);
    if (!(await a.view()).hands.full) continue;
    await a.face(0);
    const down = await toss(a, id, det, 'gallery-throw');
    if (down.x > -3.4) fell = down;
  }
  assert.ok(fell && world.floorAt(fell.x, fell.z) < 3, 'over the railing is downstairs');
  say('gallery', `${a.name} picked up an NPC and threw them off the balcony`);

  for (const t of [b, det]) {
    const id = await lift(t, () => true);
    await t.page.waitForTimeout(250);
    await t.shot(t === det ? 'gallery-guard' : 'gallery-lift');
    await t.tidy('hands full');
    await toss(t, id, a, t === det ? 'gallery-guard-throw' : 'gallery-throw-2');
    say('gallery', `${t.name}${t.fingers ? ', on a phone,' : ''} threw somebody as ${t === det ? 'the detective' : 'undercover'}`);
  }

  await runErrand(a);
  await a.shot('gallery-errand');
  const prey = (await a.view()).me!;
  const caught = () => a.has(/You’ve been caught|Locked in the holding cell/);
  for (let i = 0; i < 20 && !(await caught()); i++) {
    await det.walk(at(prey), 1.7);
    await det.accuse(prey);
    await det.page.waitForTimeout(350);
  }
  assert.ok(await caught(), `${det.name} caught ${a.name}`);
  await det.walk(() => world.jail.door, 1.4);
  await a.sees('Locked in the holding cell', 3000);
  await a.page.waitForTimeout(600);
  await Promise.all(tabs.map((t) => t.tidy('somebody in the holding cell')));
  await a.shot('gallery-jailed');
  await det.shot('gallery-cell');
  say('gallery', `${a.name} was caught and locked up in security`);
}

const flags = ['--use-angle=default', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
/** Nobody else around: walking about, hiding from the computer and looking for it. Then hiding from it together. */
async function soloRoom(chrome: Browser) {
  const [me, phone] = await Promise.all([Tab.open(chrome, 'Ada', true), Tab.phone(chrome, 'Bo', 390, 760)]);
  const [code] = await Promise.all([me.create(), phone.create()]);
  await Promise.all([me, phone].map((t) => t.tidy('alone in the lobby')));
  await me.shot('solo-lobby');
  await phone.shot('solo-lobby-phone');
  await Promise.all([me, phone].map((t) => t.click('Explore')));
  await Promise.all([me, phone].map((t) => t.sees('have a look around')));
  await phone.crowded();
  await phone.shot('solo-briefing-phone');
  // This browser keeps the mouse to itself, so the camera follows the cursor.
  await me.nudge(0, 0);
  const start = await me.view();
  assert.deepEqual([start.looking, start.captured], [true, false]);
  await me.nudge(250, 0);
  const turned = wrap((await me.view()).yaw - start.yaw);
  assert.ok(Math.abs(turned - 250 * 0.0024) < 0.02, `the camera follows the cursor without a click (${turned.toFixed(2)})`);
  await me.page.mouse.move(1278, 420);
  const side = (await me.view()).yaw;
  await me.page.waitForTimeout(400);
  const further = wrap((await me.view()).yaw - side);
  assert.ok(further > 0.4 && further < 2, `and keeps turning at the side of the window (${further.toFixed(2)})`);
  await me.page.mouse.move(640, 420);
  const rest = (await me.view()).yaw;
  await me.page.waitForTimeout(200);
  assert.equal((await me.view()).yaw, rest, 'but not in the middle');
  say('solo', `${me.name} looked around without clicking, in a browser that keeps the mouse to itself`);
  await runErrand(me);
  await Promise.all([me, phone].map((t) => t.tidy('alone in a round')));
  say('solo', `${me.name} explored alone and finished an errand`);

  await me.quit();
  const again = await me.create();
  assert.notEqual(again, code);
  await me.click('Undercover');
  await me.sees('Inspector Clank can’t see you yet');
  await me.crowded();
  await me.tidy('hiding from the computer');
  await me.shot('solo-undercover');
  const round = () => (app.rooms.get(again) as unknown as { round: Round }).round;
  const [cop] = round().detectives;
  const at = (id: number) => (v: View) => v.entities.find((e) => e.id === id)!;
  const before = at(cop.entity)(await me.view());
  await me.page.waitForFunction(() => (window as unknown as { blendin: { debug(): View } }).blendin.debug().rest <= 0 && !document.querySelector('.briefing'));
  // Asking for it: pulling faces right in front of the detective, until that has consequences.
  const caught = () => me.has(/You’ve been caught|Locked in the bandstand|wins/);
  for (let i = 0; i < 6 && !(await caught()); i++) {
    for (let k = 0; k < 40 && !(await caught()); k++) {
      const v = await me.view();
      const [a, b] = [at(v.me!)(v), at(cop.entity)(v)];
      if (Math.hypot(a.x - b.x, a.z - b.z) < 5 && v.rest <= 0) break;
      await me.walk(at(cop.entity), 4.5).catch(() => {});
      await me.page.waitForTimeout(250);
    }
    await me.page.keyboard.press('Space');
    if (i === 0) await me.page.waitForTimeout(500).then(() => me.shot('solo-goof'));
    for (let k = 0; k < 30 && !(await caught()); k++) await me.page.waitForTimeout(100);
  }
  assert.ok(await caught(), 'the computer catches whoever clowns about in front of it');
  await me.shot('solo-caught');
  const after = at(cop.entity)(await me.view());
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > 1, 'the computer walks about');
  await me.sees(/Locked in the bandstand|wins/, 25_000);
  await me.page.waitForTimeout(500);
  await me.tidy('locked up by the computer');
  await me.shot('solo-jailed');
  say('solo', `${me.name} was caught by a computer detective and led to the bandstand`);

  await me.quit();
  const third = await me.create();
  await me.page.getByRole('radio', { name: 'Museum of Odd Art' }).click();
  await me.click(/^Detective$/);
  await me.sees('3 computer players are getting into character');
  await me.sees('The case');
  await me.crowded();
  // Down one vent and up another.
  const { vents } = worldOf('museum');
  await me.walk(() => vents[3], 0.8);
  await me.sees(/Vent to/);
  await me.tidy('at a vent');
  const there = vents.indexOf(vents.find((v) => v.name === 'the old bones')!);
  const pixel = await me.page.evaluate(([x, z]) => (window as unknown as { blendin: { project(x: number, y: number, z: number): number[] } }).blendin.project(x, 0, z), [vents[there].x, vents[there].z] as const);
  const [cx, cy] = [Math.max(330, Math.min(950, pixel[0])), Math.max(230, Math.min(560, pixel[1]))];
  await me.page.mouse.move(cx, cy);
  await me.sees(`Vent to ${vents[there].name}`);
  await me.shot('vent');
  await me.page.keyboard.press('e');
  await me.sees(/Vent again in/, 3000);
  const landed = await me.view();
  assert.ok(Math.hypot(at(landed.me!)(landed).x - vents[there].x, at(landed.me!)(landed).z - vents[there].z) < 0.5, 'comes out where they pointed');
  say('solo', `${me.name} crawled through a vent`);
  const hunt = (app.rooms.get(third) as unknown as { round: Round }).round;
  const hiders = [...hunt.parts.values()].filter((p) => p.computer);
  assert.equal(hiders.length, 3);
  // They let each other out, so this can take more than one go.
  for (let i = 0; i < 60 && !hunt.result; i++) {
    const v = await me.view();
    const near = hiders.filter((h) => h.caughtAt === null).sort((p, q) => [p, q].map((h) => Math.hypot(at(h.entity)(v).x - at(v.me!)(v).x, at(h.entity)(v).z - at(v.me!)(v).z)).reduce((a, b) => a - b))[0];
    if (!near) continue;
    await me.walk(at(near.entity), 1.7);
    await me.accuse(near.entity);
    await me.page.waitForTimeout(350);
    if (near.caughtAt !== null && !hunt.result) await me.walk(() => worldOf('museum').jail.door, 1.4);
  }
  await me.sees('The detective wins', 3000);
  await me.page.waitForTimeout(1500);
  await me.tidy('alone with the results');
  await me.shot('solo-results');
  say('solo', `${me.name} caught all three computer players`);

  // Two people, and nobody has to be the detective.
  await me.click('Back to lobby');
  await phone.quit();
  await phone.join(third);
  await me.sees('Switch on the computer detective');
  await me.page.getByRole('switch', { name: 'Computer detective' }).click();
  await Promise.all([me, phone].map((t) => t.tidy('a computer detective in the lobby')));
  await me.shot('duo-lobby');
  await me.click('Start the round');
  await Promise.all([me, phone].map((t) => t.sees('You’re undercover')));
  await Promise.all([me, phone].map((t) => t.sees('Inspector Clank can’t see you yet')));
  await phone.crowded();
  await Promise.all([me, phone].map((t) => t.tidy('two against the computer')));
  await phone.shot('duo-phone');
  say('solo', `${me.name} and ${phone.name} went undercover together`);
}

/** All the screens of the game on small, squat, narrow and big touch screens, browser bars taken off. */
async function sizesRoom(chrome: Browser) {
  const longest = KIND_LIST.map((k) => KINDS[k].label).sort((a, b) => b.length - a.length).slice(0, 4);
  const look = async ([name, width, height]: [string, number, number]) => {
    const tab = await Tab.phone(chrome, name, width, height);
    const where = (what: string) => tab.tidy(`${what} at ${width}×${height}`);
    await tab.page.goto(url);
    const create = tab.page.getByRole('button', { name: 'Create a room' });
    await create.waitFor();
    await where('home');
    const box = (await create.boundingBox())!;
    assert.ok(box.y + box.height <= height, `the first button is in sight at ${width}×${height}`);
    const code = await tab.create();
    await where('lobby');
    /** Whatever starts a round is there without scrolling. */
    const handy = async (what: string) => {
      const b = (await tab.page.getByRole('button', { name: 'Undercover' }).boundingBox())!;
      assert.ok(b.y >= 0 && b.y + b.height <= height, `${what}: a round can be started without scrolling at ${width}×${height}`);
    };
    await handy('lobby');
    for (const fold of await tab.page.locator('.fold summary').all()) await fold.tap();
    await tab.page.evaluate(() => { document.querySelector('.lobby')!.scrollTop = 0; });
    await where('lobby unfolded');
    await handy('lobby unfolded');
    await tab.click('Undercover');
    await tab.sees('You’re undercover');
    // The errands are drawn by lot. These are the longest there are.
    await tab.page.evaluate((labels) => document.querySelectorAll('.errands li').forEach((li, i) => { li.lastChild!.textContent = labels[i]; }), longest);
    await where('briefing');
    await tab.crowded();
    await tab.sees(/^Round 1/);
    await where('undercover');
    // Nothing is written underneath the controls, or off the screen.
    await tab.page.waitForTimeout(500);
    const hidden = await tab.page.evaluate(() => {
      const panels = [...document.querySelectorAll('.pad button, .minimap, .hud .card, .hud .timer')].map((e) => e.getBoundingClientRect());
      return [...document.querySelectorAll('.label.errand')].filter((e) => {
        const { x, y } = e.getBoundingClientRect();
        return x < 0 || x > innerWidth || y < 0 || y > innerHeight || panels.some((p) => x > p.left && x < p.right && y > p.top && y < p.bottom);
      }).map((e) => e.textContent);
    });
    assert.deepEqual(hidden, [], `signposts in the clear at ${width}×${height}`);
    const round = () => (app.rooms.get(code) as unknown as { round: { phaseTicks: number } }).round;
    round().phaseTicks = 2;
    await tab.sees('Undercover wins');
    await tab.page.waitForTimeout(1000);
    await where('results');
    await handy('results');
    await tab.shot(`size-${width}x${height}-results`);
    await tab.click('Detective');
    await tab.sees('The case');
    await where('detective');
    await tab.shot(`size-${width}x${height}-detective`);
    await tab.page.context().close();
  };
  // Safari on an iPhone SE and a 15 on their sides, the narrowest phone around, and iPads.
  const sizes: [string, number, number][] = [['Ann', 375, 553], ['Bea', 734, 343], ['Cy', 320, 568], ['Dee', 640, 320], ['Eli', 820, 1106], ['Fay', 1180, 746]];
  for (let i = 0; i < sizes.length; i += 2) await Promise.all(sizes.slice(i, i + 2).map(look));
  say('sizes', `everything fits on ${sizes.map(([, w, h]) => `${w}×${h}`).join(', ')}`);
}

const [chrome, safari] = await Promise.all([chromium.launch({ channel: 'chrome', args: flags }), webkit.launch()]);
let failed = false;
try {
  const rooms = { mixed: () => mixedRoom(chrome, safari), tabs: () => tabRoom(chrome), phones: () => phoneRoom(chrome, safari), school: () => schoolRoom(chrome), museum: () => museumRoom(chrome), gallery: () => galleryRoom(chrome), solo: () => soloRoom(chrome) };
  const later = { sizes: () => sizesRoom(chrome) };
  const only = process.argv.slice(2);
  const play = (some: Record<string, () => Promise<void>>) => Promise.allSettled(Object.entries(some).filter(([name]) => !only.length || only.includes(name)).map(([, run]) => run()));
  const results = [...await play(rooms), ...await play(later)];
  for (const r of results) {
    if (r.status === 'rejected') {
      failed = true;
      console.error(r.reason);
    }
  }
  if (problems.length) {
    failed = true;
    console.error('Browser errors:\n' + problems.join('\n'));
  }
} finally {
  await Promise.all([chrome.close(), safari.close()]);
  await app.close();
}
console.log(failed ? 'FAILED' : 'All browser checks passed.');
process.exit(failed ? 1 : 0);
