import { describe, expect, it } from 'vitest';
import { CAMP_RANGE, DETECTIVE_SPEED, GOOF_COOLDOWN, GOOF_SECONDS, POINTS, RECHARGE_SECONDS, RUN_SPEED, SPRINT_SECONDS, STAMINA, TAG_COOLDOWN, TICK_RATE, TOW_SECONDS, UNDERCOVER_RUN_SPEED, VENT_COOLDOWN, VENT_SECONDS, WALK_SPEED } from '../shared/constants';
import { Act } from '../shared/map';
import { WORLDS } from '../shared/maps';
import { Press, RUN } from '../shared/protocol';
import { dirOf, Stage } from '../shared/sim';
import { decodeSnapshot } from '../shared/snapshot';
import { Round } from '../server/round';

const { slots: SLOTS } = WORLDS.square;
const settings = { map: 'square' as const, duration: 600, npcCount: 40, guesses: 3, giggles: 0, detectives: 1, camping: 0, calm: false, sprint: false, minimap: false, throwing: false, computer: false };
const make = (ids = ['a', 'b', 'c'], extra = {}) => {
  const r = new Round(1, { ...settings, ...extra }, ['det'], ids, 1);
  while (r.phase === 'countdown') r.step();
  return r;
};
/** Puts the detective next to a character and accuses it, the way a client would after walking up. */
const accuse = (r: Round, entity: number, who = 'det') => {
  const target = r.town.bodies[entity];
  Object.assign(r.town.bodies[r.parts.get(who)!.entity], { x: target.x, z: target.z });
  const result = r.tag(who, entity);
  for (let i = 0; i <= TAG_COOLDOWN * TICK_RATE; i++) r.step();
  return result;
};
const entityOf = (r: Round, id: string) => r.parts.get(id)!.entity;
const npc = (r: Round, skip = 0) => r.town.brains.map((b, i) => (b ? i : -1)).filter((i) => i >= 0)[skip];
const names = (id: string) => id;
/** Sends the NPCs home, for tests that measure how fast somebody moves. */
const alone = (r: Round) => {
  r.town.brains.forEach((b, i) => { if (b) r.town.gone.add(i); });
  return r;
};

describe('round', () => {
  it('ends for the detective once everybody is caught', () => {
    const r = make();
    for (const id of ['a', 'b', 'c']) expect(accuse(r, entityOf(r, id))).toMatchObject({ hit: true });
    expect(r.result).toEqual({ outcome: 'detective', reason: 'all-caught' });
    const det = r.reveal(names).players.find((p) => p.role === 'detective')!;
    expect(det.points).toBe(3 * POINTS.catch + POINTS.cleanSweep + 3 * POINTS.spareGuess);
  });

  it('ends for the undercover side when time runs out', () => {
    const r = make(undefined, { duration: 60 });
    accuse(r, entityOf(r, 'a'));
    Object.assign(r.town.bodies[r.detectives[0].entity], WORLDS.square.jail.door);
    for (let i = 0; i < 61 * TICK_RATE; i++) r.step();
    expect(r.result).toEqual({ outcome: 'undercover', reason: 'time' });
    const by = Object.fromEntries(r.reveal(names).players.map((p) => [p.id, p]));
    expect(by.a.fate).toBe('caught');
    expect(by.b.fate).toBe('survived');
    expect(by.b.points).toBe(POINTS.survived);
    expect(by.det.points).toBe(POINTS.catch);
  });

  it('charges only for wrong guesses and ends when they run out', () => {
    const r = make();
    accuse(r, entityOf(r, 'a'));
    expect(r.guessesLeft).toBe(3);
    const first = npc(r);
    accuse(r, first);
    expect(r.guessesLeft).toBe(2);
    expect(accuse(r, first)).toHaveProperty('error');
    expect(r.guessesLeft).toBe(2);
    accuse(r, npc(r, 1));
    accuse(r, npc(r, 2));
    expect(r.result).toEqual({ outcome: 'undercover', reason: 'no-guesses' });
  });

  it('does not let detectives reach through walls', () => {
    const r = make(undefined, { map: 'museum' });
    const e = entityOf(r, 'a');
    const d = r.town.bodies[r.detectives[0].entity];
    Object.assign(d, { x: -10, z: 6.5 });
    Object.assign(r.town.bodies[e], { x: -10, z: 9.2 });
    // An arch is no obstacle.
    expect(WORLDS.museum.sees(-13, 6.5, -13, 9.2)).toBe(true);
    expect(WORLDS.museum.sees(-10, 6.5, -10, 9.2)).toBe(false);
    expect(r.tag('det', e)).toEqual({ error: 'There’s a wall in the way.' });
    expect(r.guessesLeft).toBe(3);
    Object.assign(d, { x: -13 });
    Object.assign(r.town.bodies[e], { x: -13 });
    expect(r.tag('det', e)).toMatchObject({ hit: true });
  });

  it('rejects tags that are out of range, too fast, or not by the detective', () => {
    const r = make();
    const e = entityOf(r, 'a');
    const d = r.town.bodies[r.detectives[0].entity];
    const t = r.town.bodies[e];
    Object.assign(d, { x: t.x > 0 ? t.x - 10 : t.x + 10, z: t.z });
    expect(r.tag('det', e)).toHaveProperty('error');
    Object.assign(d, { x: t.x, z: t.z });
    expect(r.tag('b', e)).toHaveProperty('error');
    expect(r.tag('det', r.detectives[0].entity)).toHaveProperty('error');
    expect(r.tag('det', 999)).toHaveProperty('error');
    expect(r.tag('det', npc(r))).toBeDefined();
    r.tag('det', e);
    expect(r.guessesLeft).toBeGreaterThanOrEqual(2);
  });

  it('credits an objective when its activity is completed', () => {
    const r = make();
    const p = r.parts.get('a')!;
    const got: number[] = [];
    r.onObjective = (id, i) => { if (id === 'a') got.push(i); };
    let seq = 0;
    p.objectives.forEach((o, index) => {
      // NPCs may be using every spot of this kind; wait for one to leave, as a player would.
      const free = () => SLOTS.find((x) => x.kind === o.kind && !r.town.taken(x.id));
      for (let i = 0; i < 40 * TICK_RATE && !free(); i++) r.step();
      const s = free()!;
      r.town.free(p.entity);
      Object.assign(r.town.bodies[p.entity], { x: s.x, z: s.z });
      // An NPC can still get there in the tenth of a second a key press takes. Then, like anybody, try again.
      const body = r.town.bodies[p.entity];
      for (let i = 0; i < 40 * TICK_RATE && !p.objectives[index].done; i++) {
        const waiting = body.stage === Stage.Free && i % 10 === 0;
        if (waiting) Object.assign(body, { x: s.x, z: s.z });
        r.input('a', ++seq, 0, waiting ? Press.Interact : Press.None);
        r.step();
      }
    });
    expect(got).toEqual([0, 1, 2, 3]);
  });

  it('cannot be outrun by flooding inputs', () => {
    const r = make();
    const b = r.town.bodies[r.detectives[0].entity];
    Object.assign(b, { x: 0, z: 5 });
    let seq = 0;
    for (let i = 0; i < TICK_RATE; i++) {
      for (let k = 0; k < 10; k++) r.input('det', ++seq, 1, Press.None);
      r.step();
    }
    expect(b.x).toBeLessThan(b.speed * 1.1);
  });

  it('stays steerable, without stutters, when input keeps arriving late or a little too slowly', () => {
    const r = make();
    const b = r.town.bodies[r.detectives[0].entity];
    Object.assign(b, { x: 0, z: 5 });
    let seq = 0;
    r.input('det', ++seq, 1, Press.None);
    r.step();
    r.step(); // Nothing arrived in time: from here on every input is one tick late.
    for (let i = 0; i < 10; i++) { r.input('det', ++seq, 1, Press.None); r.step(); expect(b.moving).toBe(true); }
    for (let i = 0; i < 3; i++) { r.input('det', ++seq, dirOf(Math.PI), Press.None); r.step(); }
    expect(b.h).toBeCloseTo(Math.PI);
    for (let i = 0; i < 3; i++) { r.input('det', ++seq, 0, Press.None); r.step(); }
    expect(b.moving).toBe(false);

    // A client running 10% slow walks back and forth without ever appearing to stop.
    for (let i = 0; i < 600; i++) {
      const dir = Math.floor(i / 40) % 2 ? 1 : dirOf(Math.PI);
      if (i % 10) r.input('det', ++seq, dir, Press.None);
      r.step();
      if (i > 3) expect(b.moving, `tick ${i}`).toBe(true);
    }
    // And one that goes quiet does stop.
    for (let i = 0; i < 12; i++) r.step();
    expect(b.moving).toBe(false);
  });

  it('hands a disconnected character to autopilot, and to the crowd for good if abandoned', () => {
    const r = make(['a', 'b']);
    const e = entityOf(r, 'a');
    r.autopilot('a');
    let moved = false;
    for (let i = 0; i < 20 * TICK_RATE; i++) {
      r.step();
      moved ||= r.town.bodies[e].moving;
    }
    expect(moved).toBe(true);
    expect(r.publicState().undercoverLeft).toBe(2);
    r.takeControl('a');
    expect(r.town.brains[e]).toBeNull();
    r.abandon('a');
    expect(r.publicState().undercoverLeft).toBe(1);
    expect(decodeSnapshot(r.snapshot()).entities.some((x) => x.id === e)).toBe(true);
    expect(accuse(r, e)).toMatchObject({ hit: false });
    r.abandon('b');
    expect(r.result?.outcome).toBe('cancelled');
  });

  it('has computer players give themselves away, get caught, and go back to walking about after an escape', () => {
    const solo = (extra = {}) => {
      const r = new Round(1, { ...settings, duration: 600, ...extra }, ['det'], ['c1', 'c2', 'c3'], 1, true);
      for (const id of ['c1', 'c2', 'c3']) r.computerise(id);
      while (r.phase === 'countdown') r.step();
      return r;
    };
    const r = solo();
    const goofs = new Map<string, number>();
    r.onGoof = (id) => goofs.set(id, (goofs.get(id) ?? 0) + 1);
    const from = ['c1', 'c2', 'c3'].map((id) => ({ ...r.town.bodies[entityOf(r, id)] }));
    let roamed = 0;
    for (let i = 0; i < 180 * TICK_RATE; i++) {
      r.step();
      ['c1', 'c2', 'c3'].forEach((id, n) => { const b = r.town.bodies[entityOf(r, id)]; roamed = Math.max(roamed, Math.hypot(b.x - from[n].x, b.z - from[n].z)); });
    }
    expect([...goofs.keys()].sort()).toEqual(['c1', 'c2', 'c3']);
    expect(roamed).toBeGreaterThan(3);
    for (const id of ['c1', 'c2', 'c3']) expect(accuse(r, entityOf(r, id))).toMatchObject({ hit: true });
    expect(r.result).toEqual({ outcome: 'detective', reason: 'all-caught' });

    const s = solo({ map: 'school' });
    Object.assign(s.town.bodies[entityOf(s, 'c1')], { x: -14, z: 0 });
    accuse(s, entityOf(s, 'c1'));
    expect(s.parts.get('c1')!.custody).toBe('tow');
    for (let i = 0; i < (TOW_SECONDS + 1) * TICK_RATE; i++) s.step();
    expect(s.parts.get('c1')!.custody).toBeNull();
    expect(s.town.brains[entityOf(s, 'c1')]).not.toBeNull();
  });

  it('is cancelled when the detective leaves', () => {
    const r = make();
    r.abandon('det');
    expect(r.result).toEqual({ outcome: 'cancelled', reason: 'detective-left' });
    expect(r.reveal(names).players.every((p) => p.points === 0)).toBe(true);
  });

  describe('goofing off', () => {
    const actOf = (r: Round, id: string) => decodeSnapshot(r.snapshot()).entities.find((e) => e.id === entityOf(r, id))!.act;
    const listen = (r: Round) => {
      const log: [string, number][] = [];
      r.onGoof = (id, _x, _z, points) => { log.push([id, points]); };
      return log;
    };

    it('clowns on the spot, then runs, then walks like everybody else', () => {
      const r = alone(make());
      const log = listen(r);
      const b = r.town.bodies[entityOf(r, 'a')];
      Object.assign(b, { x: -18, z: 16 });
      let seq = 0;
      r.input('a', ++seq, 0, Press.Goof);
      r.step();
      expect(actOf(r, 'a')).toBe(Act.Goof);
      const from = { x: b.x, z: b.z };
      for (let i = 0; i < GOOF_SECONDS * TICK_RATE; i++) { r.input('a', ++seq, 1, Press.None); r.step(); }
      expect(Math.hypot(b.x - from.x, b.z - from.z)).toBeLessThan(0.5);
      const pace = (ticks: number) => {
        const x = b.x;
        for (let i = 0; i < ticks; i++) { r.input('a', ++seq, 1, Press.None); r.step(); }
        return ((b.x - x) / ticks) * TICK_RATE;
      };
      Object.assign(b, { x: -3, z: 11 });
      expect(pace(10)).toBeGreaterThan(WALK_SPEED * 1.6);
      for (let i = 0; i < SPRINT_SECONDS * TICK_RATE; i++) { r.input('a', ++seq, 0, Press.None); r.step(); }
      Object.assign(b, { x: -3, z: 11 });
      expect(pace(10)).toBeLessThan(WALK_SPEED * 1.25);
      expect(log).toHaveLength(1);
      // Too soon for another.
      r.input('a', ++seq, 0, Press.Goof);
      r.step();
      expect(log).toHaveLength(1);
      for (let i = 0; i < GOOF_COOLDOWN * TICK_RATE; i++) r.step();
      r.input('a', ++seq, 0, Press.Goof);
      r.step();
      expect(log).toHaveLength(2);
    });

    it('pays more next to the detective, and the points count at the end', () => {
      const r = make();
      const log = listen(r);
      const d = r.town.bodies[r.detectives[0].entity];
      Object.assign(d, { x: 0, z: 5 });
      Object.assign(r.town.bodies[entityOf(r, 'a')], { x: 3, z: 5 });
      Object.assign(r.town.bodies[entityOf(r, 'b')], { x: -18, z: 16 });
      r.input('a', 1, 0, Press.Goof);
      r.input('b', 1, 0, Press.Goof);
      r.step();
      expect(log).toEqual([['a', POINTS.goofClose], ['b', POINTS.goof]]);
      for (const id of ['a', 'b', 'c']) accuse(r, entityOf(r, id));
      const by = Object.fromEntries(r.reveal(names).players.map((p) => [p.id, p]));
      expect(by.a).toMatchObject({ points: POINTS.goofClose, goofs: 1 });
      expect(by.c).toMatchObject({ points: 0, goofs: 0 });
    });

    it('happens by itself, unpaid, to those who hold it in; never to NPCs or the detective', () => {
      const r = make(['a', 'b'], { giggles: 45 });
      const log = listen(r);
      r.autopilot('b');
      const goofers = new Set<number>();
      for (let i = 0; i < 100 * TICK_RATE; i++) {
        r.input('det', i + 1, 0, i % 50 ? Press.None : Press.Goof);
        r.step();
        if (i % 5 === 0) for (const e of decodeSnapshot(r.snapshot()).entities) if (e.act === Act.Goof) goofers.add(e.id);
      }
      expect([...goofers]).toEqual([entityOf(r, 'a')]);
      expect(log.length).toBeGreaterThanOrEqual(2);
      expect(log.every(([id, points]) => id === 'a' && points === 0)).toBe(true);
    });

    it('waits for the detective to take the blindfold off', () => {
      const r = new Round(1, settings, ['det'], ['a', 'b'], 5);
      const log = listen(r);
      r.input('a', 1, 0, Press.Goof);
      r.step();
      expect(log).toHaveLength(0);
    });
  });

  describe.each([
    { map: 'school', from: [-13, 0], via: [0, 0] },
    { map: 'square', from: [-6, 4.2], via: [6, 3.4] },
    { map: 'museum', from: [-1, 14], via: [0, 6] },
    { map: 'gallery', from: [-5, -12], via: [5.6, -12] },
  ] as const)('jail: $map', ({ map, from, via }) => {
    const { jail, slots, nav } = WORLDS[map];
    const locked = (ids = ['a', 'b', 'c'], duration = 600) => {
      const r = make(ids, { map, duration });
      const log: { type: string; players: string[]; rescuer: string | null; points: number }[] = [];
      r.onCustody = ({ type, players, rescuer, points }) => log.push({ type, players, rescuer, points });
      return { r, log, det: r.town.bodies[r.detectives[0].entity], body: (id: string) => r.town.bodies[entityOf(r, id)] };
    };
    let seq = 0;
    /** Walks the detective to a place with ordinary inputs. */
    const walk = (r: Round, x: number, z: number) => {
      const b = r.town.bodies[r.detectives[0].entity];
      for (let i = 0; i < 60 * TICK_RATE && Math.hypot(b.x - x, b.z - z) > 0.6; i++) {
        const wp = nav.findPath(b.x, b.z, x, z).find((q) => Math.hypot(q.x - b.x, q.z - b.z) > 0.25) ?? { x, z };
        r.input('det', ++seq, dirOf(Math.atan2(wp.z - b.z, wp.x - b.x)), Press.None);
        r.step();
      }
    };
    const lockUp = (s: ReturnType<typeof locked>, id: string) => {
      accuse(s.r, entityOf(s.r, id));
      Object.assign(s.det, jail.door);
      s.r.step();
    };

    it('leads a caught player there on foot and locks them in', () => {
      seq = 0;
      const s = locked();
      Object.assign(s.body('a'), { x: from[0] - 1, z: from[1] });
      Object.assign(s.det, { x: from[0], z: from[1] });
      expect(s.r.tag('det', entityOf(s.r, 'a'))).toMatchObject({ hit: true });
      expect(s.r.publicState((id) => id.toUpperCase()).prisoners).toEqual([{ entity: entityOf(s.r, 'a'), name: 'A', jailed: false }]);
      expect(s.r.tag('det', entityOf(s.r, 'a'))).toHaveProperty('error');
      walk(s.r, via[0], via[1]);
      expect(Math.hypot(s.body('a').x - s.det.x, s.body('a').z - s.det.z)).toBeLessThan(1.8);
      expect(s.log).toHaveLength(0);
      walk(s.r, jail.door.x, jail.door.z);
      expect(s.log).toEqual([{ type: 'jailed', players: ['a'], rescuer: null, points: 0 }]);
      expect(nav.isReachable(s.body('a').x, s.body('a').z)).toBe(false);
      expect(s.r.publicState().undercoverLeft).toBe(2);
      // They can pace up and down in there, and pull faces, but not leave.
      const x = s.body('a').x;
      for (let i = 1; i <= 200; i++) { s.r.input('a', i, dirOf((i >> 5) * 0.8), i === 100 ? Press.Goof : Press.None); s.r.step(); }
      expect(s.body('a').x).not.toBe(x);
      expect(nav.isReachable(s.body('a').x, s.body('a').z)).toBe(false);
    });

    it('lets them slip away if the detective dawdles', () => {
      const s = locked();
      // Well away from the door.
      Object.assign(s.body('a'), { x: from[0], z: from[1] });
      accuse(s.r, entityOf(s.r, 'a'));
      for (let i = 0; i < TOW_SECONDS * TICK_RATE + 5; i++) s.r.step();
      expect(s.log).toMatchObject([{ type: 'escape', players: ['a'], rescuer: null }]);
      expect(s.r.publicState()).toMatchObject({ undercoverLeft: 3, prisoners: [] });
      expect(s.r.self('a')).not.toBeNull();
      expect(accuse(s.r, entityOf(s.r, 'a'))).toMatchObject({ hit: true });
    });

    it('is opened by an undercover player at the door, but not by an NPC', () => {
      const s = locked(['a', 'b', 'c'], 60);
      lockUp(s, 'a');
      lockUp(s, 'b');
      Object.assign(s.det, { x: from[0], z: from[1] });
      const spots = slots.filter((x) => x.kind === jail.kind);
      const peek = (entity: number, spot: number) => {
        s.r.town.free(entity);
        Object.assign(s.r.town.bodies[entity], { x: spots[spot].x, z: spots[spot].z, daze: 0 });
        s.r.town.interact(entity);
      };
      for (let k = 0; k < 2; k++) for (let i = 0; i < s.r.town.brains.length; i++) if (s.r.town.brains[i] && s.r.town.bodies[i].slot === spots[k].id) s.r.town.free(i);
      peek(npc(s.r), 0);
      for (let i = 0; i < 5 * TICK_RATE; i++) s.r.step();
      expect(s.log.filter((e) => e.type === 'escape')).toHaveLength(0);

      for (let i = 0; i < s.r.town.brains.length; i++) if (s.r.town.brains[i] && s.r.town.bodies[i].slot === spots[1].id) s.r.town.free(i);
      peek(entityOf(s.r, 'c'), 1);
      for (let i = 0; i < 5 * TICK_RATE; i++) s.r.step();
      expect(s.log.at(-1)).toEqual({ type: 'escape', players: ['a', 'b'], rescuer: 'c', points: 2 * POINTS.rescue });
      expect(s.r.publicState()).toMatchObject({ undercoverLeft: 3, prisoners: [] });
      for (const id of ['a', 'b']) expect(nav.isReachable(s.body(id).x, s.body(id).z)).toBe(true);
      while (!s.r.result) s.r.step();
      // Whoever happened to be near the detective would be given the award for nerves instead.
      s.r.parts.get('c')!.closest = 20;
      const by = Object.fromEntries(s.r.reveal(names).players.map((p) => [p.id, p]));
      expect(by.c).toMatchObject({ points: 2 * POINTS.rescue + POINTS.survived, award: { title: 'Jailbreaker' } });
      expect(by.a.fate).toBe('survived');
    });

    it('is won by holding everybody at once', () => {
      const s = locked();
      lockUp(s, 'a');
      lockUp(s, 'b');
      accuse(s.r, entityOf(s.r, 'c'));
      expect(s.r.result).toEqual({ outcome: 'detective', reason: 'all-caught' });
    });

    it('copes with prisoners who lose their connection', () => {
      const s = locked();
      lockUp(s, 'a');
      s.r.autopilot('a');
      expect(s.r.town.brains[entityOf(s.r, 'a')]).toBeNull();
      s.r.takeControl('a');
      expect(s.r.self('a')).not.toBeNull();
      s.r.abandon('a');
      expect(s.r.publicState()).toMatchObject({ undercoverLeft: 2, prisoners: [] });
      expect(decodeSnapshot(s.r.snapshot()).entities.some((e) => e.id === entityOf(s.r, 'a'))).toBe(false);
    });
  });

  describe('vents', () => {
    const { vents } = WORLDS.square;
    /** A round with the detective standing at a vent. */
    const at = (vent: number, extra = {}) => {
      const r = alone(make(undefined, extra));
      const body = r.town.bodies[r.detectives[0].entity];
      Object.assign(body, { x: vents[vent].x, z: vents[vent].z });
      return { r, body };
    };
    const run = (r: Round, seconds: number) => { for (let i = 0; i < Math.round(seconds * TICK_RATE); i++) r.step(); };

    it('take a detective from one to another, faster than anybody can run', () => {
      const { r, body } = at(0);
      const heard: [number, number][] = [];
      r.onVent = (from, to) => heard.push([from, to]);
      expect(r.vent('det', 3)).toEqual({ ok: true });
      expect(heard).toEqual([[0, 3]]);
      r.step();
      expect(decodeSnapshot(r.snapshot()).entities.find((e) => e.id === r.detectives[0].entity)!.act).toBe(Act.Vent);
      // Neither walking nor pressing anything gets them out early, or anywhere else.
      let seq = 0;
      let ticks = 1;
      for (; body.stage !== Stage.Free && ticks < 300; ticks++) {
        r.input('det', ++seq, 5, Press.Interact);
        r.step();
      }
      expect(ticks / TICK_RATE).toBeCloseTo(VENT_SECONDS, 1);
      expect(Math.hypot(body.x - vents[3].x, body.z - vents[3].z)).toBeLessThan(0.3);
      expect(Math.hypot(vents[0].x - vents[3].x, vents[0].z - vents[3].z) / RUN_SPEED).toBeGreaterThan(VENT_SECONDS * 3);
    });

    it('are for detectives only, from close by, and not over and over', () => {
      const { r, body } = at(1);
      Object.assign(r.town.bodies[entityOf(r, 'a')], { x: vents[1].x + 1, z: vents[1].z });
      for (const who of ['a', 'nobody']) expect(r.vent(who, 0)).toHaveProperty('error');
      for (const to of [1, -1, 99, 0.5, NaN, '0' as never, undefined as never]) expect(r.vent('det', to)).toHaveProperty('error');
      body.x += 4;
      expect(r.vent('det', 0)).toHaveProperty('error');
      body.x -= 4;
      expect(r.vent('det', 0)).toEqual({ ok: true });
      expect(r.vent('det', 2)).toHaveProperty('error');
      // Nobody gets tagged from in there.
      expect(r.tag('det', entityOf(r, 'a'))).toHaveProperty('error');
      run(r, VENT_SECONDS + VENT_COOLDOWN - 0.5);
      expect(r.vent('det', 2)).toHaveProperty('error');
      run(r, 1);
      expect(r.vent('det', 2)).toEqual({ ok: true });
    });

    it('have no room for a prisoner, and leave no footsteps to follow', () => {
      const { r, body } = at(2);
      const a = r.town.bodies[entityOf(r, 'a')];
      accuse(r, entityOf(r, 'a'));
      Object.assign(body, { x: vents[2].x, z: vents[2].z });
      expect(r.vent('det', 0)).toHaveProperty('error');
      run(r, TOW_SECONDS + 1);
      expect(r.publicState().prisoners).toHaveLength(0);
      Object.assign(body, { x: vents[2].x, z: vents[2].z });
      run(r, 0.2);
      expect(r.vent('det', 0)).toEqual({ ok: true });
      run(r, VENT_SECONDS + 0.1);
      // Whoever is caught right after walks where the detective does, not off towards the other vent.
      expect(accuse(r, entityOf(r, 'a'))).toMatchObject({ hit: true });
      run(r, 1);
      expect(Math.hypot(a.x - body.x, a.z - body.z)).toBeLessThan(1.2);
    });
  });

  describe('settings', () => {
    /** Runs a player east along the bottom of the square and reports the distance covered. */
    const dash = (r: Round, id: string, ticks: number, keys: number, from = 0) => {
      const b = r.town.bodies[entityOf(r, id)];
      let total = 0;
      for (let i = 0; i < ticks; i++) {
        Object.assign(b, { x: -3, z: 11 });
        r.input(id, from + i + 1, 1, keys);
        r.step();
        total += Math.max(0, b.x + 3);
      }
      return total;
    };

    it('sprint: runs on a bar that empties, then refills', () => {
      const r = alone(make(['a', 'b'], { sprint: true }));
      const b = r.town.bodies[entityOf(r, 'a')];
      Object.assign(r.town.bodies[entityOf(r, 'b')], { x: 10, z: -15 });
      const perTick = (d: number, n: number) => (d / n) * TICK_RATE;
      expect(perTick(dash(r, 'a', 30, RUN), 30)).toBeCloseTo(UNDERCOVER_RUN_SPEED, 1);
      expect(b.stamina).toBeCloseTo(STAMINA - 1, 1);
      dash(r, 'a', 70, RUN, 100);
      expect(b.winded).toBe(true);
      expect(perTick(dash(r, 'a', 15, RUN, 200), 15)).toBeCloseTo(WALK_SPEED, 1);
      for (let i = 0; i < RECHARGE_SECONDS * TICK_RATE; i++) r.step();
      expect(b.stamina).toBeCloseTo(STAMINA);
      expect(perTick(dash(r, 'a', 10, RUN, 300), 10)).toBeCloseTo(UNDERCOVER_RUN_SPEED, 1);
      Object.assign(b, { x: 10, z: -12 });
      expect(perTick(dash(r, 'det', 10, RUN, 300), 10)).toBeCloseTo(RUN_SPEED, 1);
      expect(perTick(dash(r, 'det', 10, Press.None, 400), 10)).toBeCloseTo(DETECTIVE_SPEED, 1);
    });

    it('sprint: NPCs run too, so running proves nothing; and nobody does when it is off', () => {
      const runners = (sprint: boolean) => {
        const r = make(['a', 'b'], { sprint });
        const seen = new Set<number>();
        for (let i = 0; i < 60 * TICK_RATE; i++) {
          r.input('a', i + 1, dirOf((i >> 5) * 0.8), RUN);
          r.step();
          if (i % 6 === 0) for (const e of decodeSnapshot(r.snapshot()).entities) if (e.act === Act.Run) seen.add(e.id);
        }
        return { seen, me: entityOf(r, 'a') };
      };
      const on = runners(true);
      expect(on.seen.has(on.me)).toBe(true);
      expect(on.seen.size).toBeGreaterThan(8);
      expect(runners(false).seen.size).toBe(0);
    });

    it('calm: finishing an errand makes the giggles subside, never the reverse', () => {
      const after = (calm: boolean, start: number) => {
        const r = make(['a', 'b'], { giggles: 60, calm });
        const p = r.parts.get('a')!;
        const o = p.objectives[0];
        const free = () => SLOTS.find((x) => x.kind === o.kind && !r.town.taken(x.id));
        for (let i = 0; i < 40 * TICK_RATE && !free(); i++) { p.giggle = 50; r.step(); }
        Object.assign(r.town.bodies[p.entity], free()!);
        p.giggle = start;
        r.input('a', 1, 0, Press.Interact);
        let ticks = 0;
        while (!o.done && ticks < 8 * TICK_RATE) { r.step(); ticks++; }
        expect(o.done).toBe(true);
        return p.giggle - (start - ticks / TICK_RATE);
      };
      expect(after(true, 20)).toBeCloseTo(30, 0);
      expect(after(true, 45)).toBeLessThan(25);
      expect(after(true, 65)).toBeCloseTo(0, 0);
      expect(after(false, 20)).toBeCloseTo(0, 0);
    });

    it.each([
      { base: 5, shares: [5, 4] },
      { base: 5, shares: [3, 3, 3] },
      { base: 5, shares: [3, 2, 2, 2] },
      { base: 1, shares: [1, 1, 0, 0] },
    ])('detectives: splits $base base guesses into $shares', ({ base, shares }) => {
      const ids = shares.map((_, i) => `det-${i}`);
      const r = new Round(1, { ...settings, guesses: base }, ids, ['a'], 1);
      expect(r.publicState().detectives.map((d) => d.guessesLeft)).toEqual(shares);
      expect(r.guessesLeft).toBe(shares.reduce((sum, share) => sum + share, 0));
    });

    it('detectives: running out of a personal share blocks tags until the whole team is out', () => {
      const r = new Round(1, { ...settings, guesses: 5 }, ['det', 'dot'], ['a'], 1);
      while (r.phase === 'countdown') r.step();
      for (let i = 0; i < 4; i++) expect(accuse(r, npc(r, i), 'dot')).toMatchObject({ hit: false });
      expect(r.publicState().detectives.map((d) => d.guessesLeft)).toEqual([5, 0]);
      expect(r.guessesLeft).toBe(5);
      expect(r.result).toBeNull();
      expect(accuse(r, entityOf(r, 'a'), 'dot')).toEqual({ error: 'You’re out of guesses.' });
      for (let i = 4; i < 9; i++) expect(accuse(r, npc(r, i))).toMatchObject({ hit: false });
      expect(r.result).toEqual({ outcome: 'undercover', reason: 'no-guesses' });
    });

    it('detectives: the others inherit spare guesses, and only the last to leave cancels it', () => {
      const r = new Round(1, { ...settings, detectives: 2 }, ['det', 'dot'], ['a', 'b', 'c'], 1);
      while (r.phase === 'countdown') r.step();
      const go = (who: string, entity: number) => {
        const t = r.town.bodies[entity];
        Object.assign(r.town.bodies[entityOf(r, who)], { x: t.x, z: t.z });
        return r.tag(who, entity);
      };
      expect(r.publicState().detectives.map((d) => d.id)).toEqual(['det', 'dot']);
      expect(go('dot', entityOf(r, 'a'))).toMatchObject({ hit: true });
      // Each has their own cooldown; neither can accuse the other.
      expect(go('det', npc(r))).toMatchObject({ hit: false });
      expect(r.guessesLeft).toBe(5);
      for (let i = 0; i < 40; i++) r.step();
      expect(go('det', entityOf(r, 'dot'))).toHaveProperty('error');
      r.abandon('det');
      expect(r.result).toBeNull();
      expect(r.publicState().detectives.map((d) => d.guessesLeft)).toEqual([0, 5]);
      expect(go('det', entityOf(r, 'b'))).toHaveProperty('error');
      for (const id of ['b', 'c']) {
        expect(go('dot', entityOf(r, id))).toMatchObject({ hit: true });
        for (let i = 0; i < 40; i++) r.step();
      }
      expect(r.result?.outcome).toBe('detective');
      const by = Object.fromEntries(r.reveal(names).players.map((p) => [p.id, p]));
      expect(by.dot).toMatchObject({ role: 'detective', fate: 'detective', points: 3 * POINTS.catch + POINTS.cleanSweep + 5 * POINTS.spareGuess });
      expect(by.det).toMatchObject({ role: 'detective', fate: 'left', points: 0 });

      const q = new Round(1, { ...settings, detectives: 2 }, ['det', 'dot'], ['a', 'b'], 1);
      q.abandon('det');
      q.abandon('dot');
      expect(q.result?.reason).toBe('detective-left');
    });

    it('detectives: prisoners follow whoever caught them, and get away if that one leaves', () => {
      const r = new Round(1, { ...settings, map: 'school', detectives: 2 }, ['det', 'dot'], ['a', 'b', 'c'], 1);
      while (r.phase === 'countdown') r.step();
      const loose: (string | null)[] = [];
      r.onCustody = (e) => loose.push(e.how);
      const [d1, d2] = r.detectives.map((d) => r.town.bodies[d.entity]);
      Object.assign(d1, { x: -14, z: 0 });
      Object.assign(d2, { x: 0, z: 12 });
      const [a, b] = ['a', 'b'].map((id) => r.town.bodies[entityOf(r, id)]);
      Object.assign(a, { x: -13, z: 0 });
      Object.assign(b, { x: 1, z: 12 });
      r.tag('det', entityOf(r, 'a'));
      r.tag('dot', entityOf(r, 'b'));
      for (let i = 0; i < 60; i++) r.step();
      expect(Math.hypot(a.x - d1.x, a.z - d1.z)).toBeLessThan(1.5);
      expect(Math.hypot(b.x - d2.x, b.z - d2.z)).toBeLessThan(1.5);
      r.abandon('det');
      expect(loose).toEqual(['slipped']);
      expect(r.publicState().prisoners.map((p) => p.name)).toEqual(['b']);
    });

    describe('camping', () => {
      const { jail } = WORLDS.school;
      const setup = (camping: number, ids = ['det']) => {
        const r = new Round(1, { ...settings, map: 'school', camping }, ids, ['a', 'b', 'c'], 1);
        while (r.phase === 'countdown') r.step();
        const log: string[] = [];
        r.onCustody = (e) => log.push(e.how ?? 'jailed');
        accuse(r, entityOf(r, 'a'));
        const put = (i: number, near: boolean) => Object.assign(r.town.bodies[r.detectives[i].entity], near ? { x: jail.door.x - 13.5, z: jail.door.z + 1 } : { x: -14, z: 0 });
        Object.assign(r.town.bodies[r.detectives[0].entity], jail.door);
        r.step();
        expect(log).toEqual(['jailed']);
        return { r, log, put, wait: (s: number) => { for (let i = 0; i < s * TICK_RATE; i++) r.step(); } };
      };
      it('opens the jail after 30 seconds of hanging about, with a warning', () => {
        const { r, log, put, wait } = setup(30);
        put(0, true);
        expect(CAMP_RANGE).toBe(15);
        wait(20);
        expect(log).toHaveLength(1);
        expect(r.self('det')![17]).toBeGreaterThan(8);
        expect(r.self('det')![17]).toBeLessThan(11);
        expect(r.self('b')!.at(-1)).toBe(-1);
        wait(11);
        expect(log).toEqual(['jailed', 'camped']);
        expect(r.publicState()).toMatchObject({ undercoverLeft: 3, prisoners: [] });
      });
      it('forgives those who move along, but not two who take turns', () => {
        const one = setup(30);
        for (let i = 0; i < 4; i++) {
          one.put(0, true);
          one.wait(20);
          one.put(0, false);
          one.wait(20);
        }
        expect(one.log).toEqual(['jailed']);
        const two = setup(30, ['det', 'dot']);
        two.put(1, false);
        two.put(0, true);
        two.wait(16);
        two.put(1, true);
        two.put(0, false);
        two.wait(16);
        expect(two.log).toEqual(['jailed', 'camped']);
      });
      it('can be switched off', () => {
        const { log, put, wait } = setup(0);
        put(0, true);
        wait(90);
        expect(log).toEqual(['jailed']);
      });
    });
  });
});
