import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DT, TAG_COOLDOWN, TICK_RATE } from '../shared/constants';
import { Act } from '../shared/map';
import { MAP_IDS, WORLDS } from '../shared/maps';
import { makeBody } from '../shared/sim';
import { Round } from '../server/round';
import { Sleuth, type Person } from '../server/sleuth';

const seconds = (n: number) => Math.round(n * TICK_RATE);

describe('a computer detective', () => {
  /** Stands it somewhere among people who do as they are told, and returns whom it accuses first. */
  const accuses = (map: keyof typeof WORLDS, me: { x: number; z: number }, people: Person[], act: (t: number) => void = () => {}, hear?: { x: number; z: number }, limit = 12) => {
    const mind = new Sleuth(WORLDS[map]);
    const body = makeBody(me.x, me.z, 0);
    if (hear) mind.hear(hear.x, hear.z);
    for (let i = 0; i < seconds(limit); i++) {
      act(i * DT);
      const { tag } = mind.think({ me: body, people: () => people, towing: false, held: false, ready: true, guessesLeft: 5 });
      if (tag !== null) return tag;
      // It stays where it is, so what it can see stays the same.
    }
    return null;
  };
  const standing = (id: number, x: number, z: number): Person => ({ id, x, z, act: Act.Look });

  it('goes for whoever it sees goofing off', () => {
    for (let n = 0; n < 40; n++) {
      const people = [standing(1, 1, 12), standing(2, 2, 12.6), standing(3, 1.4, 10.6)];
      expect(accuses('square', { x: 0, z: 12 }, people, (t) => { people[1].act = t > 1 && t < 2.5 ? Act.Goof : Act.Look; })).toBe(2);
    }
  });

  it('cannot tell who it was from the noise alone', () => {
    const blamed = new Set<number | null>();
    for (let n = 0; n < 120; n++) {
      const people = [standing(1, 1, 12), standing(2, 1.8, 12.8), standing(3, 1.4, 10.8)];
      blamed.add(accuses('square', { x: 0, z: 12 }, people, undefined, { x: 1.4, z: 12 }, 3));
    }
    // Anybody near by, or nobody at all.
    expect([...blamed].sort()).toEqual([1, 2, 3, null]);
  });

  it('sees nothing through walls, or from the far end of the map', () => {
    for (let n = 0; n < 40; n++) {
      const behind = [{ ...standing(1, -11, -5.6), act: Act.Goof }];
      expect(WORLDS.school.sees(-11, -2.2, -11, -5.6)).toBe(false);
      expect(accuses('school', { x: -11, z: -2.2 }, behind, undefined, undefined, 3)).toBeNull();
      expect(accuses('square', { x: -13, z: 10 }, [{ ...standing(1, 8, 10), act: Act.Goof }], undefined, undefined, 3)).toBeNull();
    }
  });

  it('notices what no NPC would do: standing about for ages, or running without a break', () => {
    const idler = [{ ...standing(1, 1.5, 12), act: Act.Idle }];
    expect(accuses('square', { x: 0, z: 12 }, idler, undefined, undefined, 19)).toBeNull();
    expect(accuses('square', { x: 0, z: 12 }, idler, undefined, undefined, 24)).toBe(1);
    expect(accuses('square', { x: 0, z: 12 }, [{ ...standing(1, 1.5, 12), act: Act.Run }], undefined, undefined, 6)).toBe(1);
  });
});

describe.each(MAP_IDS)('a round against the computer: %s', (map) => {
  const start = (detectives = 1, extra = {}) => {
    const cops = Array.from({ length: detectives }, (_, i) => `cop${i}`);
    const r = new Round(1, { ...DEFAULT_SETTINGS, map, ...extra }, cops, ['a', 'b', 'c'], 1, true);
    for (const id of [...cops, 'a', 'b', 'c']) r.computerise(id);
    return r;
  };

  it('has it catch people, lock them up, make mistakes, and neither always win nor always lose', () => {
    const count = { hits: 0, misses: 0, jailed: 0, rescued: 0, camped: 0, slipped: 0, errands: 0, won: 0, lost: 0 };
    for (let n = 0; n < 24; n++) {
      const r = start();
      let last = -Infinity;
      r.onTag = ({ caught }) => {
        count[caught ? 'hits' : 'misses']++;
        // It gets out of breath like anybody else.
        expect(r.tick - last).toBeGreaterThanOrEqual(seconds(TAG_COOLDOWN) - 1);
        last = r.tick;
      };
      r.onCustody = (e) => { count[e.how ?? 'jailed']++; };
      r.onObjective = () => { count.errands++; };
      while (!r.result) r.step();
      count[r.result.outcome === 'detective' ? 'won' : 'lost']++;
    }
    expect(count.hits).toBeGreaterThan(24);
    expect(count.misses).toBeGreaterThan(24);
    expect(count.jailed).toBeGreaterThan(15);
    // Friends do come to the rescue.
    expect(count.rescued).toBeGreaterThan(2);
    expect(count.errands).toBeGreaterThan(24);
    // It neither dawdles nor hangs about at the jail.
    expect(count.slipped).toBeLessThan(count.jailed / 4);
    expect(count.camped).toBeLessThan(3);
    expect(count.won).toBeGreaterThan(0);
    expect(count.lost).toBeGreaterThan(0);
  }, 60_000);

  it('never has it stuck, or on the wrong side of a wall', () => {
    for (let n = 0; n < 6; n++) {
      const r = start(2, { duration: 180, guesses: 10 });
      const bodies = r.detectives.map((d) => r.town.bodies[d.entity]);
      let from = bodies.map((b) => ({ x: b.x, z: b.z }));
      expect(r.phase).toBe('countdown');
      while (r.phase === 'countdown') {
        r.step();
        // Blindfolded until now.
        expect(bodies.some((b) => b.moving)).toBe(false);
      }
      // Somebody brushing past may have nudged it, but no more than that.
      bodies.forEach((b, i) => expect(Math.hypot(b.x - from[i].x, b.z - from[i].z)).toBeLessThan(0.5));
      let far = bodies.map(() => 0);
      for (let i = 1; !r.result; i++) {
        r.step();
        bodies.forEach((b, k) => { far[k] = Math.max(far[k], Math.hypot(b.x - from[k].x, b.z - from[k].z)); });
        if (i % seconds(10)) continue;
        if (r.result) break;
        bodies.forEach((b, k) => {
          expect(far[k], `at ${b.x.toFixed(1)},${b.z.toFixed(1)}`).toBeGreaterThan(1);
          expect(r.world.isFree(b.x, b.z, 0.3)).toBe(true);
        });
        from = bodies.map((b) => ({ x: b.x, z: b.z }));
        far = bodies.map(() => 0);
      }
    }
  }, 60_000);
});
