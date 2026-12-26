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
    turns.push(list[0].room.round!.detectiveId);
  }
  expect(new Set(turns.slice(0, 3)).size).toBe(3);
  await until(() => list[0].room.players.reduce((n, p) => n + p.score, 0) === 4 * 2 * 100, 'total score');
  list[0].sock.emit('toLobby');
  await until(() => list.every((c) => c.room.phase === 'lobby' && !c.reveal && c.room.round === null), 'lobby');
}, 40_000);
