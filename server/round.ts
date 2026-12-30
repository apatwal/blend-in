import {
  CAMP_RANGE, COMPUTER_ERRAND_EVERY, COMPUTER_GOOF_EVERY, COUNTDOWN_SECONDS, detectiveGuessBudget, DETECTIVE_SPEED, DOOR_RANGE, DT, GOOF_CLOSE, GOOF_SECONDS, SPRINT_SECONDS, OUTFIT_COUNT, POINTS,
  TAG_COOLDOWN, TAG_LENIENCY, TAG_RANGE, TOW_SECONDS, UNDERCOVER_RUN_SPEED, VENT_COOLDOWN, VENT_RANGE, VENT_SECONDS, type Settings,
} from '../shared/constants';
import { Act, type Kind } from '../shared/map';
import { worldOf, type MapId } from '../shared/maps';
import { FULL_FORCE, Press, RUN, THROW, type EndReason, type Escape, type Objective, type Prisoner, type PublicPlayer, type PublicRound, type Reveal, type RevealPlayer, type RoundOutcome, type SelfState } from '../shared/protocol';
import { crawl, makeBody, Stage, visibleAct } from '../shared/sim';
import { encodeSnapshot, type EntityState } from '../shared/snapshot';
import { Brain, Town } from '../shared/town';
import type { World } from '../shared/world';
import { Sleuth } from './sleuth';
import { assignErrands, finishErrand, tickGoof } from './disguise';

interface Command {
  seq: number;
  dir: number;
  press: number;
  run: boolean;
  /** How hard to throw, 0..1. */
  force: number;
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
  lastRun: boolean;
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
  /** Whoever is caught is led to jail, and stays there until somebody lets them out. */
  custody: null | 'tow' | 'jail';
  /** Seconds until they slip away from the detective. */
  slip: number;
  timesCaught: number;
  rescues: number;
  /** Not connected at the moment. */
  away: boolean;
  /** Played by the server. Undercover, it walks like the crowd, but does errands, goofs off and helps friends like a person. */
  computer: boolean;
  /** Seconds until a computer player thinks of whoever is in jail. */
  conscience: number;
  /** Who is leading them to jail. */
  captor: Part | null;

  // Detectives only.
  /** The mind of one played by the server. */
  sleuth: Sleuth | null;
  /** Seconds until they can tag again. */
  cooldown: number;
  catches: number;
  guessLimit: number;
  wrongGuesses: number;
  /** Where they have been lately, newest first. Prisoners walk in those footsteps. */
  trail: { x: number; z: number }[];
}

const MAX_QUEUE = 6;
const MAX_DEBT = 4;
/** Ticks a character keeps walking when nothing arrives at all. */
const MAX_SILENCE = 8;
/** Prisoners follow in a line this far apart, and hurry to catch up at this speed. */
const TOW_GAP = 0.95;
const TOW_SPEED = 7;
const guessesFor = (d: Part) => d.guessLimit - d.wrongGuesses;

function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** The rules and simulation of a single round. Knows nothing about sockets. */
export class Round {
  readonly mode = 'blend-in';
  phase: 'countdown' | 'playing' | 'reveal' = 'countdown';
  readonly world: World;
  readonly town: Town;
  private readonly map: MapId;
  readonly parts = new Map<string, Part>();
  readonly detectives: Part[];
  readonly outfit = Math.floor(Math.random() * OUTFIT_COUNT);
  readonly cleared: number[] = [];
  tick = 0;
  result: { outcome: RoundOutcome; reason: EndReason } | null = null;
  /** Called when a player finishes an objective. */
  onObjective: (playerId: string, index: number) => void = () => {};

  /** Called when somebody goofs off, by choice (for points) or because they could not hold it in. */
  onGoof: (playerId: string, x: number, z: number, points: number) => void = () => {};

  /** Called when prisoners are locked up or get away. `rescuer` is only for telling them privately. */
  onCustody: (e: { type: 'jailed' | 'escape'; how: Escape | null; players: string[]; rescuer: string | null; points: number; x: number; z: number }) => void = () => {};
  /** Called when a detective takes to the vents. */
  onVent: (from: number, to: number) => void = () => {};
  /** Called for every accusation. */
  onTag: (e: { by: string; entity: number; caught: Part | null }) => void = () => {};
  private phaseTicks: number;
  private readonly roundTicks: number;
  private readonly giggles: number;
  private readonly settings: Settings;
  /** Seconds detectives have been hanging around the jail between them. */
  private loiter = 0;

  constructor(readonly number: number, settings: Settings, detectiveIds: string[], undercoverIds: string[], countdown = COUNTDOWN_SECONDS, readonly practice = false) {
    this.settings = { ...settings };
    this.giggles = settings.giggles;
    this.phaseTicks = Math.round(countdown / DT);
    this.roundTicks = Math.round(settings.duration / DT);
    this.map = settings.map;
    this.world = worldOf(settings.map);
    const crowd = settings.npcCount + undercoverIds.length;
    this.town = new Town(this.world, crowd, settings.sprint);
    for (const body of this.town.bodies) body.runSpeed = UNDERCOVER_RUN_SPEED;

    // Which characters are people is drawn afresh each round, so ids carry no information.
    const entities = shuffle([...Array(crowd).keys()]);
    for (const playerId of undercoverIds) this.addPart(playerId, entities.pop()!, false);

    this.detectives = detectiveIds.map((id, i) => {
      // Side by side: 0, +1.2, -1.2, +2.4…
      const side = Math.ceil(i / 2) * (i % 2 ? 1.2 : -1.2);
      const body = makeBody(this.world.start.x + side, this.world.start.z, -Math.PI / 2, DETECTIVE_SPEED);
      this.world.collide(body);
      this.town.bodies.push(body);
      return this.addPart(id, crowd + i, true);
    });
    this.distributeGuesses(detectiveGuessBudget(settings.guesses, this.detectives.length), this.detectives);
  }

  private distributeGuesses(total: number, detectives: Part[]) {
    if (!detectives.length) return;
    const share = Math.floor(total / detectives.length);
    const extra = total % detectives.length;
    detectives.forEach((d, i) => { d.guessLimit += share + Number(i < extra); });
  }

  private addPart(playerId: string, entity: number, detective: boolean): Part {
    const part: Part = {
      playerId, entity, detective, left: false, caughtAt: null,
      objectives: detective ? [] : assignErrands(this.world),
      queue: [], debt: 0, silent: 0, lastDir: 0, lastRun: false, ack: 0, idleTicks: 0, closest: Infinity,
      // Staggered, so the first wave does not all crack up together.
      giggle: this.giggles * (0.6 + Math.random() * 0.5), rest: 0, goofs: 0, bonus: 0,
      custody: null, slip: 0, timesCaught: 0, rescues: 0, away: false, computer: false, conscience: 0, captor: null,
      sleuth: null, cooldown: 0, catches: 0, guessLimit: 0, wrongGuesses: 0, trail: [],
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
  /** Detectives still on the case. */
  private get onDuty(): Part[] {
    return this.detectives.filter((d) => !d.left);
  }
  get guessesLeft(): number {
    return this.onDuty.reduce((total, d) => total + guessesFor(d), 0);
  }
  private get catches(): number {
    return this.detectives.reduce((n, d) => n + d.catches, 0);
  }
  private distanceToDetective(b: { x: number; z: number }): number {
    return Math.min(...this.onDuty.map((d) => Math.hypot(b.x - this.town.bodies[d.entity].x, b.z - this.town.bodies[d.entity].z)), Infinity);
  }
  get elapsed(): number {
    return this.phase === 'countdown' ? 0 : (this.roundTicks - this.phaseTicks) * DT;
  }

  input(playerId: string, seq: number, dir: number, keys: number) {
    const part = this.parts.get(playerId);
    if (!part || part.left || this.phase === 'reveal') return;
    if (seq <= part.ack || (part.queue.length && seq <= part.queue[part.queue.length - 1].seq)) return;
    part.silent = 0;
    const press = keys & 3;
    const run = (keys & RUN) !== 0;
    const force = Math.floor(keys / THROW) / FULL_FORCE;
    if (part.debt > 0 && !press && !force && !part.queue.length) {
      // Its tick has already been simulated, but the direction still counts from here on.
      part.debt--;
      part.ack = seq;
      part.lastDir = dir;
      part.lastRun = run;
      return;
    }
    part.queue.push({ seq, dir, press, run, force });
    // One command is consumed per tick, so flooding cannot make anybody faster.
    while (part.queue.length > MAX_QUEUE) {
      const dropped = part.queue.shift()!;
      if (dropped.press) part.queue[0].press ||= dropped.press;
      if (dropped.force) part.queue[0].force ||= dropped.force;
    }
  }

  private get prisoners(): Part[] {
    return this.undercover.filter((p) => !p.left && p.custody);
  }

  /** A detective accuses a character. Returns an error message if the attempt does not count. */
  tag(playerId: string, entity: number): { error: string } | { hit: boolean; caught: Part | null } {
    if (this.phase !== 'playing') return { error: 'The round is not running.' };
    const by = this.onDuty.find((d) => d.playerId === playerId);
    if (!by) return { error: 'Only a detective can do that.' };
    if (!guessesFor(by)) return { error: 'You’re out of guesses.' };
    if (by.cooldown > 0) return { error: 'Catch your breath first.' };
    const body = this.town.bodies[entity];
    if (!Number.isInteger(entity) || !body || this.detectives.some((d) => d.entity === entity) || this.town.gone.has(entity)) return { error: 'Nobody there.' };
    if (this.prisoners.some((p) => p.entity === entity)) return { error: 'Already caught.' };
    if (this.cleared.includes(entity)) return { error: 'Already proven innocent.' };
    const me = this.town.bodies[by.entity];
    if (me.stage === Stage.Vent) return { error: 'Climb out first.' };
    if (this.world.gap(me, body) > TAG_RANGE + TAG_LENIENCY) return { error: 'Too far away. Get closer.' };
    // Lenient around corners too, for the same reason.
    if (!this.world.sees(me.x, me.z, body.x, body.z, TAG_LENIENCY / 2)) return { error: 'There’s a wall in the way.' };

    by.cooldown = TAG_COOLDOWN;
    const caught = this.remaining.find((p) => p.entity === entity) ?? null;
    if (caught) {
      caught.caughtAt = this.elapsed;
      caught.queue = [];
      by.catches++;
      caught.timesCaught++;
      this.town.free(entity);
      caught.custody = 'tow';
      caught.captor = by;
      caught.slip = TOW_SECONDS;
      body.goof = body.sprint = 0;
      // Somebody who has lost their connection is led away like anybody else.
      this.town.brains[entity] = null;
      if (!this.remaining.length) this.finish('detective', 'all-caught');
      this.onTag({ by: playerId, entity, caught });
      return { hit: true, caught };
    }
    by.wrongGuesses++;
    this.cleared.push(entity);
    this.town.free(entity);
    body.daze = 2.2;
    if (this.guessesLeft <= 0) this.finish('undercover', 'no-guesses');
    this.onTag({ by: playerId, entity, caught: null });
    return { hit: false, caught: null };
  }

  /** Sends a detective from the vent they are standing at to another one. */
  vent(playerId: string, to: number): { error: string } | { ok: true } {
    if (this.phase !== 'playing') return { error: 'The round is not running.' };
    const part = this.onDuty.find((d) => d.playerId === playerId);
    if (!part) return { error: 'Only detectives fit in there.' };
    const b = this.town.bodies[part.entity];
    const { vents } = this.world;
    // As lenient as with tagging: the player sees a slightly newer position than this one.
    const from = vents.findIndex((v) => Math.hypot(v.x - b.x, v.z - b.z) < VENT_RANGE + TAG_LENIENCY);
    if (from < 0 || b.stage !== Stage.Free) return { error: 'There’s no vent here.' };
    if (!Number.isInteger(to) || !vents[to] || to === from) return { error: 'That vent goes nowhere.' };
    if (b.carrying >= 0 || this.prisoners.some((p) => p.custody === 'tow' && p.captor === part)) return { error: 'No room in there for two.' };
    if (part.rest > 0) return { error: 'Dust yourself off first.' };
    part.rest = VENT_SECONDS + VENT_COOLDOWN;
    crawl(b, to);
    this.onVent(from, to);
    return { ok: true };
  }

  /** The characters of everybody hiding along with this player. Detectives have no business knowing. */
  friendsOf(part: Part): number[] {
    return part.detective ? [] : this.undercover.filter((p) => p !== part && !p.left).map((p) => p.entity);
  }

  /** Hands a character to the server for the whole round. */
  computerise(playerId: string) {
    const part = this.parts.get(playerId)!;
    part.computer = true;
    if (part.detective) part.sleuth = new Sleuth(this.world);
    else this.autopilot(playerId);
    this.town.onDone = (entity, kind) => {
      const by = this.undercover.find((p) => p.computer && p.entity === entity);
      if (by && this.phase === 'playing') this.complete(by, kind);
    };
  }

  /** Lets a computer detective do what it would with a mouse and a keyboard. */
  private direct(part: Part, sleuth: Sleuth) {
    const { bodies, gone } = this.town;
    const { dir, run, tag } = sleuth.think({
      me: bodies[part.entity],
      people: () => {
        const known = new Set([...this.detectives, ...this.prisoners].map((p) => p.entity).concat(this.cleared));
        return bodies.flatMap((b, id) => (gone.has(id) || known.has(id) ? [] : [{ id, x: b.x, z: b.z, act: visibleAct(this.world, b) }]));
      },
      towing: this.prisoners.some((p) => p.custody === 'tow' && p.captor === part),
      held: this.prisoners.some((p) => p.custody === 'jail'),
      ready: part.cooldown <= 0 && guessesFor(part) > 0,
      guessesLeft: guessesFor(part),
    });
    this.town.drive(part.entity, dir, false, run);
    if (tag !== null) this.tag(part.playerId, tag);
  }
  private alert(x: number, z: number) {
    for (const d of this.onDuty) d.sleuth?.hear(x, z);
  }

  /** What computer players have in mind: their errands, and letting their friends out once it occurs to them. */
  private stepConscience(part: Part) {
    const brain = this.town.brains[part.entity];
    if (!brain) return;
    if (!brain.wish && Math.random() < DT / COMPUTER_ERRAND_EVERY) brain.wish = part.objectives.find((o) => !o.done)?.kind ?? null;
    if (!this.prisoners.some((p) => p.custody === 'jail')) {
      if (brain.wish === this.world.jail.kind) brain.wish = null;
      part.conscience = 6 + Math.random() * 14;
    } else if ((part.conscience -= DT) <= 0) {
      brain.wish = this.world.jail.kind;
      part.conscience = 15 + Math.random() * 15;
    }
  }

  /** Connection lost: the character carries on by itself so that nobody can tell. */
  autopilot(playerId: string) {
    const part = this.parts.get(playerId);
    if (part) {
      part.away = true;
      this.town.letDown(part.entity);
    }
    if (!part || part.detective || part.caughtAt !== null || this.phase === 'reveal') return;
    this.town.brains[part.entity] = new Brain(0.5 + Math.random() * 2);
  }

  /** Connection is back: hands the character over again. A new page counts inputs from 1. */
  takeControl(playerId: string) {
    const part = this.parts.get(playerId);
    if (!part || part.left) return;
    part.away = false;
    part.queue = [];
    part.debt = part.silent = part.lastDir = part.ack = 0;
    part.lastRun = false;
    if (this.phase !== 'reveal') this.town.brains[part.entity] = null;
  }

  /** The player is not coming back. Their character stays on as a real NPC. */
  abandon(playerId: string) {
    const part = this.parts.get(playerId);
    if (!part || part.left || this.phase === 'reveal') return;
    if (part.detective) {
      part.left = true;
      const onDuty = this.onDuty;
      if (!onDuty.length) {
        this.finish('cancelled', 'detective-left');
        return;
      }
      this.distributeGuesses(guessesFor(part), onDuty);
      part.guessLimit = part.wrongGuesses;
      // The others carry on. Whoever was being led away by this one is in luck.
      this.town.free(part.entity);
      this.town.gone.add(part.entity);
      const loose = this.prisoners.filter((p) => p.captor === part && p.custody === 'tow');
      if (loose.length) this.letGo(loose, 'slipped');
      return;
    }
    if (part.caughtAt !== null) {
      // Nobody is left to break out, so the empty body goes too.
      this.town.gone.add(part.entity);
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
    for (const d of this.detectives) {
      d.cooldown = Math.max(0, d.cooldown - DT);
      d.rest = Math.max(0, d.rest - DT);
    }

    for (const part of this.parts.values()) {
      if (part.sleuth) {
        if (this.phase === 'playing') this.direct(part, part.sleuth);
        continue;
      }
      if (part.computer && part.caughtAt === null && this.phase === 'playing') {
        this.tickle(part, Math.random() < DT / COMPUTER_GOOF_EVERY);
        this.stepConscience(part);
      }
      if (part.left || (part.caughtAt !== null && part.custody !== 'jail') || town.brains[part.entity]) continue;
      // The detective waits, blindfolded, while the others get into character.
      if (part.detective && this.phase === 'countdown') {
        if (part.queue.length) part.ack = part.queue[part.queue.length - 1].seq;
        part.queue = [];
        continue;
      }
      // Idle input that piled up behind a network hiccup would only add lag from here on.
      while (part.queue.length > 2 && !part.queue[0].dir && !part.queue[0].press && !part.queue[0].force && !part.queue[1].dir) part.queue.shift();
      const cmd = part.queue.shift();
      if (cmd) {
        part.ack = cmd.seq;
        part.lastDir = cmd.dir;
        part.lastRun = cmd.run;
      } else if (part.lastDir && part.silent < MAX_SILENCE) {
        part.debt = Math.min(part.debt + 1, MAX_DEBT);
      } else {
        part.lastDir = 0;
        part.debt = 0;
      }
      part.silent++;
      if (this.phase === 'playing' && !part.detective) this.tickle(part, cmd?.press === Press.Goof);
      const done = town.drive(part.entity, part.lastDir, !part.detective && cmd?.press === Press.Interact, part.lastRun);
      if (done) this.complete(part, done);
      if (cmd && this.phase === 'playing') this.handle(part, cmd);
      if (!town.bodies[part.entity].moving) part.idleTicks++;
    }
    this.stepCustody();
    town.stepNpcs();
    town.separate();
    town.stepLifted();

    if (this.phase === 'playing') {
      for (const p of this.remaining) p.closest = Math.min(p.closest, this.distanceToDetective(town.bodies[p.entity]));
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

  /** Picks people up, puts them down and throws them. Works on anybody but detectives and prisoners. */
  private handle(part: Part, { press, force }: Command) {
    const { town } = this;
    const b = town.bodies[part.entity];
    if (!this.settings.throwing || part.custody) return;
    if (b.carrying >= 0) {
      if (force) town.toss(part.entity, Math.min(1, force));
      else if (press === Press.Grab) town.letDown(part.entity);
      return;
    }
    if (press !== Press.Grab || b.stage !== Stage.Free || b.arms > 0 || b.daze > 0 || b.goof > 0) return;
    // Leading somebody to jail takes both hands.
    if (this.prisoners.some((p) => p.custody === 'tow' && p.captor === part)) return;
    const hands = new Set([...this.detectives, ...this.prisoners].map((p) => p.entity));
    const who = town.liftable(part.entity, (id) => !hands.has(id));
    if (who !== null) town.lift(part.entity, who);
  }

  /** Runs the giggle timer and starts a goof when it is due or asked for. */
  private tickle(part: Part, asked: boolean) {
    const b = this.town.bodies[part.entity];
    if (part.custody) {
      part.rest = Math.max(0, part.rest - DT);
      // Clowning about in jail is free, in both senses.
      if (asked && part.rest <= 0 && b.goof <= 0) {
        b.goof = GOOF_SECONDS;
        b.h = Math.PI / 4;
        part.rest = 3;
      }
      return;
    }
    if (b.stage >= Stage.Held) {
      // Nobody feels like laughing up there.
      part.rest = Math.max(0, part.rest - DT);
      return;
    }
    const goof = tickGoof(this.town, part, this.giggles, asked);
    if (!goof) return;
    const forced = goof === 'forced';
    b.h = Math.PI / 4; // Straight at the camera, so nobody misses the face.
    const points = forced ? 0 : this.distanceToDetective(b) < GOOF_CLOSE ? POINTS.goofClose : POINTS.goof;
    if (!forced) part.goofs++;
    part.bonus += points;
    this.alert(b.x, b.z);
    this.onGoof(part.playerId, b.x, b.z, points);
  }

  /** Everything to do with prisoners: walking them over, locking them up, and letting them go when detectives loiter. */
  private stepCustody() {
    for (const d of this.onDuty) this.stepTow(d);
    this.stepLoiter();
  }

  /** Camping at the jail door would make rescues impossible, so after a while the door is simply opened. */
  private stepLoiter() {
    const { camping } = this.settings;
    if (!camping) return;
    const inside = this.prisoners.filter((p) => p.custody === 'jail');
    this.loiter = Math.max(0, this.loiter + (inside.length && this.loiterers.length ? DT : -DT));
    if (this.loiter < camping || !inside.length) return;
    this.loiter = 0;
    this.letGo(inside, 'camped');
  }
  /** Detectives near the jail with no business there. Bringing somebody in is business. */
  private get loiterers(): Part[] {
    const door = this.world.jail.door;
    return this.onDuty.filter((d) => {
      const b = this.town.bodies[d.entity];
      return Math.hypot(b.x - door.x, b.z - door.z) < CAMP_RANGE && !this.prisoners.some((p) => p.custody === 'tow' && p.captor === d);
    });
  }

  /** Leads one detective's prisoners along behind them, locks them up at the door, and lets them slip if it takes too long. */
  private stepTow(detective: Part) {
    const { jail } = this.world;
    const { trail } = detective;
    const d = this.town.bodies[detective.entity];
    // Footsteps do not go through vents.
    if (trail[0] && Math.hypot(d.x - trail[0].x, d.z - trail[0].z) > 2) trail.length = 0;
    const last = trail[0];
    if (!last || Math.hypot(d.x - last.x, d.z - last.z) > 0.12) {
      trail.unshift({ x: d.x, z: d.z });
      trail.length = Math.min(trail.length, 140);
    }
    const towed = this.prisoners.filter((p) => p.custody === 'tow' && p.captor === detective).sort((a, b) => a.caughtAt! - b.caughtAt!);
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
      this.onCustody({ type: 'jailed', how: null, players: towed.map((p) => p.playerId), rescuer: null, points: 0, x: jail.door.x, z: jail.door.z });
      return;
    }

    towed.forEach((p, i) => {
      const b = this.town.bodies[p.entity];
      // Find the spot this far back along the detective's footsteps.
      let left = (i + 1) * TOW_GAP;
      let at = { x: d.x, z: d.z };
      for (const f of trail) {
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
      if (p.slip <= 0) this.letGo([p], 'slipped');
    });
  }

  /** Puts prisoners back among the crowd with a running start. */
  private letGo(list: Part[], how: Escape, rescuer: Part | null = null) {
    const { jail } = this.world;
    list.forEach((p, i) => {
      const b = this.town.bodies[p.entity];
      if (p.custody === 'jail') {
        const side = (i % 2 ? 1 : -1) * (0.5 + Math.floor(i / 2) * 0.8);
        Object.assign(b, { x: jail.door.x + side, z: jail.door.z + 0.3 });
      }
      this.world.collide(b);
      b.goof = 0;
      b.sprint = SPRINT_SECONDS;
      p.custody = p.caughtAt = p.captor = null;
      p.queue = [];
      p.lastDir = p.debt = 0;
      p.lastRun = false;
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
    this.alert(at.x, at.z);
    this.onCustody({ type: 'escape', how, players: list.map((p) => p.playerId), rescuer: rescuer?.playerId ?? null, points, x: at.x, z: at.z });
  }

  private complete(part: Part, kind: Kind) {
    if (part.detective) return;
    if (kind === this.world.jail.kind) {
      const inside = this.prisoners.filter((p) => p.custody === 'jail');
      if (inside.length) this.letGo(inside, 'rescued', part);
      return;
    }
    const i = finishErrand(part, kind, this.settings.calm ? this.giggles : 0);
    if (i >= 0) this.onObjective(part.playerId, i);
  }

  private finish(outcome: RoundOutcome, reason: EndReason) {
    if (this.result) return;
    this.result = { outcome, reason };
    this.phase = 'reveal';
    this.phaseTicks = 0;
    this.town.allDown();
  }

  snapshot(): Uint8Array {
    const entities: EntityState[] = [];
    const survivors = this.phase === 'reveal' ? new Set(this.remaining.map((p) => p.entity)) : null;
    const held = new Set(this.prisoners.map((p) => p.entity));
    const detectives = new Set(this.detectives.map((d) => d.entity));
    const party = this.result?.outcome === 'undercover';
    this.town.bodies.forEach((b, id) => {
      if (this.town.gone.has(id) && this.phase !== 'reveal') return;
      let act = visibleAct(this.world, b);
      // The unmasking: survivors dance, the crowd freezes or applauds.
      if (survivors) {
        if (survivors.has(id)) act = Act.Dance;
        else if (detectives.has(id)) act = party ? Act.Startled : Act.Dance;
        else if (this.town.gone.has(id) || held.has(id)) act = Act.Startled;
        else if (act === Act.Walk || act === Act.Run || act === Act.Startled || act === Act.Goof || act === Act.Idle) act = id % 3 ? Act.Idle : Act.Cheer;
      }
      entities.push({ id, act, h: b.h, x: b.x, z: b.z, y: b.y });
    });
    return encodeSnapshot({ tick: this.tick, timeLeft: this.phaseTicks * DT, entities });
  }

  /** Used where a viewer must see the clock but not the square. */
  blindSnapshot(): Uint8Array {
    return encodeSnapshot({ tick: this.tick, timeLeft: this.phaseTicks * DT, entities: [] });
  }

  self(playerId: string): SelfState | null {
    const part = this.parts.get(playerId);
    if (!part || part.left || this.phase === 'reveal') return null;
    const towed = this.prisoners.filter((p) => p.custody === 'tow' && p.captor === part);
    const slip = part.detective ? Math.min(...towed.map((p) => p.slip), Infinity) : part.custody === 'tow' ? part.slip : Infinity;
    const b = this.town.bodies[part.entity];
    const watched = this.settings.camping > 0 && part.detective && this.prisoners.some((p) => p.custody === 'jail') && this.loiterers.includes(part);
    const camp = watched ? Math.max(0, this.settings.camping - this.loiter) : -1;
    return [part.ack, b.x, b.z, b.h, b.stage, b.slot, b.t, b.armed ? 1 : 0, b.daze, b.goof, b.sprint, this.giggles && !part.detective ? Math.max(0, part.giggle) : -1, part.rest,
      part.custody === 'jail' ? 2 : part.custody === 'tow' ? 1 : 0, Number.isFinite(slip) ? Math.max(0, slip) : 0,
      b.stamina, b.winded ? 1 : 0, camp, b.exit, 0, 0, 0, b.carrying >= 0 ? b.carrying : b.arms > 0 ? -2 : -1];
  }

  /** What everybody may know about how somebody is doing. */
  statusOf(part: Part): PublicPlayer['status'] {
    if (part.left) return 'spectating';
    if (part.detective) return 'detective';
    return part.custody === null ? 'undercover' : part.custody === 'tow' ? 'towed' : 'jailed';
  }

  publicState(nameOf: (id: string) => string = String): PublicRound {
    const prisoners: Prisoner[] = this.prisoners.map((p) => ({ entity: p.entity, name: nameOf(p.playerId), jailed: p.custody === 'jail' }));
    return {
      number: this.number,
      practice: this.practice,
      computers: [...this.parts.values()].filter((p) => p.computer).map((p) => ({ id: p.playerId, name: nameOf(p.playerId), status: this.statusOf(p) })),
      map: this.map,
      prisoners,
      outfit: this.outfit,
      detectives: this.detectives.map((d) => ({ id: d.playerId, entity: d.entity, guessLimit: d.guessLimit, guessesLeft: d.left ? 0 : guessesFor(d) })),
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
    for (const d of this.detectives) {
      // Catches are your own; winning is a team effort.
      let points = d.catches * POINTS.catch;
      if (outcome === 'detective') points += POINTS.cleanSweep + this.guessesLeft * POINTS.spareGuess;
      players.push({
        id: d.playerId, name: nameOf(d.playerId), role: 'detective', entity: d.entity, fate: d.left ? 'left' : 'detective',
        caughtAt: null, objectivesDone: 0, objectivesTotal: 0, goofs: 0,
        points: cancelled || d.left ? 0 : points,
        award: awards.get(d.playerId) ?? null,
      });
    }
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
    if (hero?.rescues) give(hero, 'Jailbreaker', `Let ${hero.rescues} ${hero.rescues === 1 ? 'friend' : 'friends'} out of ${this.world.jail.name}.`);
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

    const blunderer = [...this.detectives].sort((a, b) => b.wrongGuesses - a.wrongGuesses)[0];
    if (this.result!.reason === 'no-guesses') give(blunderer, 'Public nuisance', `Accused ${blunderer.wrongGuesses} innocent people.`);
    for (const d of this.onDuty) {
      if (d.catches && !d.wrongGuesses) give(d, 'Eagle eye', 'Not one wrong accusation.');
      else if (!d.catches) give(d, 'Lovely day for a stroll', 'Did not catch a single soul.');
      else if (this.result!.outcome === 'detective') give(d, 'Case closed', this.detectives.length > 1 ? `Made ${d.catches} of the ${this.catches} arrests.` : 'Caught every last one of them.');
      else give(d, 'Partial credit', `${d.catches} caught, ${survivors.length} still at large.`);
    }
    return out;
  }
}
