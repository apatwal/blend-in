import { expect, it } from 'vitest';
import { crosshairAim, shotTarget } from '../shared/assassin-aim';
import { ASSASSIN_NPC_HIT_COOLDOWN, ASSASSIN_POINTS, ASSASSIN_RESPAWN, ASSASSIN_SHOT_COOLDOWN, DEFAULT_SETTINGS, GOOF_SECONDS, OBJECTIVES_PER_PLAYER, POINTS, TICK_RATE } from '../shared/constants';
import { Act, kindInfo } from '../shared/map';
import { MAP_IDS, WORLDS, type MapId } from '../shared/maps';
import { Press, type ShotFeedback } from '../shared/protocol';
import { decodeSnapshot } from '../shared/snapshot';
import { AssassinRound } from '../server/assassin';
import { Client, until } from './harness';

function setup(map: MapId = 'square', npcCount = 0, duration = 8, people = ['a', 'b']) {
  const round = new AssassinRound(1, { ...DEFAULT_SETTINGS, map, npcCount, duration }, people, []);
  const a = round.parts.get('a')!.entity;
  const b = round.parts.get('b')!.entity;
  const place = (id: number, x: number, z: number) => Object.assign(round.town.bodies[id], { x, z });
  const steps = (ticks: number) => { for (let i = 0; i < ticks; i++) round.step(); };
  return { round, a, b, place, steps };
}

it('scores an elimination, respawns the victim in five seconds, and ranks the round', () => {
  const { round, a, b, place, steps } = setup();
  place(a, -3, 11);
  place(b, 0, 11);
  expect(round.shoot('a', 0, 0)).toEqual({ ok: true });
  expect(round.shoot('b', Math.PI, 0).ok).toBe(false);
  expect(round.shoot('a', 0, 0).ok).toBe(false);
  expect(round.self('a')?.[20]).toBe(ASSASSIN_POINTS.elimination);
  expect(round.self('b')?.[19]).toBe(ASSASSIN_RESPAWN);
  expect(decodeSnapshot(round.snapshot()).entities.map((e) => e.id)).toEqual([a]);
  steps(ASSASSIN_RESPAWN * TICK_RATE - 1);
  expect(round.town.gone.has(b)).toBe(true);
  steps(1);
  expect(round.town.gone.has(b)).toBe(false);
  expect(round.self('b')?.[19]).toBe(0);
  const respawn = round.town.bodies[b];
  expect(WORLDS.square.isFree(respawn.x, respawn.z)).toBe(true);
  steps(3 * TICK_RATE);
  expect(round.reveal(String)).toMatchObject({ outcome: 'assassin', players: [
    { id: 'a', points: ASSASSIN_POINTS.elimination, assassin: { eliminations: 1, misses: 0, deaths: 0 } },
    { id: 'b', points: 0, assassin: { eliminations: 0, misses: 0, deaths: 1 } },
  ] });
});

it('completes an errand once, calms the giggles, and keeps the progress after respawn', () => {
  const { round, a, b, place, steps } = setup('square', 0, 20);
  const part = round.parts.get('a')!;
  const slot = WORLDS.square.slots.find((s) => s.kind === 'bench')!;
  part.objectives = [{ kind: slot.kind, done: false }];
  part.giggle = 8;
  place(a, slot.x, slot.z);
  place(b, 0, 11);
  const completed: [string, number][] = [];
  round.onObjective = (id, index) => completed.push([id, index]);

  round.input('a', 1, 0, Press.Interact);
  round.input('a', 2, 0, Press.None);
  steps((kindInfo(slot.kind).duration + 1) * TICK_RATE);
  expect(completed).toEqual([['a', 0]]);
  expect(part.objectives[0].done).toBe(true);
  expect(round.self('a')?.[11]).toBeGreaterThan(8);
  const score = POINTS.objective + POINTS.allObjectives;
  expect(round.self('a')?.[20]).toBe(score);

  round.town.free(a);
  place(a, -3, 11);
  steps(6);
  expect(round.shoot('b', Math.PI, 0).ok).toBe(true);
  expect(round.self('a')?.[19]).toBe(ASSASSIN_RESPAWN);
  steps(ASSASSIN_RESPAWN * TICK_RATE);
  expect(round.self('a')?.[20]).toBe(score);
  expect(part.objectives[0].done).toBe(true);
});

it('gives nearby rivals a goof-off cue and awards points only for voluntary goofing', () => {
  const { round, a, b, place, steps } = setup();
  const goofs: { points: number; witnesses: string[] }[] = [];
  round.onGoof = (_id, _x, _z, points, witnesses) => goofs.push({ points, witnesses });
  place(a, -3, 11);
  place(b, 0, 11);
  round.input('a', 1, 0, Press.Goof);
  steps(1);
  expect(goofs).toEqual([{ points: POINTS.goofClose, witnesses: ['b'] }]);
  expect(decodeSnapshot(round.snapshot()).entities.find((e) => e.id === a)?.act).toBe(Act.Goof);
  expect(round.shoot('a', 0, 0).ok).toBe(false);

  steps(GOOF_SECONDS * TICK_RATE + 1);
  place(b, 12, -11);
  round.parts.get('a')!.giggle = 0;
  steps(1);
  expect(goofs.at(-1)).toEqual({ points: 0, witnesses: [] });
  expect(round.self('a')?.[20]).toBe(POINTS.goofClose);
});

it('penalizes NPC hits, empty shots, and shots blocked by scenery', () => {
  const open = setup('square', 1, 8, ['a', 'b', 'c']);
  const c = open.round.parts.get('c')!.entity;
  const npc = [0, 1, 2, 3].find((id) => id !== open.a && id !== open.b && id !== c)!;
  const feedback = new Map<string, ShotFeedback>();
  open.round.onShot = (id, shot) => feedback.set(id, shot);
  open.place(open.a, -3, 11);
  open.place(npc, 0, 11);
  open.place(open.b, 2, 11);
  open.place(c, 16, -14);
  expect(open.round.shoot('a', 0, 0).ok).toBe(true);
  expect(open.round.self('a')?.[20]).toBe(ASSASSIN_POINTS.miss);
  expect(open.round.self('a')?.[21]).toBe(ASSASSIN_NPC_HIT_COOLDOWN);
  expect(feedback.get('a')).toMatchObject({ result: 'npc-hit' });
  expect(feedback.get('b')?.alert).toEqual({ x: -3, z: 11 });
  expect(feedback.has('c')).toBe(false);
  expect(open.round.self('b')?.[19]).toBe(0);
  open.steps(ASSASSIN_SHOT_COOLDOWN * TICK_RATE);
  expect(open.round.shoot('a', 0, 1.2).ok).toBe(false);
  open.steps((ASSASSIN_NPC_HIT_COOLDOWN - ASSASSIN_SHOT_COOLDOWN) * TICK_RATE);
  feedback.clear();
  expect(open.round.shoot('a', 0, 1.2).ok).toBe(true);
  expect(open.round.self('a')?.[20]).toBe(ASSASSIN_POINTS.miss * 2);
  expect(open.round.self('a')?.[21]).toBe(ASSASSIN_SHOT_COOLDOWN);
  expect(feedback.get('b')?.alert).toBeUndefined();

  const blocked = setup('museum');
  blocked.place(blocked.a, 5, -12);
  blocked.place(blocked.b, 10, -12);
  expect(blocked.round.shoot('a', 0, 0).ok).toBe(true);
  expect(blocked.round.self('a')?.[20]).toBe(ASSASSIN_POINTS.miss);
  expect(blocked.round.self('b')?.[19]).toBe(0);
});

it('converges an over-the-shoulder crosshair onto its target', () => {
  const { round, a, b, place } = setup();
  place(a, -3, 11);
  place(b, 1, 11.5);
  const pitch = 0.2;
  const view = { x: -6, y: 2.5, z: 11.5, dx: Math.cos(pitch), dy: -Math.sin(pitch), dz: 0 };
  const aim = crosshairAim(WORLDS.square, view, round.town.bodies[a], [{ x: 1, z: 11.5, floor: 0, height: 1.75 }]);
  expect(aim.yaw).toBeGreaterThan(0);
  expect(round.shoot('a', aim.yaw, aim.pitch).ok).toBe(true);
  expect(round.self('a')?.[20]).toBe(ASSASSIN_POINTS.elimination);
});

it('shoots down from the balcony and up at it, but not at whoever is merely underneath', () => {
  const { gallery } = WORLDS;
  const { round, a, b, place, steps } = setup('gallery', 0, 60);
  const [up, down] = [{ x: -4.2, z: -11 }, { x: 1, z: -11 }];
  expect(gallery.floorAt(up.x, up.z) - gallery.floorAt(down.x, down.z)).toBeGreaterThan(3);
  for (const [from, to] of [[up, down], [down, up]]) {
    place(a, from.x, from.z);
    place(b, to.x, to.z);
    steps(6);
    // Straight ahead goes over their head, or into the front of the balcony.
    const yaw = Math.atan2(to.z - from.z, to.x - from.x);
    expect(round.shoot('a', yaw, 0).ok).toBe(true);
    expect(round.self('b')?.[19]).toBe(0);
    steps(ASSASSIN_SHOT_COOLDOWN * TICK_RATE);
    place(a, from.x, from.z);
    place(b, to.x, to.z);
    // A crosshair on their chest, seen from behind and above the shooter.
    const eye = gallery.floorAt(from.x, from.z) + 2;
    const back = { x: from.x - Math.cos(yaw) * 1.5, y: eye, z: from.z };
    const way = [to.x - back.x, gallery.floorAt(to.x, to.z) + 1.2 - back.y];
    const length = Math.hypot(...way);
    const target = shotTarget(gallery, { ...to, act: Act.Idle });
    const aim = crosshairAim(gallery, { ...back, dx: way[0] / length, dy: way[1] / length, dz: 0 }, from, [target]);
    expect(Math.sign(aim.pitch)).toBe(from === up ? 1 : -1);
    expect(round.shoot('a', aim.yaw, aim.pitch).ok).toBe(true);
    expect(round.self('b')?.[19]).toBe(ASSASSIN_RESPAWN);
    steps(ASSASSIN_RESPAWN * TICK_RATE);
  }
});

it('spawns a returning player again after their character was dropped', () => {
  const { round, a, b, place } = setup('square', 2);
  place(a, -3, 11);
  place(b, 0, 11);
  expect(round.shoot('a', 0, 1.2).ok).toBe(true);
  round.abandon('a');
  round.takeControl('a');
  expect(round.self('a')?.[20]).toBe(ASSASSIN_POINTS.miss);
  expect(round.parts.get('a')?.entity).not.toBe(b);
  expect(decodeSnapshot(round.snapshot()).entities).toHaveLength(4);
});

it.each(MAP_IDS)('spawns solo and late players in the crowd over the network on %s', async (map) => {
  const host = new Client('Host');
  expect((await host.create('assassin')).ok).toBe(true);
  host.sock.emit('settings', { map, npcCount: 10 });
  expect(await host.start()).toEqual({ ok: true });
  await until(() => host.room.phase === 'playing' && host.snap?.entities.length === 14, 'solo round with a crowd');
  expect(host.room).toMatchObject({ mode: 'assassin', round: { map, detectives: [], prisoners: [] } });
  expect(host.room.round?.computers).toHaveLength(3);
  expect(host.role).toMatchObject({ role: 'assassin', friends: [] });
  expect(host.role.objectives).toHaveLength(OBJECTIVES_PER_PLAYER);
  expect(host.role.objectives.every((o) => !o.done && WORLDS[map].errands.includes(o.kind))).toBe(true);

  const guest = new Client('Guest');
  expect((await guest.join(host.seat.code)).ok).toBe(true);
  await until(() => guest.role?.role === 'assassin' && guest.snap?.entities.length === 15, 'a player joining in progress');
  expect(guest.role.entity).not.toBe(host.role.entity);
  expect(guest.role.objectives).toHaveLength(OBJECTIVES_PER_PLAYER);
  expect(JSON.stringify(guest.room.round)).not.toContain('"entity"');
  expect(JSON.stringify(guest.room.round)).not.toContain('"objectives"');
  expect(await guest.sock.emitWithAck('tag', host.role.entity!)).toMatchObject({ ok: false });
  expect(await guest.sock.emitWithAck('shoot', 0, 1.2)).toEqual({ ok: true });
  await until(() => guest.log.some(([event, data]) => event === 'shot' && (data as { result?: string }).result === 'miss'), 'private miss feedback');
});
