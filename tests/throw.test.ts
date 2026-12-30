import { describe, expect, it } from 'vitest';
import { BODY_RADIUS, CARRY_PACE, CARRY_SECONDS, DEFAULT_SETTINGS, DOWN_SECONDS, DT, LIFT_COOLDOWN, LIFT_RANGE, TAG_COOLDOWN, TICK_RATE, WALK_SPEED } from '../shared/constants';
import { Act } from '../shared/map';
import { MAP_IDS, WORLDS, worldOf, type MapId } from '../shared/maps';
import { PIT, UP } from '../shared/maps/gallery';
import { FULL_FORCE, Press, RUN, THROW } from '../shared/protocol';
import { dirOf, makeBody, Stage } from '../shared/sim';
import { decodeSnapshot } from '../shared/snapshot';
import { Town } from '../shared/town';
import { Live } from '../client/game/live';
import { Round } from '../server/round';
import { Sleuth, type Person } from '../server/sleuth';

const EAST = dirOf(0);
const seconds = (n: number) => Math.round(n * TICK_RATE);

/** A round with nobody in it but players and one NPC, all of them where they are told to be. */
function stage(map: MapId = 'square', at = { x: 0, z: 11 }, extra = {}) {
  const r = new Round(1, { ...DEFAULT_SETTINGS, map, npcCount: 10, giggles: 0, camping: 0, ...extra }, ['det'], ['a', 'b'], 1);
  while (r.phase === 'countdown') r.step();
  const entity = (id: string) => r.parts.get(id)!.entity;
  const crowd = r.town.brains.flatMap((brain, i) => (brain ? [i] : []));
  const [npc, ...others] = crowd;
  for (const i of others) r.town.gone.add(i);
  // It does as it is told.
  r.town.brains[npc] = null;
  const seqs: Record<string, number> = {};
  const body = (id: string | number) => r.town.bodies[typeof id === 'string' ? entity(id) : id];
  const put = (id: string | number, x: number, z: number, h = 0) => { r.town.free(typeof id === 'string' ? entity(id) : id); Object.assign(body(id), { x, z, h }); };
  // The NPC stands still, but would like to get up when it has been thrown.
  const step = () => { r.step(); if (r.phase === 'playing') r.town.drive(npc, 0, false); };
  const press = (id: string, dir: number, keys: number) => { r.input(id, (seqs[id] = (seqs[id] ?? 0) + 1), dir, keys); step(); };
  const wait = (s: number) => { for (let i = 0; i < seconds(s); i++) step(); };
  put('a', at.x, at.z);
  put(npc, at.x + 1, at.z);
  put('b', at.x - 6, at.z);
  put('det', at.x, at.z - 7);
  const acts = () => new Map(decodeSnapshot(r.snapshot()).entities.map((e) => [e.id, e]));
  return { r, npc, entity, body, put, press, wait, acts, a: body('a'), n: r.town.bodies[npc] };
}
/** Steps until somebody has come down again. */
const land = (s: ReturnType<typeof stage>, who = s.n) => {
  let top = 0;
  for (let i = 0; i < 200 && who.stage === Stage.Fly; i++) {
    s.r.step();
    if (who.stage === Stage.Fly) top = Math.max(top, who.y);
  }
  expect(who.stage).toBe(Stage.Down);
  return top;
};

describe('throwing people', () => {
  it('picks up whoever is next to you, carries them along slowly, and puts them down', () => {
    const s = stage();
    s.press('a', 0, Press.Grab);
    expect(s.a.carrying).toBe(s.npc);
    expect(s.r.self('a')![22]).toBe(s.npc);
    expect(s.acts().get(s.entity('a'))!.act).toBe(Act.Carry);
    expect(s.acts().get(s.npc)).toMatchObject({ act: Act.Held, x: 0, z: 11 });
    const from = s.a.x;
    // Running is out of the question.
    for (let i = 0; i < TICK_RATE; i++) s.press('a', EAST, RUN);
    expect(s.a.x - from).toBeCloseTo(WALK_SPEED * CARRY_PACE, 1);
    expect(s.acts().get(s.entity('a'))!.act).toBe(Act.Haul);
    expect(s.n).toMatchObject({ x: s.a.x, z: s.a.z });
    s.press('a', 0, Press.Grab);
    expect(s.a.carrying).toBe(-1);
    expect(s.n.stage).toBe(Stage.Free);
    expect(Math.hypot(s.n.x - s.a.x, s.n.z - s.a.z)).toBeGreaterThan(BODY_RADIUS);
    // Arms need a rest.
    s.press('a', 0, Press.Grab);
    expect(s.a.carrying).toBe(-1);
    expect(s.r.self('a')![22]).toBe(-2);
    s.wait(LIFT_COOLDOWN);
    expect(s.r.self('a')![22]).toBe(-1);
    s.press('a', 0, Press.Grab);
    expect(s.a.carrying).toBe(s.npc);
  });

  it('throws them further the longer it is wound up, the way it is aimed, and has them get up again', () => {
    const lengths = [1, 4, FULL_FORCE].map((force) => {
      const s = stage();
      s.press('a', 0, Press.Grab);
      s.press('a', EAST, THROW * force);
      expect(s.n.stage).toBe(Stage.Fly);
      expect(s.acts().get(s.npc)).toMatchObject({ act: Act.Fly });
      expect(s.acts().get(s.npc)!.y).toBeGreaterThan(1);
      const from = s.a.x;
      land(s);
      expect(Math.abs(s.n.z - s.a.z)).toBeLessThan(1);
      expect(s.acts().get(s.npc)!.act).toBe(Act.Down);
      // Nobody is picked up off the floor.
      s.wait(DOWN_SECONDS + 0.1);
      expect(s.n.stage).toBe(Stage.Free);
      return s.n.x - from;
    });
    expect(lengths[0]).toBeGreaterThan(1.5);
    expect(lengths[1]).toBeGreaterThan(lengths[0] + 1);
    expect(lengths[2]).toBeGreaterThan(lengths[1] + 1);
    expect(lengths[2]).toBeLessThan(12);
  });

  it('works on other players, who are in no position to argue, and hands them back their legs', () => {
    const s = stage();
    s.put(s.npc, 8, 11);
    s.put('b', 1, 11);
    s.press('a', 0, Press.Grab);
    const b = s.body('b');
    expect(s.a.carrying).toBe(s.entity('b'));
    // Walking, errands, faces and grabbing somebody back all have to wait.
    for (const keys of [0, Press.Interact, Press.Goof, Press.Grab]) s.press('b', EAST, keys);
    expect(b).toMatchObject({ stage: Stage.Held, x: s.a.x, z: s.a.z, goof: 0, carrying: -1 });
    expect(s.r.self('b')![4]).toBe(Stage.Held);
    s.press('a', EAST, THROW * 3);
    land(s, b);
    s.wait(DOWN_SECONDS + 0.1);
    const { x } = b;
    for (let i = 0; i < 10; i++) s.press('b', EAST, 0);
    expect(b.x - x).toBeGreaterThan(0.5);
  });

  it('is something detectives can do too, but not to each other, to prisoners, or with a prisoner in tow', () => {
    const s = stage();
    s.put('det', 0, 11);
    s.put('a', 1, 11);
    s.put(s.npc, 8, 11);
    s.press('det', 0, Press.Grab);
    expect(s.body('det').carrying).toBe(s.entity('a'));
    // Holding a suspect up high is no obstacle to arresting them.
    expect(s.r.tag('det', s.entity('a'))).toMatchObject({ hit: true });
    expect(s.body('det').carrying).toBe(-1);
    expect(s.body('a').stage).toBe(Stage.Free);
    s.wait(Math.max(TAG_COOLDOWN, LIFT_COOLDOWN));
    const cop = s.body('det');
    s.put(s.npc, cop.x + 0.8, cop.z);
    s.press('det', 0, Press.Grab);
    expect(cop.carrying).toBe(-1);

    const t = stage();
    t.put('det', 1, 11);
    t.put(t.npc, 8, 11);
    t.press('a', 0, Press.Grab);
    expect(t.a.carrying).toBe(-1);
  });

  it('takes being near, on the same side of things, with nobody in the way of being caught', () => {
    const s = stage();
    s.put(s.npc, LIFT_RANGE + 0.3, 11);
    s.press('a', 0, Press.Grab);
    expect(s.a.carrying).toBe(-1);
    // Whoever gets caught lets go.
    s.put(s.npc, 1, 11);
    s.press('a', 0, Press.Grab);
    expect(s.a.carrying).toBe(s.npc);
    s.put('det', 1.5, 11);
    expect(s.r.tag('det', s.entity('a'))).toMatchObject({ hit: true });
    expect(s.a.carrying).toBe(-1);
    expect(s.n.stage).toBe(Stage.Free);
  });

  it('cannot go on for ever, survives lost connections and the end of the round, and can be switched off', () => {
    const s = stage();
    s.press('a', 0, Press.Grab);
    s.wait(CARRY_SECONDS - 0.5);
    expect(s.a.carrying).toBe(s.npc);
    s.wait(0.6);
    expect(s.a.carrying).toBe(-1);

    const gone = stage();
    gone.press('a', 0, Press.Grab);
    gone.r.autopilot('a');
    expect(gone.a.carrying).toBe(-1);
    expect(gone.n.stage).toBe(Stage.Free);

    const over = stage();
    over.press('a', 0, Press.Grab);
    over.press('a', EAST, THROW * FULL_FORCE);
    expect(over.n.stage).toBe(Stage.Fly);
    over.r.abandon('det');
    expect(over.r.phase).toBe('reveal');
    expect(over.n.stage).toBe(Stage.Free);
    expect(over.r.world.isFree(over.n.x, over.n.z)).toBe(true);

    const off = stage('square', undefined, { throwing: false });
    off.press('a', 0, Press.Grab);
    expect(off.a.carrying).toBe(-1);
  });

  it('is never done by NPCs, so a computer detective who sees it knows', () => {
    const mind = new Sleuth(WORLDS.square);
    const me = makeBody(0, 12, 0);
    const people: Person[] = [{ id: 1, x: 1, z: 12, act: Act.Look }, { id: 2, x: 2, z: 12.6, act: Act.Carry }, { id: 3, x: 2, z: 12.6, act: Act.Held }];
    let tag: number | null = null;
    for (let i = 0; i < seconds(4) && tag === null; i++) ({ tag } = mind.think({ me, people: () => people, towing: false, held: false, ready: true, guessesLeft: 5 }));
    expect(tag).toBe(2);
  });

  it('shows whoever you carry right on top of you, however late the news is', () => {
    const s = stage();
    const live = new Live((seq, dir, press) => s.r.input('a', seq, dir, press));
    let grab = true;
    let now = 0;
    for (let i = 0; i < 90; i++) {
      live.advance(DT, EAST, false, () => (grab && i > 20 ? ((grab = false), Press.Grab) : 0));
      s.r.step();
      now += DT * 1000;
      if (i % 2 === 0) live.onSnapshot(s.r.snapshot(), s.r.self('a'), now, 'undercover');
      if (i < 20) s.put(s.npc, s.a.x + 1, s.a.z);
      if (i < 40) continue;
      const list = live.view(now, s.entity('a'));
      const [me, load] = [s.entity('a'), s.npc].map((id) => list.find((e) => e.id === id)!);
      expect(load).toMatchObject({ act: Act.Held, x: me.x, z: me.z });
      expect(Math.hypot(live.me!.x - s.a.x, live.me!.z - s.a.z)).toBeLessThan(0.2);
    }
  });
});

it.each(MAP_IDS)('people come down where they can get up and walk away, whatever they hit: %s', (id) => {
  const world = worldOf(id);
  const town = new Town(world, 2);
  town.brains = [null, null];
  const [a, b] = town.bodies;
  let bounced = 0;
  for (let n = 0; n < 700; n++) {
    const p = n % 3 ? world.nav.randomPoint() : world.slots[n % world.slots.length];
    town.free(0);
    town.free(1);
    Object.assign(a, { x: p.x, z: p.z, h: Math.random() * Math.PI * 2, arms: 0 });
    town.lift(0, 1);
    town.toss(0, Math.random());
    const { vx, vz } = b;
    for (let i = 0; i < 200 && b.stage === Stage.Fly; i++) {
      town.stepLifted();
      if (b.stage !== Stage.Fly) break;
      expect(world.blocks.some((q) => b.y + 0.4 > q.lo && b.y + 0.4 < q.hi && Math.abs(b.x - q.x) < q.w / 2 && Math.abs(b.z - q.z) < q.d / 2), `in a wall at ${b.x},${b.y},${b.z}`).toBe(false);
      expect(b.y).toBeLessThan(world.ceiling);
    }
    if (b.vx !== vx || b.vz !== vz) bounced++;
    expect(b.stage).toBe(Stage.Down);
    expect(world.isFree(b.x, b.z), `${b.x},${b.z}`).toBe(true);
    // Which also means: not into the jail.
    expect(world.nav.isReachable(b.x, b.z), `${b.x},${b.z} from ${p.x},${p.z}`).toBe(true);
  }
  expect(bounced).toBeGreaterThan(50);
});

describe('two floors', () => {
  const { gallery } = WORLDS;
  const balcony = { x: PIT.x0 - 0.7, z: -8 };

  it('are joined by stairs, and by nothing that anybody could fall off', () => {
    const step = 0.25;
    let [low, high, between] = [0, 0, 0];
    for (let x = -gallery.half; x < gallery.half; x += step) {
      for (let z = -gallery.half; z < gallery.half; z += step) {
        if (!gallery.isFree(x, z)) continue;
        const y = gallery.floorAt(x, z);
        if (y === 0) low++;
        else if (y === UP) high++;
        else between++;
        for (const [u, v] of [[x + step, z], [x, z + step]]) if (gallery.isFree(u, v)) expect(Math.abs(gallery.floorAt(u, v) - y), `${x},${z}`).toBeLessThan(0.25);
      }
    }
    expect(Math.min(low, high)).toBeGreaterThan(3000);
    expect(between).toBeGreaterThan(300);
  });

  it('let people see down over the railing, but not through the floor', () => {
    expect(gallery.sees(balcony.x, balcony.z, 6, -8.5)).toBe(false); // behind a partition
    expect(gallery.sees(balcony.x, balcony.z, 1, -11)).toBe(true);
    expect(gallery.sees(1, -11, balcony.x, balcony.z)).toBe(true);
    // Somebody standing further back has the balcony in the way.
    expect(gallery.sees(PIT.x0 + 1, -9, -7.4, -9)).toBe(false);
  });

  it('are out of reach of each other', () => {
    const s = stage('gallery', balcony);
    s.put(s.npc, PIT.x0 + 0.6, balcony.z);
    s.press('a', 0, Press.Grab);
    expect(s.a.carrying).toBe(-1);
    s.put('b', PIT.x0 + 0.6, balcony.z);
    s.put('det', balcony.x, balcony.z);
    expect(s.r.tag('det', s.entity('b'))).toMatchObject({ error: expect.stringContaining('Too far') });
  });

  it('make for a longer way down', () => {
    const s = stage('gallery', { x: balcony.x - 1, z: balcony.z });
    s.press('a', 0, Press.Grab);
    s.press('a', EAST, THROW * FULL_FORCE);
    const top = land(s);
    expect(top).toBeGreaterThan(UP + 1.3);
    expect(gallery.floorAt(s.n.x, s.n.z)).toBe(0);
    expect(s.n.x).toBeGreaterThan(PIT.x0 + 1);

    // There is no throwing anybody back up.
    const t = stage('gallery', { x: PIT.x0 + 1, z: balcony.z });
    t.put(t.npc, PIT.x0 + 1, balcony.z + 0.9);
    t.press('a', 0, Press.Grab);
    expect(t.a.carrying).toBe(t.npc);
    t.press('a', dirOf(Math.PI), THROW * FULL_FORCE);
    land(t);
    expect(gallery.floorAt(t.n.x, t.n.z)).toBe(0);
  });
});
