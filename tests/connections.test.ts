import { describe, expect, it } from 'vitest';
import { Client, playing, until } from './harness';

describe('connections', () => {
  it('hides a dropout, restores them on reconnect and lets latecomers spectate', async () => {
    const { det, under, list } = await playing(['A', 'B', 'C']);
    const lost = under[0];
    const { entity } = lost.role;
    lost.sock.disconnect();
    await until(() => det.room.players.some((p) => !p.connected), 'dropout to be noticed');
    expect(det.at(entity!)).toBeDefined();
    expect(det.room.round!.undercoverLeft).toBe(2);

    const back = new Client(lost.name);
    expect(await back.resume(lost.seat)).toMatchObject({ ok: true, playerId: lost.seat.playerId });
    await until(() => back.role?.role === 'undercover' && back.snap, 'role to be restored');
    expect(back.role).toMatchObject({ entity, objectives: lost.role.objectives });
    expect(back.self).not.toBeNull();

    const late = new Client('Late');
    await late.join(list[0].seat.code);
    await until(() => late.snap?.entities.length, 'spectator view');
    expect(late.role).toEqual({ role: 'spectator', entity: null, objectives: [], friends: [] });
    expect(late.self).toBeNull();
    expect(await new Client('Thief').resume({ ...lost.seat, token: 'nope' })).toMatchObject({ ok: false });
    expect(await new Client(lost.name).resume(lost.seat, false)).toMatchObject({ ok: false });
    const second = new Client(lost.name);
    expect(await second.resume(lost.seat)).toMatchObject({ ok: true });
    await until(() => back.closed, 'old tab to be told');
  });

  it('gives up on players who stay away', async () => {
    const { det, under } = await playing(['A', 'B', 'C']);
    under[0].sock.disconnect();
    await until(() => det.room.round!.undercoverLeft === 1, 'character to be released');
    expect(det.events.some((e) => e.type === 'notice' && e.text.includes('genuine NPC'))).toBe(true);
    // A genuine NPC is nobody's friend.
    expect(under[1].role.friends).toEqual([]);
    det.sock.disconnect();
    await until(() => under[1].reveal, 'round to be called off');
    expect(under[1].reveal).toMatchObject({ outcome: 'cancelled', reason: 'detective-left' });
  }, 20_000);
});
