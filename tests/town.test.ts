import { describe, expect, it } from 'vitest';
import { CAMP_RANGE, DETECTIVE_SPEED, DT, HEADINGS, INTERACT_RANGE, MAX_PLAYERS, TICK_RATE, TOW_SECONDS } from '../shared/constants';
import { Act } from '../shared/map';
import { MAP_IDS, WORLDS, worldOf } from '../shared/maps';
import { DIR_ANGLE, dirOf, makeBody, Stage, stepBody, visibleAct, wrap } from '../shared/sim';
import { decodeSnapshot, encodeSnapshot } from '../shared/snapshot';
import { Town } from '../shared/town';

describe.each(MAP_IDS)('map: %s', (id) => {
  const world = worldOf(id);
  const { slots: SLOTS, kinds: KIND_LIST, nav } = world;

  it('has reachable places for every kind of activity', () => {
    for (const kind of KIND_LIST) expect(SLOTS.filter((s) => s.kind === kind).length, kind).toBeGreaterThanOrEqual(2);
    for (const s of SLOTS) {
      expect(world.isFree(s.x, s.z), `slot ${s.id} ${s.kind} at ${s.x},${s.z} is blocked`).toBe(true);
      expect(nav.isReachable(s.x, s.z), `slot ${s.id} ${s.kind} unreachable`).toBe(true);
      expect(world.findSlot(s.x, s.z, () => false)?.id, `slot ${s.id} ${s.kind} cannot be used from its own spot`).toBe(s.id);
    }
  });

  it('finds routes that arrive, and never cut through anything', () => {
    for (let i = 0; i < 100; i++) {
      const a = nav.randomPoint();
      const b = nav.randomPoint();
      const path = [a, ...nav.findPath(a.x, a.z, b.x, b.z)];
      expect(path[path.length - 1]).toEqual(b);
      for (let k = 1; k < path.length; k++) expect(world.clearLine(path[k - 1].x, path[k - 1].z, path[k].x, path[k].z)).toBe(true);
    }
  });

  it('never lets a camera behind somebody end up inside a wall', () => {
    for (let i = 0; i < 2000; i++) {
      const at = nav.randomPoint();
      const yaw = Math.random() * Math.PI * 2;
      const pitch = -0.5 + Math.random() * 1.7;
      const [dx, dy, dz] = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
      const from = world.floorAt(at.x, at.z) + 1.5;
      const r = world.clip(at.x, from, at.z, dx, dy, dz, 9);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(9);
      const [x, y, z] = [at.x + dx * r, from + dy * r, at.z + dz * r];
      expect(y).toBeGreaterThan(0.1);
      expect(y).toBeLessThan(world.ceiling);
      const inside = world.blocks.find((b) => Math.abs(x - b.x) < b.w / 2 + 0.1 && Math.abs(z - b.z) < b.d / 2 + 0.1 && y > b.lo - 0.1 && y < b.hi + 0.1);
      expect(inside, `${x},${y},${z}`).toBeUndefined();
      if (world.ceiling < Infinity) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(world.half);
    }
  });
});

describe.each(MAP_IDS)('characters: %s', (id) => {
  const world = worldOf(id);
  const { slots: SLOTS } = world;

  it('interact, finish and return to their feet', () => {
    const s = SLOTS.find((x) => x.kind === { square: 'coin', school: 'locker', museum: 'donate', gallery: 'wash' }[id])!;
    const town = new Town(world, 1);
    town.brains[0] = null;
    town.bodies[0] = makeBody(s.x, s.z, 0);
    town.drive(0, 0, true);
    let done = null;
    for (let i = 0; i < 5 * TICK_RATE && !done; i++) done = town.drive(0, 0, false);
    expect(done).toBe(s.kind);
    expect(town.bodies[0].stage).toBe(Stage.Free);
    expect(town.taken(s.id)).toBe(false);
  });

  it('keep going when a movement key is still held, and stop on a fresh press', () => {
    const s = SLOTS.find((x) => x.kind === 'bench')!;
    const town = new Town(world, 1);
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

  it('cannot be shoved into the furniture, however tight the corner', () => {
    for (let k = 0; k < 400; k++) {
      const p = world.nav.randomPoint();
      const b = makeBody(p.x, p.z, 0);
      b.sprint = 99;
      let dir = 1;
      for (let i = 0; i < 150; i++) {
        if (i % 25 === 0) dir = 1 + Math.floor(Math.random() * HEADINGS);
        stepBody(world, b, dir);
        expect(world.isFree(b.x, b.z, 0.32), `${b.x},${b.z}`).toBe(true);
      }
    }
  });

  it('has no nook that a person fits into but nobody could find the way out of', () => {
    // Fine enough to find a gap exactly as wide as a person.
    const step = 0.1;
    const n = Math.round((world.half * 2) / step);
    const at = (i: number) => -world.half + (i + 0.5) * step;
    const seen = new Uint8Array(n * n);
    const queue = [Math.floor((world.start.z + world.half) / step) * n + Math.floor((world.start.x + world.half) / step)];
    seen[queue[0]] = 1;
    while (queue.length) {
      const c = queue.pop()!;
      const [i, j] = [c % n, Math.floor(c / n)];
      // The first stop of any route has to be in plain sight, or the autopilot would walk into something.
      const first = world.nav.nearest(at(i), at(j));
      expect(world.clearLine(at(i), at(j), first.x, first.z), `${at(i).toFixed(1)},${at(j).toFixed(1)}`).toBe(true);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [u, v] = [i + di, j + dj];
        if (u < 0 || v < 0 || u >= n || v >= n || seen[v * n + u] || !world.isFree(at(u), at(v), 0.33)) continue;
        seen[v * n + u] = 1;
        queue.push(v * n + u);
      }
    }
  });

  it('can always walk away, from every activity and from any corner they were shoved into', () => {
    const starts = [...SLOTS.map((s) => ({ x: s.x, z: s.z })), ...Array.from({ length: 120 }, () => {
      const p = world.nav.randomPoint();
      const b = makeBody(p.x, p.z, 0);
      for (let i = 0, dir = 1; i < 200; i++) {
        if (i % 40 === 0) dir = 1 + Math.floor(Math.random() * HEADINGS);
        stepBody(world, b, dir);
      }
      return { x: b.x, z: b.z };
    })];
    for (const from of starts) {
      const b = makeBody(from.x, from.z, 0);
      let home = false;
      for (let i = 0; i < 1500 && !home; i++) {
        const wp = world.nav.findPath(b.x, b.z, world.start.x, world.start.z).find((q) => Math.hypot(q.x - b.x, q.z - b.z) > 0.25) ?? world.start;
        stepBody(world, b, dirOf(Math.atan2(wp.z - b.z, wp.x - b.x)));
        home = Math.hypot(b.x - world.start.x, b.z - world.start.z) < 1.5;
      }
      expect(home, `stuck after starting at ${from.x},${from.z}`).toBe(true);
    }
  }, 20_000);

  it('cannot walk through solid things', () => {
    for (let dir = 1; dir <= HEADINGS; dir += HEADINGS / 16) {
      const b = makeBody(world.start.x, world.start.z, 0);
      for (let i = 0; i < 900; i++) {
        stepBody(world, b, dir);
        expect(world.isFree(b.x, b.z, 0.33)).toBe(true);
      }
    }
  });
});

describe.each(MAP_IDS)('the crowd: %s', (id) => {
  const world = worldOf(id);
  const { slots: SLOTS, kinds: KIND_LIST } = world;

  it('stays lively, varied, inside the walls and never double-books a spot', () => {
    const town = new Town(world, 60);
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
        const act = visibleAct(world, b);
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
        if (b.stage === Stage.Free && before[i] < 0) expect(world.isFree(b.x, b.z, 0.3), `${b.x},${b.z}`).toBe(true);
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

  it('walks the way somebody with keys and a camera does', () => {
    const town = new Town(world, 60);
    const headings = new Set<number>();
    const possible = new Set(DIR_ANGLE);
    const last = town.bodies.map(() => null as number | null);
    let bends = 0;
    let jumps = 0;
    let steady = 0;
    for (let t = 0; t < 60 * TICK_RATE; t++) {
      town.stepNpcs();
      town.bodies.forEach((b, i) => {
        if (!b.moving || b.stage !== Stage.Free) {
          last[i] = null;
          return;
        }
        // Only headings that a player could have sent.
        if (!possible.has(b.h)) expect.fail(`nobody could head for ${b.h}`);
        headings.add(b.h);
        const turn = last[i] === null ? 0 : Math.abs(wrap(b.h - last[i]!));
        last[i] = b.h;
        if (!turn) steady++;
        else if (turn < 6 * DT + 0.05) bends++;
        else {
          jumps++;
          // Letting go of one key for another changes direction by eighths, whatever the camera is doing.
          const eighths = turn / (Math.PI / 4);
          expect(Math.abs(eighths - Math.round(eighths))).toBeLessThan(0.3);
        }
      });
    }
    expect(headings.size).toBeGreaterThan(HEADINGS * 0.9);
    expect(bends).toBeGreaterThan(500);
    expect(jumps).toBeGreaterThan(50);
    expect(steady).toBeGreaterThan(bends);
  });

  it('presses interact from a natural spread of distances', () => {
    const town = new Town(world, 60);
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

it.each(MAP_IDS)('has vents that are worth it, and come out in the open: %s', (id) => {
  const world = WORLDS[id];
  expect(world.vents.length).toBeGreaterThanOrEqual(5);
  expect(new Set(world.vents.map((v) => v.name)).size).toBe(world.vents.length);
  for (const v of world.vents) {
    expect(world.isFree(v.x, v.z, 0.8), v.name).toBe(true);
    expect(world.nav.isReachable(v.x, v.z), v.name).toBe(true);
    // Not a way to guard the jail, nor on top of an errand.
    expect(Math.hypot(v.x - world.jail.door.x, v.z - world.jail.door.z), v.name).toBeGreaterThan(CAMP_RANGE);
    for (const s of world.slots) expect(Math.hypot(v.x - s.x, v.z - s.z), `${v.name}, ${s.kind}`).toBeGreaterThan(1);
    for (const w of world.vents) if (w !== v) expect(Math.hypot(v.x - w.x, v.z - w.z), `${v.name} and ${w.name}`).toBeGreaterThan(9);
  }
});

it.each(MAP_IDS)('locks people up in a place nobody can walk into or out of: %s', (id) => {
  const world = WORLDS[id];
  const { jail } = world;
  // Everybody but the detective fits, each in a spot of their own.
  expect(jail.cell.length).toBeGreaterThanOrEqual(MAX_PLAYERS - 1);
  for (const c of jail.cell) {
    expect(world.isFree(c.x, c.z), `${c.x},${c.z}`).toBe(true);
    expect(world.nav.isReachable(c.x, c.z)).toBe(false);
    for (let dir = 1; dir <= HEADINGS; dir += HEADINGS / 16) {
      const b = makeBody(c.x, c.z, 0);
      for (let i = 0; i < 300; i++) {
        b.sprint = 1;
        stepBody(world, b, i % 90 < 60 ? dir : 1 + ((dir + i * 16) % HEADINGS));
      }
      expect(world.nav.isReachable(b.x, b.z), `escaped from ${c.x},${c.z} to ${b.x},${b.z}`).toBe(false);
    }
  }
  // Their camera stays inside with them, though the bars hide nothing.
  for (const c of jail.cell) {
    for (let a = 0; a < 24; a++) {
      const [dx, dz] = [Math.cos((a * Math.PI) / 12), Math.sin((a * Math.PI) / 12)];
      const r = world.clip(c.x, 2, c.z, dx, 0, dz, 20);
      for (let d = 0; d <= r; d += 0.2) expect(world.nav.isReachable(c.x + dx * d, c.z + dz * d), `${c.x},${c.z} towards ${a}`).toBe(false);
      expect(r).toBeLessThan(12);
    }
  }
  expect(world.sees(jail.door.x, jail.door.z, jail.cell[0].x, jail.cell[0].z)).toBe(true);
  expect(world.nav.isReachable(jail.door.x, jail.door.z)).toBe(true);
  // Even from the far corners there is time to get a prisoner there.
  let furthest = 0;
  for (let i = 0; i < 400; i++) {
    const a = world.nav.randomPoint();
    let at = a;
    let length = 0;
    for (const q of world.nav.findPath(a.x, a.z, jail.door.x, jail.door.z)) {
      length += Math.hypot(q.x - at.x, q.z - at.z);
      at = q;
    }
    furthest = Math.max(furthest, length / DETECTIVE_SPEED);
  }
  expect(furthest).toBeLessThan(TOW_SECONDS - 4);
});

it('snapshots survive a round trip', () => {
  const s = { tick: 123456, timeLeft: 179.9, entities: [{ id: 61, act: Act.Dance, h: Math.PI, x: -21.55, z: 13.07 }, { id: 7, act: Act.Fly, h: 0, x: 1, z: -2, y: 5.25 }, { id: 8, act: Act.Walk, h: 0, x: 3, z: 4 }] };
  const d = decodeSnapshot(encodeSnapshot(s));
  expect(d.tick).toBe(s.tick);
  expect(d.timeLeft).toBeCloseTo(179.9);
  expect(d.entities[0]).toMatchObject({ id: 61, act: Act.Dance, x: -21.55, z: 13.07 });
  expect(d.entities[0].h).toBeCloseTo(Math.PI, 1);
  // Only those in mid-air say how high up they are.
  expect(d.entities[0]).not.toHaveProperty('y');
  expect(d.entities[1]).toMatchObject({ id: 7, act: Act.Fly, x: 1, z: -2, y: 5.25 });
  expect(d.entities[2]).toMatchObject({ id: 8, x: 3, z: 4 });
});
