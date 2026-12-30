import { describe, expect, it } from 'vitest';
import { Client, computers, lobby, until } from './harness';

describe('rooms', () => {
  it('creates codes, joins case-insensitively, separates equal names and rejects bad input', async () => {
    const host = new Client('Sam');
    const made = await host.create();
    expect(made.ok && made.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    const twin = new Client('sam');
    expect((await twin.join(host.seat.code.toLowerCase())).ok).toBe(true);
    await until(() => host.room?.players.length === 2, 'twin');
    expect(new Set(host.room.players.map((p) => p.name)).size).toBe(2);
    expect(await new Client('X').join('ZZZZZZ')).toMatchObject({ ok: false });
    expect(await new Client('  \u200b ').join(host.seat.code)).toMatchObject({ ok: false });
    expect(JSON.stringify(host.log)).not.toContain(twin.seat.token);
  });

  it('only starts for the host, with enough players who are all ready', async () => {
    const [host, a] = await lobby(['Host', 'A']);
    expect(await host.start()).toMatchObject({ ok: false });
    const b = new Client('B');
    await b.join(host.seat.code);
    expect(await host.start()).toMatchObject({ ok: false, error: 'Waiting for B.' });
    b.sock.emit('ready', true);
    await until(() => host.room.players.every((p) => p.ready || p.id === host.room.hostId), 'ready');
    expect(await a.start()).toMatchObject({ ok: false });
    a.sock.emit('settings', { guesses: 1 });
    host.sock.emit('settings', { map: 'nowhere' as never, guesses: 99, npcCount: 1000, duration: NaN, sprint: false, minimap: 'yes' as never, detectives: 3 });
    await until(() => host.room.settings.guesses === 10, 'settings');
    expect(host.room.settings).toEqual({ map: 'square', guesses: 10, npcCount: 100, duration: 180, giggles: 45, detectives: 3, camping: 30, calm: true, sprint: false, minimap: true, throwing: true, computer: false });
    expect(await host.start()).toEqual({ ok: true });
  });

  it('lets somebody alone in a room play either side, or just walk about, without points, until company arrives', async () => {
    const [me] = await lobby(['Solo']);
    expect(await me.start()).toMatchObject({ ok: false, error: 'You need at least 3 players.' });
    expect(await me.practice('ghost' as never)).toMatchObject({ ok: false });

    me.sock.emit('settings', { duration: 3 });
    expect(await me.practice('explore')).toEqual({ ok: true });
    await until(() => me.role?.role === 'undercover' && me.role.objectives.length === 4 && me.room.phase === 'playing', 'undercover');
    expect(me.room.round).toMatchObject({ practice: true, detectives: [], computers: [], undercoverLeft: 1 });
    expect(await me.practice('detective')).toMatchObject({ ok: false, error: 'A round is already running.' });
    await until(() => me.reveal, 'time to run out');
    expect(me.reveal).toMatchObject({ outcome: 'undercover', reason: 'time' });

    // Undercover, with friends to hide with and somebody to hide from.
    expect(await me.practice('undercover')).toEqual({ ok: true });
    await until(() => me.role.role === 'undercover' && me.room.phase === 'countdown', 'undercover');
    expect(me.room.round!.computers).toEqual([
      { id: 'hider-1', name: 'Beep', status: 'undercover' },
      { id: 'hider-2', name: 'Boop', status: 'undercover' },
      { id: 'detective-1', name: 'Inspector Clank', status: 'detective' },
    ]);
    expect(me.room.round).toMatchObject({ undercoverLeft: 3, detectives: [{ id: 'detective-1' }] });
    await until(() => me.reveal, 'the end');
    expect(me.reveal!.players.map((p) => p.name).sort()).toEqual(['Beep', 'Boop', 'Inspector Clank', 'Solo']);

    me.sock.emit('settings', { duration: 600 });
    expect(await me.practice('detective')).toEqual({ ok: true });
    await until(() => me.role.role === 'detective' && me.room.phase === 'playing' && me.snap!.entities.length > 1, 'detective');
    expect(me.room.round!.undercoverLeft).toBe(3);
    // Where the computer players are is as secret as it would be with friends.
    const { detectives, ...rest } = me.room.round!;
    expect(detectives).toHaveLength(1);
    expect(JSON.stringify(rest)).not.toContain('"entity"');

    // A friend who drops in watches, and then it takes a real round.
    const friend = new Client('Friend');
    await friend.join(me.seat.code);
    await until(() => friend.role?.role === 'spectator', 'watching');
    me.events.length = 0;
    for (const entity of computers(me.seat.code)) expect(await me.hunt(entity)).toEqual({ ok: true });
    await until(() => me.reveal, 'all caught');
    expect(me.events.filter((e) => e.type === 'tag').map((e) => 'name' in e && e.name).sort()).toEqual(['Beep', 'Boop', 'Bop']);
    expect(me.reveal).toMatchObject({ outcome: 'detective', reason: 'all-caught' });
    expect(me.room.players.map((p) => [p.score, p.detectiveCount])).toEqual([[0, 0], [0, 0]]);
    expect(await me.practice('detective')).toMatchObject({ ok: false, error: 'You’re not alone any more. Play a real round!' });
  }, 60_000);

  it('lets two people hide together from a computer detective, for points', async () => {
    const list = await lobby(['A', 'B']);
    expect(list[0].room.minPlayers).toBe(3);
    list[0].sock.emit('settings', { computer: true, detectives: 2, duration: 3 });
    await until(() => list[0].room.minPlayers === 2, 'the setting');
    expect(await list[0].start()).toEqual({ ok: true });
    await until(() => list.every((c) => c.role?.role === 'undercover' && c.room.round), 'both to be undercover');
    expect(list[0].room.round).toMatchObject({ practice: false, undercoverLeft: 2, computers: [{ name: 'Inspector Clank' }, { name: 'Sergeant Sprocket' }] });
    await until(() => list.every((c) => c.reveal), 'the end');
    expect(list[0].reveal).toMatchObject({ outcome: 'undercover' });
    await until(() => list[0].room.players.every((p) => p.score >= 100), 'points');
    // Nobody's turn as detective has been used up.
    expect(list[0].room.players.map((p) => p.detectiveCount)).toEqual([0, 0]);
  }, 20_000);

  it('caps the room and passes on the host role', async () => {
    const list = await lobby(Array.from({ length: 11 }, (_, i) => `P${i}`));
    expect(await new Client('Late').join(list[0].seat.code)).toMatchObject({ ok: false });
    list[0].sock.disconnect();
    await until(() => list[1].room.hostId === list[1].seat.playerId, 'new host');
    await until(() => list[1].room.players.length === 10, 'seat released');
  });
});
