import { describe, expect, it } from 'vitest';
import { GOOF_COOLDOWN, GOOF_SECONDS, POINTS, SPRINT_SECONDS, TAG_COOLDOWN, TICK_RATE, TOW_SECONDS, WALK_SPEED } from '../shared/constants';
import { Act } from '../shared/map';
import { WORLDS } from '../shared/maps';
import { Press } from '../shared/protocol';
import { decodeSnapshot } from '../shared/snapshot';
import { Round } from '../server/round';

const { slots: SLOTS } = WORLDS.square;
const settings = { map: 'square' as const, duration: 600, npcCount: 40, guesses: 3, giggles: 0 };
const make = (ids = ['a', 'b', 'c'], extra = {}) => {
  const r = new Round(1, { ...settings, ...extra }, 'det', ids, 1);
  while (r.phase === 'countdown') r.step();
  return r;
};
/** Puts the detective next to a character and accuses it, the way a client would after walking up. */
const accuse = (r: Round, entity: number) => {
  const target = r.town.bodies[entity];
  Object.assign(r.town.bodies[r.detective.entity], { x: target.x, z: target.z });
  const result = r.tag('det', entity);
  for (let i = 0; i <= TAG_COOLDOWN * TICK_RATE; i++) r.step();
  return result;
};
const entityOf = (r: Round, id: string) => r.parts.get(id)!.entity;
const npc = (r: Round, skip = 0) => r.town.brains.map((b, i) => (b ? i : -1)).filter((i) => i >= 0)[skip];
const names = (id: string) => id;

describe('round', () => {
  it('ends for the detective once everybody is caught', () => {
    const r = make();
    for (const id of ['a', 'b', 'c']) expect(accuse(r, entityOf(r, id))).toMatchObject({ hit: true });
    expect(r.result).toEqual({ outcome: 'detective', reason: 'all-caught' });
    const det = r.reveal(names).players.find((p) => p.role === 'detective')!;
    expect(det.points).toBe(3 * POINTS.catch + POINTS.cleanSweep + 3 * POINTS.spareGuess);
  });

  it('ends for the undercover side when time runs out', () => {
    const r = make();
    accuse(r, entityOf(r, 'a'));
    for (let i = 0; i < 601 * TICK_RATE; i++) r.step();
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

  it('rejects tags that are out of range, too fast, or not by the detective', () => {
    const r = make();
    const e = entityOf(r, 'a');
    const d = r.town.bodies[r.detective.entity];
    const t = r.town.bodies[e];
    Object.assign(d, { x: t.x > 0 ? t.x - 10 : t.x + 10, z: t.z });
    expect(r.tag('det', e)).toHaveProperty('error');
    Object.assign(d, { x: t.x, z: t.z });
    expect(r.tag('b', e)).toHaveProperty('error');
    expect(r.tag('det', r.detective.entity)).toHaveProperty('error');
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
      r.input('a', ++seq, 0, Press.Interact);
      for (let i = 0; i < 7 * TICK_RATE && !p.objectives[index].done; i++) {
        r.step();
        r.input('a', ++seq, 0, Press.None);
      }
    });
    expect(got).toEqual([0, 1, 2, 3]);
  });

  it('cannot be outrun by flooding inputs', () => {
    const r = make();
    const b = r.town.bodies[r.detective.entity];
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
    const b = r.town.bodies[r.detective.entity];
    Object.assign(b, { x: 0, z: 5 });
    let seq = 0;
    r.input('det', ++seq, 1, Press.None);
    r.step();
    r.step(); // Nothing arrived in time: from here on every input is one tick late.
    for (let i = 0; i < 10; i++) { r.input('det', ++seq, 1, Press.None); r.step(); expect(b.moving).toBe(true); }
    for (let i = 0; i < 3; i++) { r.input('det', ++seq, 5, Press.None); r.step(); }
    expect(b.h).toBeCloseTo(Math.PI);
    for (let i = 0; i < 3; i++) { r.input('det', ++seq, 0, Press.None); r.step(); }
    expect(b.moving).toBe(false);

    // A client running 10% slow walks back and forth without ever appearing to stop.
    for (let i = 0; i < 600; i++) {
      const dir = Math.floor(i / 40) % 2 ? 1 : 5;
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
      const r = make();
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
      expect(pace(10)).toBeLessThan(WALK_SPEED * 1.1);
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
      const d = r.town.bodies[r.detective.entity];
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
      const r = new Round(1, settings, 'det', ['a', 'b'], 5);
      const log = listen(r);
      r.input('a', 1, 0, Press.Goof);
      r.step();
      expect(log).toHaveLength(0);
    });
  });

  describe('Manny’s Room', () => {
    const { jail, slots, nav } = WORLDS.school;
    const school = (ids = ['a', 'b', 'c']) => {
      const r = make(ids, { map: 'school' });
      const log: { type: string; players: string[]; rescuer: string | null; points: number }[] = [];
      r.onCustody = ({ type, players, rescuer, points }) => log.push({ type, players, rescuer, points });
      return { r, log, det: r.town.bodies[r.detective.entity], body: (id: string) => r.town.bodies[entityOf(r, id)] };
    };
    let seq = 0;
    /** Walks the detective to a place with ordinary inputs. */
    const walk = (r: Round, x: number, z: number) => {
      const b = r.town.bodies[r.detective.entity];
      for (let i = 0; i < 60 * TICK_RATE && Math.hypot(b.x - x, b.z - z) > 0.6; i++) {
        const wp = nav.findPath(b.x, b.z, x, z).find((q) => Math.hypot(q.x - b.x, q.z - b.z) > 0.25) ?? { x, z };
        r.input('det', ++seq, 1 + (((Math.round(Math.atan2(wp.z - b.z, wp.x - b.x) / (Math.PI / 4)) % 8) + 8) % 8), Press.None);
        r.step();
      }
    };
    const lockUp = (s: ReturnType<typeof school>, id: string) => {
      accuse(s.r, entityOf(s.r, id));
      Object.assign(s.det, jail!.door);
      s.r.step();
    };

    it('leads a caught player there on foot and locks them in', () => {
      seq = 0;
      const s = school();
      Object.assign(s.body('a'), { x: -14, z: 0 });
      Object.assign(s.det, { x: -13, z: 0 });
      expect(s.r.tag('det', entityOf(s.r, 'a'))).toMatchObject({ hit: true });
      expect(s.r.publicState((id) => id.toUpperCase()).prisoners).toEqual([{ entity: entityOf(s.r, 'a'), name: 'A', jailed: false }]);
      expect(s.r.tag('det', entityOf(s.r, 'a'))).toHaveProperty('error');
      walk(s.r, 0, 0);
      expect(Math.hypot(s.body('a').x - s.det.x, s.body('a').z - s.det.z)).toBeLessThan(1.8);
      expect(s.log).toHaveLength(0);
      walk(s.r, jail!.door.x, jail!.door.z);
      expect(s.log).toEqual([{ type: 'jailed', players: ['a'], rescuer: null, points: 0 }]);
      expect(nav.isReachable(s.body('a').x, s.body('a').z)).toBe(false);
      expect(s.r.publicState().undercoverLeft).toBe(2);
      // They can pace up and down in there, and pull faces, but not leave.
      const x = s.body('a').x;
      for (let i = 1; i <= 200; i++) { s.r.input('a', i, 1 + (i >> 5) % 8, i === 100 ? Press.Goof : Press.None); s.r.step(); }
      expect(s.body('a').x).not.toBe(x);
      expect(nav.isReachable(s.body('a').x, s.body('a').z)).toBe(false);
    });

    it('lets them slip away if the detective dawdles', () => {
      const s = school();
      accuse(s.r, entityOf(s.r, 'a'));
      for (let i = 0; i < TOW_SECONDS * TICK_RATE + 5; i++) s.r.step();
      expect(s.log).toMatchObject([{ type: 'escape', players: ['a'], rescuer: null }]);
      expect(s.r.publicState()).toMatchObject({ undercoverLeft: 3, prisoners: [] });
      expect(s.r.self('a')).not.toBeNull();
      expect(accuse(s.r, entityOf(s.r, 'a'))).toMatchObject({ hit: true });
    });

    it('is opened by an undercover player at the door, but not by an NPC', () => {
      const s = school();
      lockUp(s, 'a');
      lockUp(s, 'b');
      Object.assign(s.det, { x: -14, z: 0 });
      const spots = slots.filter((x) => x.kind === jail!.kind);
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
      for (let i = 0; i < 601 * TICK_RATE; i++) s.r.step();
      const by = Object.fromEntries(s.r.reveal(names).players.map((p) => [p.id, p]));
      expect(by.c).toMatchObject({ points: 2 * POINTS.rescue + POINTS.survived, award: { title: 'Jailbreaker' } });
      expect(by.a.fate).toBe('survived');
    });

    it('is won by holding everybody at once', () => {
      const s = school();
      lockUp(s, 'a');
      lockUp(s, 'b');
      accuse(s.r, entityOf(s.r, 'c'));
      expect(s.r.result).toEqual({ outcome: 'detective', reason: 'all-caught' });
    });

    it('copes with prisoners who lose their connection', () => {
      const s = school();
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
});
