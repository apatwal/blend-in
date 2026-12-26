import { describe, expect, it } from 'vitest';
import { Client, lobby, until } from './harness';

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
    expect(host.room.settings).toEqual({ map: 'square', guesses: 10, npcCount: 100, duration: 180, giggles: 45, detectives: 3, camping: 30, calm: true, sprint: false, minimap: true });
    expect(await host.start()).toEqual({ ok: true });
  });

  it('caps the room and passes on the host role', async () => {
    const list = await lobby(Array.from({ length: 11 }, (_, i) => `P${i}`));
    expect(await new Client('Late').join(list[0].seat.code)).toMatchObject({ ok: false });
    list[0].sock.disconnect();
    await until(() => list[1].room.hostId === list[1].seat.playerId, 'new host');
    await until(() => list[1].room.players.length === 10, 'seat released');
  });
});
