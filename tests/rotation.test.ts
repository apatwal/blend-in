import { expect, it } from 'vitest';
import { lobby, until } from './harness';

it('is won by the undercover side when the clock runs out, and everybody rotates', async () => {
  const list = await lobby(['A', 'B', 'C']);
  list[0].sock.emit('settings', { duration: 3 });
  await until(() => list[0].room.settings.duration === 3, 'short round');
  const turns: string[] = [];
  for (let round = 1; round <= 4; round++) {
    expect(await list[0].start()).toEqual({ ok: true });
    await until(() => list.every((c) => c.reveal?.roundNumber === round), `round ${round} to finish`);
    expect(list[0].reveal).toMatchObject({ outcome: 'undercover', reason: 'time' });
    turns.push(list[0].room.round!.detectives[0].id);
  }
  expect(new Set(turns.slice(0, 3)).size).toBe(3);
  await until(() => list[0].room.players.reduce((n, p) => n + p.score, 0) === 4 * 2 * 100, 'total score');
  list[0].sock.emit('toLobby');
  await until(() => list.every((c) => c.room.phase === 'lobby' && !c.reveal && c.room.round === null), 'lobby');
}, 40_000);

it('shares detective duty fairly when there are several, and always leaves somebody to look for', async () => {
  const list = await lobby(['A', 'B', 'C', 'D']);
  list[0].sock.emit('settings', { duration: 3, detectives: 2 });
  await until(() => list[0].room.settings.detectives === 2, 'two detectives');
  for (let round = 1; round <= 2; round++) {
    expect(await list[0].start()).toEqual({ ok: true });
    await until(() => list.every((c) => c.room.round?.number === round && c.role?.role !== 'spectator'), `round ${round}`);
    expect(list.filter((c) => c.role.role === 'detective')).toHaveLength(2);
    // Every detective is blindfolded, not just the first.
    await until(() => list.every((c) => c.snap), 'snapshots');
    await until(() => list.every((c) => c.reveal?.roundNumber === round), `end of round ${round}`);
    expect(list[0].reveal!.players.filter((p) => p.role === 'detective')).toHaveLength(2);
  }
  expect(list[0].room.players.map((p) => p.detectiveCount)).toEqual([1, 1, 1, 1]);
  list[0].sock.emit('settings', { detectives: 4 });
  await until(() => list[0].room.settings.detectives === 4, 'four detectives');
  expect(await list[0].start()).toEqual({ ok: true });
  await until(() => list.every((c) => c.room.round?.number === 3), 'round 3');
  expect(list[0].room.round!.detectives).toHaveLength(3);
}, 30_000);
