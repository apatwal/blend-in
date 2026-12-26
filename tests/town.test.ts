import { describe, expect, it } from 'vitest';
import { INTERACT_RANGE, TICK_RATE } from '../shared/constants';
import { Act, isFree, KIND_LIST, SLOTS } from '../shared/map';
import { findPath, isReachable, randomPoint } from '../shared/nav';
import { DIR_ANGLE, findSlot, makeBody, Stage, stepBody, visibleAct } from '../shared/sim';
import { decodeSnapshot, encodeSnapshot } from '../shared/snapshot';
import { Town } from '../shared/town';

describe('map', () => {
  it('has reachable places for every kind of activity', () => {
    for (const kind of KIND_LIST) expect(SLOTS.filter((s) => s.kind === kind).length, kind).toBeGreaterThanOrEqual(2);
    for (const s of SLOTS) {
      expect(isFree(s.x, s.z), `slot ${s.id} ${s.kind} at ${s.x},${s.z} is blocked`).toBe(true);
      expect(isReachable(s.x, s.z), `slot ${s.id} ${s.kind} unreachable`).toBe(true);
      expect(findSlot(s.x, s.z, () => false)?.id, `slot ${s.id} ${s.kind} cannot be used from its own spot`).toBe(s.id);
    }
  });

  it('routes only along the eight directions a keyboard has', () => {
    for (let i = 0; i < 100; i++) {
      const a = randomPoint();
      const b = randomPoint();
      const path = [a, ...findPath(a.x, a.z, b.x, b.z)];
      expect(path[path.length - 1]).toEqual(b);
      for (let k = 1; k < path.length; k++) {
        const angle = Math.atan2(path[k].z - path[k - 1].z, path[k].x - path[k - 1].x) / (Math.PI / 4);
        expect(Math.abs(angle - Math.round(angle))).toBeLessThan(1e-6);
      }
    }
  });
});

describe('characters', () => {
  it('interact, finish and return to their feet', () => {
    const s = SLOTS.find((x) => x.kind === 'coin')!;
    const town = new Town(1);
    town.brains[0] = null;
    town.bodies[0] = makeBody(s.x, s.z, 0);
    town.drive(0, 0, true);
    let done = null;
    for (let i = 0; i < 4 * TICK_RATE && !done; i++) done = town.drive(0, 0, false);
    expect(done).toBe('coin');
    expect(town.bodies[0].stage).toBe(Stage.Free);
    expect(town.taken(s.id)).toBe(false);
  });

  it('keep going when a movement key is still held, and stop on a fresh press', () => {
    const s = SLOTS.find((x) => x.kind === 'bench')!;
    const town = new Town(1);
    town.brains[0] = null;
    const b = (town.bodies[0] = makeBody(s.x, s.z, 0));
    town.drive(0, 3, true);
    for (let i = 0; i < 10; i++) town.drive(0, 3, false);
    expect(b.stage).toBe(Stage.Acting);
    town.drive(0, 0, false);
    town.drive(0, 3, false);
    expect(b.stage).toBe(Stage.Free);
    expect(town.taken(s.id)).toBe(false);
  });

  it('cannot walk through solid things', () => {
    for (let dir = 1; dir <= 8; dir++) {
      const b = makeBody(0, 5, 0);
      for (let i = 0; i < 900; i++) {
        stepBody(b, dir);
        expect(isFree(b.x, b.z, 0.33)).toBe(true);
      }
    }
  });
});

describe('the crowd', () => {
  it('stays lively, varied, inside the walls and never double-books a spot', () => {
    const town = new Town(60);
    const seen = new Set<number>();
    const visited = new Set<string>();
    let walking = 0;
    let busy = 0;
    let samples = 0;
    const stillFor = new Array(60).fill(0);
    let longest = 0;
    for (let t = 0; t < 180 * TICK_RATE; t++) {
      const before = town.bodies.map((b) => b.slot);
      town.stepNpcs();
      town.separate();
      if (t % 10) continue;
      const used = new Set<number>();
      town.bodies.forEach((b, i) => {
        const act = visibleAct(b);
        seen.add(act);
        samples++;
        if (act === Act.Walk) walking++;
        if (b.stage === Stage.Acting) {
          busy++;
          visited.add(SLOTS[b.slot].kind);
        }
        if (b.slot >= 0) {
          expect(used.has(b.slot)).toBe(false);
          used.add(b.slot);
          expect(town.taken(b.slot)).toBe(true);
        }
        if (b.stage === Stage.Free && before[i] < 0) expect(isFree(b.x, b.z, 0.3), `${b.x},${b.z}`).toBe(true);
        stillFor[i] = b.stage === Stage.Free && !b.moving ? stillFor[i] + 1 / 3 : 0;
        longest = Math.max(longest, stillFor[i]);
      });
    }
    expect(visited.size).toBe(KIND_LIST.length);
    expect(walking / samples).toBeGreaterThan(0.25);
    expect(walking / samples).toBeLessThan(0.75);
    expect(busy / samples).toBeGreaterThan(0.12);
    expect(longest).toBeLessThan(40);
    console.log({ walking: walking / samples, busy: busy / samples, longest });
  });

  it('walks in the same eight headings as a player', () => {
    const town = new Town(50);
    for (let t = 0; t < 30 * TICK_RATE; t++) {
      town.stepNpcs();
      for (const b of town.bodies) {
        if (b.moving && b.stage === Stage.Free) expect(DIR_ANGLE).toContain(b.h);
      }
    }
  });

  it('presses interact from a natural spread of distances', () => {
    const town = new Town(60);
    const distances: number[] = [];
    const last = town.bodies.map(() => 0 as number);
    for (let t = 0; t < 120 * TICK_RATE; t++) {
      const at = town.bodies.map((b) => [b.x, b.z]);
      town.stepNpcs();
      town.bodies.forEach((b, i) => {
        if (b.stage !== Stage.Free && last[i] === Stage.Free) distances.push(Math.hypot(SLOTS[b.slot].x - at[i][0], SLOTS[b.slot].z - at[i][1]));
        last[i] = b.stage;
      });
    }
    expect(distances.length).toBeGreaterThan(100);
    expect(Math.max(...distances)).toBeLessThanOrEqual(INTERACT_RANGE);
    expect(distances.filter((d) => d > 0.5).length / distances.length).toBeGreaterThan(0.25);
  });
});

it('snapshots survive a round trip', () => {
  const s = { tick: 123456, timeLeft: 179.9, entities: [{ id: 61, act: Act.Dance, h: Math.PI, x: -21.55, z: 13.07 }] };
  const d = decodeSnapshot(encodeSnapshot(s));
  expect(d.tick).toBe(s.tick);
  expect(d.timeLeft).toBeCloseTo(179.9);
  expect(d.entities[0]).toMatchObject({ id: 61, act: Act.Dance, x: -21.55, z: 13.07 });
  expect(d.entities[0].h).toBeCloseTo(Math.PI, 1);
});
