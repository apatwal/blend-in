import { DT, ERRAND_CALM, GOOF_COOLDOWN, GOOF_SECONDS, OBJECTIVES_PER_PLAYER } from '../shared/constants';
import type { Kind } from '../shared/map';
import type { Objective } from '../shared/protocol';
import type { Town } from '../shared/town';
import type { World } from '../shared/world';

interface Disguise {
  entity: number;
  objectives: Objective[];
  giggle: number;
  rest: number;
}

export function assignErrands(world: World): Objective[] {
  const remaining = [...world.errands];
  const objectives: Objective[] = [];
  while (remaining.length && objectives.length < OBJECTIVES_PER_PLAYER) {
    const [kind] = remaining.splice(Math.floor(Math.random() * remaining.length), 1);
    objectives.push({ kind, done: false });
  }
  return objectives;
}

export function finishErrand(part: Disguise, kind: Kind, calmBy: number): number {
  const i = part.objectives.findIndex((o) => o.kind === kind && !o.done);
  if (i < 0) return i;
  part.objectives[i].done = true;
  if (calmBy) part.giggle = Math.max(part.giggle, Math.min(calmBy, part.giggle + calmBy * ERRAND_CALM));
  return i;
}

/** Advances the timer and starts the character's goof animation when appropriate. */
export function tickGoof(town: Town, part: Disguise, giggles: number, asked: boolean): 'forced' | 'voluntary' | null {
  const body = town.bodies[part.entity];
  part.rest = Math.max(0, part.rest - DT);
  if (giggles) part.giggle -= DT;
  const forced = giggles > 0 && part.giggle <= 0;
  if (body.goof > 0 || body.daze > 0 || !(forced || (asked && part.rest <= 0))) return null;

  town.free(part.entity);
  body.goof = GOOF_SECONDS;
  body.sprint = 0;
  part.rest = GOOF_COOLDOWN;
  part.giggle = giggles * (0.9 + Math.random() * 0.2);
  return forced ? 'forced' : 'voluntary';
}
