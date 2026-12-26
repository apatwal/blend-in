import {
  COUNTDOWN_SECONDS, DETECTIVE_SPEED, DOOR_RANGE, DT, GOOF_CLOSE, GOOF_COOLDOWN, GOOF_SECONDS, SPRINT_SECONDS, OBJECTIVES_PER_PLAYER, OUTFIT_COUNT, POINTS,
  TAG_COOLDOWN, TAG_LENIENCY, TAG_RANGE, TOW_SECONDS, type Settings,
} from '../shared/constants';
import { Act } from '../shared/map';
import { worldOf, type MapId } from '../shared/maps';
import { Press, type EndReason, type Objective, type Prisoner, type PublicRound, type Reveal, type RevealPlayer, type RoundOutcome, type SelfState } from '../shared/protocol';
import { makeBody, visibleAct } from '../shared/sim';
import { encodeSnapshot, type EntityState } from '../shared/snapshot';
import { Brain, Town } from '../shared/town';
import type { World } from '../shared/world';

interface Command {
  seq: number;
  dir: number;
  press: Press;
}

/** One person's part in a round. */
export interface Part {
  playerId: string;
  entity: number;
  detective: boolean;
  objectives: Objective[];
  /** Gave up the character for good; it is now an ordinary NPC. */
  left: boolean;
  caughtAt: number | null;
  queue: Command[];
  /** Ticks simulated on a guess because input was late; that input must not move the character again. */
  debt: number;
  /** Ticks since anything arrived. */
  silent: number;
  lastDir: number;
  ack: number;
  idleTicks: number;
  /** Closest the detective ever got, in metres. */
  closest: number;
  /** Seconds until this player cracks up on their own. */
  giggle: number;
  /** Seconds until they may goof off again. */
  rest: number;
  goofs: number;
  /** Points earned along the way, from goofing off and from rescues. */
  bonus: number;
  /** On maps with a jail, being caught means being locked up rather than being out. */
  custody: null | 'tow' | 'jail';
  /** Seconds until they slip away from the detective. */
  slip: number;
  timesCaught: number;
  rescues: number;
  /** Not connected at the moment. */
  away: boolean;
}

const MAX_QUEUE = 6;
const MAX_DEBT = 4;
/** Ticks a character keeps walking when nothing arrives at all. */
const MAX_SILENCE = 8;
/** Prisoners follow in a line this far apart, and hurry to catch up at this speed. */
const TOW_GAP = 0.95;
const TOW_SPEED = 7;

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** The rules and simulation of a single round. Knows nothing about sockets. */
export class Round {
  phase: 'countdown' | 'playing' | 'reveal' = 'countdown';
  readonly world: World;
  readonly town: Town;
  private readonly map: MapId;
  readonly parts = new Map<string, Part>();
  readonly detective: Part;
  readonly outfit = Math.floor(Math.random() * OUTFIT_COUNT);
  readonly cleared: number[] = [];
  guessesLeft: number;
  tick = 0;
  result: { outcome: RoundOutcome; reason: EndReason } | null = null;
  /** Called when a player finishes an objective. */
  onObjective: (playerId: string, index: number) => void = () => {};

  /** Called when somebody goofs off, by choice (for points) or because they could not hold it in. */
  onGoof: (playerId: string, x: number, z: number, points: number) => void = () => {};

  /** Called when prisoners are locked up or get away. `rescuer` is only for telling them privately. */
  onCustody: (e: { type: 'jailed' | 'escape'; players: string[]; rescuer: string | null; points: number; x: number; z: number }) => void = () => {};
  /** Where the detective has been lately, newest first. Prisoners walk in those footsteps. */
  private trail: { x: number; z: number }[] = [];

  private phaseTicks: number;
  private readonly roundTicks: number;
  private readonly giggles: number;
  private cooldown = 0;
  private wrongGuesses = 0;
  private catches = 0;

  constructor(readonly number: number, settings: Settings, detectiveId: string, undercoverIds: string[], countdown = COUNTDOWN_SECONDS) {
    this.guessesLeft = settings.guesses;
    this.giggles = settings.giggles;
    this.phaseTicks = Math.round(countdown / DT);
    this.roundTicks = Math.round(settings.duration / DT);
    this.map = settings.map;
    this.world = worldOf(settings.map);
    const crowd = settings.npcCount + undercoverIds.length;
    this.town = new Town(this.world, crowd);

    // Which characters are people is drawn afresh each round, so ids carry no information.
    const entities = shuffle([...Array(crowd).keys()]);
    for (const playerId of undercoverIds) this.addPart(playerId, entities.pop()!, false);

    this.town.bodies.push(makeBody(this.world.start.x, this.world.start.z, -Math.PI / 2, DETECTIVE_SPEED));
    this.detective = this.addPart(detectiveId, crowd, true);
  }

  private addPart(playerId: string, entity: number, detective: boolean): Part {
    const part: Part = {
      playerId, entity, detective, left: false, caughtAt: null,
      objectives: detective ? [] : shuffle([...this.world.errands]).slice(0, OBJECTIVES_PER_PLAYER).map((kind) => ({ kind, done: false })),
      queue: [], debt: 0, silent: 0, lastDir: 0, ack: 0, idleTicks: 0, closest: Infinity,
      // Staggered, so the first wave does not all crack up together.
      giggle: this.giggles * (0.6 + Math.random() * 0.5), rest: 0, goofs: 0, bonus: 0,
      custody: null, slip: 0, timesCaught: 0, rescues: 0, away: false,
    };
    this.town.brains[entity] = null;
    this.parts.set(playerId, part);
    return part;
  }

  get undercover(): Part[] {
    return [...this.parts.values()].filter((p) => !p.detective);
  }
  get remaining(): Part[] {
    return this.undercover.filter((p) => !p.left && p.caughtAt === null);
  }
  get elapsed(): number {
    return this.phase === 'countdown' ? 0 : (this.roundTicks - this.phaseTicks) * DT;
  }

  input(playerId: string, seq: number, dir: number, press: Press) {
    const part = this.parts.get(playerId);
    if (!part || part.left || (part.caughtAt !== null && !part.custody) || this.phase === 'reveal') return;
    if (seq <= part.ack || (part.queue.length && seq <= part.queue[part.queue.length - 1].seq)) return;
    part.silent = 0;
    if (part.debt > 0 && !press && !part.queue.length) {
      // Its tick has already been simulated, but the direction still counts from here on.
      part.debt--;
      part.ack = seq;
      part.lastDir = dir;
      return;
    }
    part.queue.push({ seq, dir, press });
    // One command is consumed per tick, so flooding cannot make anybody faster.
    while (part.queue.length > MAX_QUEUE) {
      const dropped = part.queue.shift()!;
      if (dropped.press) part.queue[0].press ||= dropped.press;
    }
  }

  private get prisoners(): Part[] {
    return this.undercover.filter((p) => !p.left && p.custody);
  }

  /** The detective accuses a character. Returns an error message if the attempt does not count. */
  tag(playerId: string, entity: number): { error: string } | { hit: boolean; caught: Part | null } {
    if (this.phase !== 'playing') return { error: 'The round is not running.' };
    if (playerId !== this.detective.playerId) return { error: 'Only the detective can do that.' };
    if (this.cooldown > 0) return { error: 'Catch your breath first.' };
    const body = this.town.bodies[entity];
    if (!Number.isInteger(entity) || !body || entity === this.detective.entity || this.town.gone.has(entity)) return { error: 'Nobody there.' };
    if (this.prisoners.some((p) => p.entity === entity)) return { error: 'You already have that one.' };
    if (this.cleared.includes(entity)) return { error: 'Already proven innocent.' };
    const me = this.town.bodies[this.detective.entity];
    if (Math.hypot(me.x - body.x, me.z - body.z) > TAG_RANGE + TAG_LENIENCY) return { error: 'Too far away. Get closer.' };

    this.cooldown = TAG_COOLDOWN;
    const caught = this.remaining.find((p) => p.entity === entity) ?? null;
    if (caught) {
      caught.caughtAt = this.elapsed;
      caught.queue = [];
      this.catches++;
      caught.timesCaught++;
      this.town.free(entity);
      if (this.world.jail) {
        caught.custody = 'tow';
        caught.slip = TOW_SECONDS;
        body.goof = body.sprint = 0;
        // Somebody who has lost their connection is led away like anybody else.
        this.town.brains[entity] = null;
      } else {
        this.town.gone.add(entity);
      }
      if (!this.remaining.length) this.finish('detective', 'all-caught');
      return { hit: true, caught };
    }
    this.guessesLeft--;
    this.wrongGuesses++;
    this.cleared.push(entity);
    this.town.free(entity);
    body.daze = 2.2;
    if (this.guessesLeft <= 0) this.finish('undercover', 'no-guesses');
    return { hit: false, caught: null };
  }

  /** Connection lost: the character carries on by itself so that nobody can tell. */
  autopilot(playerId: string) {
    const part = this.parts.get(playerId);
    if (part) part.away = true;
    if (!part || part.detective || part.caughtAt !== null || this.phase === 'reveal') return;
    this.town.brains[part.entity] = new Brain(0.5 + Math.random() * 2);
  }

  /** Connection is back: hands the character over again. A new page counts inputs from 1. */
  takeControl(playerId: string) {
    const part = this.parts.get(playerId);
    if (!part || part.left || (part.caughtAt !== null && !part.custody)) return;
    part.away = false;
    part.queue = [];
    part.debt = part.silent = part.lastDir = part.ack = 0;
    if (this.phase !== 'reveal') this.town.brains[part.entity] = null;
  }

  /** The player is not coming back. Their character stays on as a real NPC. */
  abandon(playerId: string) {
    const part = this.parts.get(playerId);
    if (!part || part.left || this.phase === 'reveal') return;
    if (part.detective) {
      part.left = true;
      this.finish('cancelled', 'detective-left');
      return;
    }
    if (part.caughtAt !== null) {
      // Nobody is left to break out, so the empty body goes too.
      if (part.custody) this.town.gone.add(part.entity);
      part.left = true;
      return;
    }
    this.autopilot(playerId);
    part.left = true;
    if (!this.remaining.length) {
      if (this.catches) this.finish('detective', 'all-caught');
      else this.finish('cancelled', 'undercover-left');
    }
  }

  step() {
    this.tick++;
    const { town } = this;
    if (this.phase === 'reveal') return;
    this.cooldown = Math.max(0, this.cooldown - DT);

    for (const part of this.parts.values()) {
      if (part.left || (part.caughtAt !== null && part.custody !== 'jail') || town.brains[part.entity]) continue;
      // The detective waits, blindfolded, while the others get into character.
      if (part.detective && this.phase === 'countdown') {
        if (part.queue.length) part.ack = part.queue[part.queue.length - 1].seq;
        part.queue = [];
        continue;
      }
      // Idle input that piled up behind a network hiccup would only add lag from here on.
      while (part.queue.length > 2 && !part.queue[0].dir && !part.queue[0].press && !part.queue[1].dir) part.queue.shift();
      const cmd = part.queue.shift();
      if (cmd) {
        part.ack = cmd.seq;
        part.lastDir = cmd.dir;
      } else if (part.lastDir && part.silent < MAX_SILENCE) {
        part.debt = Math.min(part.debt + 1, MAX_DEBT);
      } else {
        part.lastDir = 0;
        part.debt = 0;
      }
      part.silent++;
      if (this.phase === 'playing' && !part.detective) this.tickle(part, cmd?.press === Press.Goof);
      const done = town.drive(part.entity, part.lastDir, cmd?.press === Press.Interact);
      if (done) this.complete(part, done);
      if (!town.bodies[part.entity].moving) part.idleTicks++;
    }
    if (this.world.jail) this.stepCustody();
    town.stepNpcs();
    town.separate();

    if (this.phase === 'playing') {
      const d = town.bodies[this.detective.entity];
      for (const p of this.remaining) {
        const b = town.bodies[p.entity];
        p.closest = Math.min(p.closest, Math.hypot(b.x - d.x, b.z - d.z));
      }
    }

    if (--this.phaseTicks <= 0) {
      if (this.phase === 'countdown') {
        this.phase = 'playing';
        this.phaseTicks = this.roundTicks;
      } else {
        this.finish('undercover', 'time');
      }
    }
  }

  /** Runs the giggle timer and starts a goof when it is due or asked for. */
  private tickle(part: Part, asked: boolean) {
    const b = this.town.bodies[part.entity];
    part.rest = Math.max(0, part.rest - DT);
    if (part.custody) {
      // Clowning about in jail is free, in both senses.
      if (asked && part.rest <= 0 && b.goof <= 0) {
        b.goof = GOOF_SECONDS;
        b.h = Math.PI / 4;
        part.rest = 3;
      }
      return;
    }
    if (this.giggles) part.giggle -= DT;
    const forced = this.giggles > 0 && part.giggle <= 0;
    if (b.goof > 0 || b.daze > 0 || !(forced || (asked && part.rest <= 0))) return;

    this.town.free(part.entity);
    b.goof = GOOF_SECONDS;
    b.sprint = 0;
    b.h = Math.PI / 4; // Straight at the camera, so nobody misses the face.
    part.rest = GOOF_COOLDOWN;
    part.giggle = this.giggles * (0.9 + Math.random() * 0.2);
    const d = this.town.bodies[this.detective.entity];
    const points = forced ? 0 : Math.hypot(b.x - d.x, b.z - d.z) < GOOF_CLOSE ? POINTS.goofClose : POINTS.goof;
    if (!forced) part.goofs++;
    part.bonus += points;
    this.onGoof(part.playerId, b.x, b.z, points);
  }

  /** Leads prisoners along behind the detective, locks them up at the door, and lets them slip if it takes too long. */
  private stepCustody() {
    const { jail } = this.world;
    if (!jail) return;
    const d = this.town.bodies[this.detective.entity];
    const last = this.trail[0];
    if (!last || Math.hypot(d.x - last.x, d.z - last.z) > 0.12) {
      this.trail.unshift({ x: d.x, z: d.z });
      this.trail.length = Math.min(this.trail.length, 140);
    }
    const towed = this.prisoners.filter((p) => p.custody === 'tow').sort((a, b) => a.caughtAt! - b.caughtAt!);
    if (!towed.length) return;

    if (Math.hypot(d.x - jail.door.x, d.z - jail.door.z) < DOOR_RANGE) {
      const taken = this.prisoners.filter((p) => p.custody === 'jail').length;
      towed.forEach((p, i) => {
        const spot = jail.cell[(taken + i) % jail.cell.length];
        Object.assign(this.town.bodies[p.entity], { x: spot.x, z: spot.z, h: Math.PI / 4, moving: false });
        p.custody = 'jail';
        p.queue = [];
        p.lastDir = p.debt = p.rest = 0;
      });
      this.onCustody({ type: 'jailed', players: towed.map((p) => p.playerId), rescuer: null, points: 0, x: jail.door.x, z: jail.door.z });
      return;
    }

    towed.forEach((p, i) => {
      const b = this.town.bodies[p.entity];
      // Find the spot this far back along the detective's footsteps.
      let left = (i + 1) * TOW_GAP;
      let at = { x: d.x, z: d.z };
      for (const f of this.trail) {
        const step = Math.hypot(f.x - at.x, f.z - at.z);
        if (step >= left) {
          at = { x: at.x + ((f.x - at.x) * left) / step, z: at.z + ((f.z - at.z) * left) / step };
          break;
        }
        left -= step;
        at = f;
      }
      const dx = at.x - b.x;
      const dz = at.z - b.z;
      const dist = Math.hypot(dx, dz);
      b.moving = dist > 0.03;
      if (b.moving) {
        const step = Math.min(dist, TOW_SPEED * DT);
        b.x += (dx / dist) * step;
        b.z += (dz / dist) * step;
        b.h = Math.atan2(dz, dx);
      }
      p.slip -= DT;
      if (p.slip <= 0) this.letGo([p], null);
    });
  }

  /** Puts prisoners back among the crowd with a running start. */
  private letGo(list: Part[], rescuer: Part | null) {
    const { jail } = this.world;
    list.forEach((p, i) => {
      const b = this.town.bodies[p.entity];
      if (p.custody === 'jail') {
        const side = (i % 2 ? 1 : -1) * (0.5 + Math.floor(i / 2) * 0.8);
        Object.assign(b, { x: jail!.door.x + side, z: jail!.door.z + 0.3 });
      }
      this.world.collide(b);
      b.goof = 0;
      b.sprint = SPRINT_SECONDS;
      p.custody = p.caughtAt = null;
      p.queue = [];
      p.lastDir = p.debt = 0;
      p.rest = 0;
      p.giggle = Math.max(p.giggle, this.giggles * 0.6);
      if (p.away) this.town.brains[p.entity] = new Brain(0);
    });
    const points = rescuer ? list.length * POINTS.rescue : 0;
    if (rescuer) {
      rescuer.rescues += list.length;
      rescuer.bonus += points;
    }
    const at = this.town.bodies[list[0].entity];
    this.onCustody({ type: 'escape', players: list.map((p) => p.playerId), rescuer: rescuer?.playerId ?? null, points, x: at.x, z: at.z });
  }

  private complete(part: Part, kind: string) {
    if (part.detective) return;
    if (kind === this.world.jail?.kind) {
      const inside = this.prisoners.filter((p) => p.custody === 'jail');
      if (inside.length) this.letGo(inside, part);
      return;
    }
    const i = part.objectives.findIndex((o) => o.kind === kind && !o.done);
    if (i < 0) return;
    part.objectives[i].done = true;
    this.onObjective(part.playerId, i);
  }

  private finish(outcome: RoundOutcome, reason: EndReason) {
    if (this.result) return;
    this.result = { outcome, reason };
    this.phase = 'reveal';
    this.phaseTicks = 0;
  }

  snapshot(): Uint8Array {
    const entities: EntityState[] = [];
    const survivors = this.phase === 'reveal' ? new Set(this.remaining.map((p) => p.entity)) : null;
    const held = new Set(this.prisoners.map((p) => p.entity));
    const party = this.result?.outcome === 'undercover';
    this.town.bodies.forEach((b, id) => {
      if (this.town.gone.has(id) && this.phase !== 'reveal') return;
      let act = visibleAct(this.world, b);
      // The unmasking: survivors dance, the crowd freezes or applauds.
      if (survivors) {
        if (survivors.has(id)) act = Act.Dance;
        else if (this.town.gone.has(id) || held.has(id)) act = Act.Startled;
        else if (id === this.detective.entity) act = party ? Act.Startled : Act.Dance;
        else if (act === Act.Walk || act === Act.Startled || act === Act.Goof || act === Act.Idle) act = id % 3 ? Act.Idle : Act.Cheer;
      }
      entities.push({ id, act, h: b.h, x: b.x, z: b.z });
    });
    return encodeSnapshot({ tick: this.tick, timeLeft: this.phaseTicks * DT, entities });
  }

  /** Used where a viewer must see the clock but not the square. */
  blindSnapshot(): Uint8Array {
    return encodeSnapshot({ tick: this.tick, timeLeft: this.phaseTicks * DT, entities: [] });
  }

  self(playerId: string): SelfState | null {
    const part = this.parts.get(playerId);
    if (!part || part.left || (part.caughtAt !== null && !part.custody) || this.phase === 'reveal') return null;
    const towed = this.prisoners.filter((p) => p.custody === 'tow');
    const slip = part.detective ? Math.min(...towed.map((p) => p.slip), Infinity) : part.custody === 'tow' ? part.slip : Infinity;
    const b = this.town.bodies[part.entity];
    return [part.ack, b.x, b.z, b.h, b.stage, b.slot, b.t, b.armed ? 1 : 0, b.daze, b.goof, b.sprint, this.giggles && !part.detective ? Math.max(0, part.giggle) : -1, part.rest,
      part.custody === 'jail' ? 2 : part.custody === 'tow' ? 1 : 0, Number.isFinite(slip) ? Math.max(0, slip) : 0];
  }

  publicState(nameOf: (id: string) => string = String): PublicRound {
    const prisoners: Prisoner[] = this.prisoners.map((p) => ({ entity: p.entity, name: nameOf(p.playerId), jailed: p.custody === 'jail' }));
    return {
      number: this.number,
      map: this.map,
      prisoners,
      outfit: this.outfit,
      detectiveId: this.detective.playerId,
      detectiveEntity: this.detective.entity,
      guessesLeft: this.guessesLeft,
      undercoverLeft: this.remaining.length,
      cleared: this.cleared,
    };
  }

  /** Everything is out in the open. Only valid once the round is over. */
  reveal(nameOf: (id: string) => string): Reveal {
    const { outcome, reason } = this.result!;
    const cancelled = outcome === 'cancelled';
    const under = this.undercover;
    const awards = this.awards();
    const players: RevealPlayer[] = under.map((p) => {
      const done = p.objectives.filter((o) => o.done).length;
      const survived = p.caughtAt === null && !p.left;
      let points = done * POINTS.objective + p.bonus;
      if (done === p.objectives.length) points += POINTS.allObjectives;
      if (survived && outcome === 'undercover') points += POINTS.survived;
      return {
        id: p.playerId, name: nameOf(p.playerId), role: 'undercover', entity: p.entity,
        fate: p.left ? 'left' : survived ? 'survived' : 'caught',
        caughtAt: p.caughtAt, objectivesDone: done, objectivesTotal: p.objectives.length, goofs: p.goofs,
        points: cancelled || p.left ? 0 : points,
        award: awards.get(p.playerId) ?? null,
      };
    });
    let points = this.catches * POINTS.catch;
    if (outcome === 'detective') points += POINTS.cleanSweep + this.guessesLeft * POINTS.spareGuess;
    const d = this.detective;
    players.push({
      id: d.playerId, name: nameOf(d.playerId), role: 'detective', entity: d.entity, fate: 'detective',
      caughtAt: null, objectivesDone: 0, objectivesTotal: 0, goofs: 0,
      points: cancelled ? 0 : points,
      award: awards.get(d.playerId) ?? null,
    });
    return { roundNumber: this.number, outcome, reason, players };
  }

  private awards() {
    const out = new Map<string, { title: string; detail: string }>();
    if (this.result!.outcome === 'cancelled') return out;
    const give = (p: Part | undefined, title: string, detail: string) => {
      if (p && !out.has(p.playerId)) out.set(p.playerId, { title, detail });
    };
    const under = this.undercover.filter((p) => !p.left);
    const survivors = under.filter((p) => p.caughtAt === null);
    const caught = under.filter((p) => p.caughtAt !== null).sort((a, b) => a.caughtAt! - b.caughtAt!);
    const doneCount = (p: Part) => p.objectives.filter((o) => o.done).length;

    const nerves = [...survivors].sort((a, b) => a.closest - b.closest)[0];
    if (nerves && nerves.closest < TAG_RANGE) give(nerves, 'Nerves of steel', `The detective came within ${nerves.closest.toFixed(1)} m and walked on by.`);
    const clown = [...under].sort((a, b) => b.goofs - a.goofs)[0];
    if (clown && clown.goofs >= 3) give(clown, 'Class clown', `Goofed off ${clown.goofs} times on purpose.`);
    const hero = [...under].sort((a, b) => b.rescues - a.rescues)[0];
    if (hero?.rescues) give(hero, 'Jailbreaker', `Let ${hero.rescues} ${hero.rescues === 1 ? 'friend' : 'friends'} out of ${this.world.jail!.name}.`);
    const regular = [...under].sort((a, b) => b.timesCaught - a.timesCaught)[0];
    if (regular?.timesCaught > 1) give(regular, 'Repeat offender', `Caught ${regular.timesCaught} times in one round.`);
    for (const p of under) if (doneCount(p) === p.objectives.length) give(p, 'Method actor', 'Finished every errand on the list.');
    if (caught.length > 1 || (caught.length && survivors.length)) give(caught[0], 'First to crack', `Cover blown after ${Math.round(caught[0].caughtAt!)} seconds.`);
    const total = Math.max(1, this.tick);
    const statue = [...under].sort((a, b) => b.idleTicks - a.idleTicks)[0];
    if (statue && statue.idleTicks / total > 0.75) give(statue, 'Part of the furniture', `Stayed put for ${Math.round((statue.idleTicks / total) * 100)}% of the round.`);
    for (const p of under) if (doneCount(p) === 0) give(p, 'On a day off', 'Did not run a single errand.');
    const last = caught[caught.length - 1];
    if (last) give(last, 'So close', `Held out for ${Math.round(last.caughtAt!)} seconds.`);
    for (const p of survivors) give(p, 'Nobody in particular', 'Never seen, never suspected.');

    if (this.result!.reason === 'no-guesses') give(this.detective, 'Public nuisance', `Accused ${this.wrongGuesses} innocent people.`);
    else if (this.catches && !this.wrongGuesses) give(this.detective, 'Eagle eye', 'Not one wrong accusation.');
    else if (this.result!.outcome === 'detective') give(this.detective, 'Case closed', 'Caught every last one of them.');
    else if (!this.catches) give(this.detective, 'Lovely day for a stroll', 'Did not catch a single soul.');
    else give(this.detective, 'Partial credit', `${this.catches} caught, ${survivors.length} still at large.`);
    return out;
  }
}
