import { describe, expect, it } from 'vitest';
import type { RoomState } from '../shared/protocol';
import { lobby, playing, until } from './harness';

/** Room state without the detectives, whose characters are public knowledge. No other character may be in it. */
const withoutDetectives = (r: RoomState) => JSON.stringify({ ...r, round: r.round && { ...r.round, detectives: [] } });

describe('a round over the network', () => {
  it('gives each player only what they may know', async () => {
    const list = await lobby(['A', 'B', 'C', 'D']);
    await list[0].start();
    await until(() => list.every((c) => c.role?.role !== 'spectator' && c.snap), 'roles');
    const det = list.find((c) => c.role.role === 'detective')!;
    const under = list.filter((c) => c.role.role === 'undercover');
    expect(under).toHaveLength(3);
    // Blindfolded during the countdown.
    expect(det.room.phase).toBe('countdown');
    expect(det.snap!.entities).toHaveLength(0);
    expect(under[0].snap!.entities).toHaveLength(54);
    await until(() => det.snap!.entities.length === 54, 'blindfold off');

    // People who hide know about each other. Nobody else has been told about any character but their own.
    const hiding = under.map((c) => c.role.entity!);
    expect(new Set(hiding).size).toBe(3);
    for (const c of under) expect([...c.role.friends, c.role.entity].sort()).toEqual([...hiding].sort());
    for (const [name, data] of det.log) if (name === 'role') expect(data).toMatchObject({ friends: [] });
    for (const c of list) {
      expect(c.log.filter(([n]) => n === 'role').at(-1)![1]).toEqual(c.role);
      for (const [name, data] of c.log) {
        if (name === 'role') continue;
        expect(['room', 'reveal', 'event']).toContain(name);
        const room = name === 'room' ? (data as RoomState) : null;
        for (const d of room?.round?.detectives ?? []) expect(under.map((u) => u.role.entity)).not.toContain(d.entity);
        const text = room ? withoutDetectives(room) : (JSON.stringify(data) ?? '');
        expect(text).not.toContain('"entity"');
        expect(text).not.toContain('objective');
      }
    }
    expect(Object.keys(det.room.players[0]).sort()).toEqual(['connected', 'detectiveCount', 'id', 'name', 'ready', 'score', 'status']);
    expect(Object.keys(det.room.round!).sort()).toEqual(['cleared', 'computers', 'detectives', 'guessesLeft', 'map', 'number', 'outfit', 'practice', 'prisoners', 'undercoverLeft']);
  });

  it('publishes each detective’s share of the scaled allowance', async () => {
    const [host, ...guests] = await lobby(['A', 'B', 'C']);
    host.sock.emit('settings', { detectives: 2, guesses: 5 });
    await until(() => host.room.settings.detectives === 2, 'two detectives selected');
    expect(await host.start()).toEqual({ ok: true });
    for (const player of [host, ...guests]) {
      await until(() => player.room.round, 'personal guesses published');
      expect(player.room.round).toMatchObject({ guessesLeft: 9, detectives: [{ guessLimit: 5, guessesLeft: 5 }, { guessLimit: 4, guessesLeft: 4 }] });
    }
  });

  it('plays to a detective win, then replays with a new detective and running scores', async () => {
    const { list, det, under } = await playing(['A', 'B', 'C']);
    expect(await under[0].sock.emitWithAck('tag', under[1].role.entity!)).toMatchObject({ ok: false });
    const target = under[0].role.entity!;
    expect(await det.hunt(target)).toEqual({ ok: true });
    await until(() => det.room.round!.prisoners.length === 1, 'the catch to be announced');
    expect(det.room.players.find((p) => p.id === under[0].seat.playerId)!.status).toBe('towed');
    // Still the same character, only no longer a secret one.
    expect(det.room.round!.prisoners[0]).toMatchObject({ entity: target, jailed: false });
    expect(under[0].role.entity).toBe(target);
    // Prisoners learn nothing about who is left.
    expect(withoutDetectives({ ...under[0].room, round: { ...under[0].room.round!, prisoners: [] } })).not.toContain('"entity"');
    expect(await det.hunt(under[1].role.entity!)).toEqual({ ok: true });
    await until(() => list.every((c) => c.reveal), 'reveal');
    expect(det.reveal!.outcome).toBe('detective');
    expect(det.reveal!.players.find((p) => p.id === under[0].seat.playerId)).toMatchObject({ entity: target, fate: 'caught' });
    await until(() => det.room.players.some((p) => p.score > 0), 'scores');
    const score = det.room.players.find((p) => p.id === det.seat.playerId)!.score;
    expect(score).toBeGreaterThan(200);

    // Straight into another round, with somebody else on duty and scores kept.
    expect(await list[0].start()).toEqual({ ok: true });
    await until(() => list.every((c) => c.room.round?.number === 2 && c.room.phase === 'playing'), 'round 2');
    expect(det.reveal).toBeNull();
    expect(det.role.role).toBe('undercover');
    expect(det.room.round!.detectives[0].id).not.toBe(det.seat.playerId);
    expect(det.room.players.find((p) => p.id === det.seat.playerId)!.score).toBe(score);
  }, 60_000);
});
