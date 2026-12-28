import { expect, it } from 'vitest';
import { ASSASSIN_POINTS, ASSASSIN_RESPAWN, DEFAULT_SETTINGS, TICK_RATE } from '../shared/constants';
import { MAP_IDS, WORLDS, type MapId } from '../shared/maps';
import { decodeSnapshot } from '../shared/snapshot';
import { AssassinRound } from '../server/assassin';
import { Client, until } from './harness';

function setup(map: MapId = 'square', npcCount = 0) {
  const round = new AssassinRound(1, { ...DEFAULT_SETTINGS, map, npcCount, duration: 8 }, ['a', 'b'], []);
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

it('penalizes NPC hits, empty shots, and shots blocked by scenery', () => {
  const open = setup('square', 1);
  const npc = [0, 1, 2].find((id) => id !== open.a && id !== open.b)!;
  open.place(open.a, -3, 11);
  open.place(npc, 0, 11);
  open.place(open.b, 2, 11);
  expect(open.round.shoot('a', 0, 0).ok).toBe(true);
  expect(open.round.self('a')?.[20]).toBe(ASSASSIN_POINTS.miss);
  expect(open.round.self('b')?.[19]).toBe(0);
  open.steps(TICK_RATE);
  expect(open.round.shoot('a', 0, 1.2).ok).toBe(true);
  expect(open.round.self('a')?.[20]).toBe(ASSASSIN_POINTS.miss * 2);

  const blocked = setup('museum');
  blocked.place(blocked.a, 5, -12);
  blocked.place(blocked.b, 10, -12);
  expect(blocked.round.shoot('a', 0, 0).ok).toBe(true);
  expect(blocked.round.self('a')?.[20]).toBe(ASSASSIN_POINTS.miss);
  expect(blocked.round.self('b')?.[19]).toBe(0);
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
  expect(host.role).toMatchObject({ role: 'assassin', friends: [], objectives: [] });

  const guest = new Client('Guest');
  expect((await guest.join(host.seat.code)).ok).toBe(true);
  await until(() => guest.role?.role === 'assassin' && guest.snap?.entities.length === 15, 'a player joining in progress');
  expect(guest.role.entity).not.toBe(host.role.entity);
  expect(JSON.stringify(guest.room.round)).not.toContain('"entity"');
  expect(await guest.sock.emitWithAck('tag', host.role.entity!)).toMatchObject({ ok: false });
  expect(await guest.sock.emitWithAck('shoot', 0, 1.2)).toEqual({ ok: true });
  await until(() => guest.log.some(([event, data]) => event === 'shot' && (data as { result?: string }).result === 'miss'), 'private miss feedback');
});
