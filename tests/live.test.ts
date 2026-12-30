import { expect, it } from 'vitest';
import { DT, SNAPSHOT_EVERY, TICK_RATE, UNDERCOVER_RUN_SPEED, WALK_SPEED } from '../shared/constants';
import { Act } from '../shared/map';
import type { SelfState } from '../shared/protocol';
import { dirOf } from '../shared/sim';
import { Live } from '../client/game/live';
import { Round } from '../server/round';

/** Connects the client's prediction to the real round logic through a pretend network. */
function play(delay: number, jitter: number, run = false, seconds = 25) {
  const round = new Round(1, { map: 'square', duration: 600, npcCount: 50, guesses: 5, giggles: 0, detectives: 1, camping: 0, calm: false, sprint: run, minimap: false, throwing: false, computer: false }, ['det'], ['a', 'b'], 0.1);
  while (round.phase === 'countdown') round.step();
  const entity = round.parts.get('a')!.entity;
  Object.assign(round.town.bodies[entity], { x: 0, z: 5 });

  let now = 0;
  const wire: { at: number; run: () => void }[] = [];
  const last = { up: 0, down: 0 };
  // Ordered delivery, like a WebSocket.
  const post = (way: 'up' | 'down', run: () => void) => {
    last[way] = Math.max(last[way], now + delay / 2 + Math.random() * jitter);
    wire.push({ at: last[way], run });
  };
  const live = new Live((seq, dir, e) => post('up', () => round.input('a', seq, dir, e)));
  live.sprint = run;
  let ticks = 0;
  let worstMe = 0;
  let worstOther = 0;
  const seen = new Map<number, { x: number; z: number; steps: number[] }>();
  const frame = 1000 / 60;
  for (; now < seconds * 1000; now += frame) {
    while (ticks * DT * 1000 < now) {
      ticks++;
      round.step();
      if (ticks % SNAPSHOT_EVERY === 0) {
        const data = round.snapshot();
        const self: SelfState | null = round.self('a');
        post('down', () => live.onSnapshot(data, self, now, 'undercover'));
      }
    }
    for (let i = 0; i < wire.length; ) {
      if (wire[i].at <= now) wire.splice(i, 1)[0].run();
      else i++;
    }
    const eighths = [0, 0, 2, null, 4, 6, 1, null, 5, 7][Math.floor(now / 700) % 10];
    const dir = eighths === null ? 0 : dirOf((eighths * Math.PI) / 4 + now / 9000);
    live.advance(frame / 1000, dir, run && Math.floor(now / 2300) % 2 === 0, () => 0);
    for (const e of live.view(now, entity)) {
      const p = seen.get(e.id);
      const step = p ? Math.hypot(e.x - p.x, e.z - p.z) : 0;
      if (now > 1500) {
        if (e.id === entity) worstMe = Math.max(worstMe, step);
      }
      // Getting on and off a seat is a deliberate hop of up to a metre, blended over one snapshot.
      // Only steady walking counts: a step is judged once the walk has gone on for 8 more frames.
      const steps = e.act === Act.Walk || e.act === Act.Run ? [...(p?.steps ?? []), step].slice(-20) : [];
      if (now > 1500 && e.id !== entity && steps.length === 20) {
        const judged = steps[11];
        if (judged > worstOther) worstOther = judged;
      }
      seen.set(e.id, { x: e.x, z: e.z, steps });
    }
  }
  const server = round.town.bodies[entity];
  return { worstMe, worstOther, gap: Math.hypot(live.me!.x - server.x, live.me!.z - server.z), typical: (run ? UNDERCOVER_RUN_SPEED : WALK_SPEED) / 60, tick: 1 / TICK_RATE };
}

it.each([[10, 2, false], [80, 15, false], [200, 40, false], [80, 15, true], [200, 40, true]])('moves smoothly at %i ms latency with %i ms jitter, sprinting: %s', (delay, jitter, run) => {
  const r = play(delay, jitter, run);
  // No visible jumps: at most a few times the distance covered in one frame of walking.
  expect(r.worstMe).toBeLessThan(r.typical * 3.5);
  expect(r.worstOther).toBeLessThan(r.typical * 3.5);
  // Prediction leads the server by about the round trip and no more.
  expect(r.gap).toBeLessThan((run ? UNDERCOVER_RUN_SPEED : WALK_SPEED) * (delay + jitter * 2 + 100) / 1000);
});
