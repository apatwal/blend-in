import { CAMP_RANGE, DT, TAG_RANGE } from '../shared/constants';
import { Act } from '../shared/map';
import { dirOf, wrap, type Body, type Dir } from '../shared/sim';
import type { Point, World } from '../shared/world';

/** What anybody can tell about a character by looking at it. */
export interface Person extends Point {
  id: number;
  act: Act;
}
/** What a detective knows about the round. Who is who is not part of it. */
export interface Scene {
  me: Body;
  /** Everybody who could still be accused. Only called when it is time for a look around. */
  people: () => Person[];
  /** Leading somebody to jail. */
  towing: boolean;
  /** Somebody is in jail. */
  held: boolean;
  /** Not out of breath from the last accusation. */
  ready: boolean;
  guessesLeft: number;
}

/** Ticks between two looks around, which is also how fast it reacts. */
const LOOK = 5;
/** How far it can make out what somebody is up to, and how near it notices them without facing them. */
const SIGHT = 10;
const NEARBY = 6;
/** Out of sight for this long, and somebody is just another face in the crowd. */
const FORGET = 1;
/** NPCs never stand about, or run, for longer than this without a break. */
const STANDS = 20;
const RUNS = 2.9;
/** Chances per second of following the wrong one while a suspect is this close to somebody else, seen from a distance. */
const MIX_UP = 3;
const CROWDED = 1.3;
/** How sure it has to be to go after somebody, with guesses to spare and with only one left. */
const HUNCH = 0.5;
const SURE = 0.8;

interface Impression extends Point {
  /** When they were last in view. */
  seen: number;
  /** Seconds they have been standing around, and running. */
  still: number;
  ran: number;
  suspicion: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
/** Things that NPCs never do. */
const telling = (act: Act) => act === Act.Goof || act === Act.Carry || act === Act.Haul;

/**
 * A detective played by the computer. It goes by what a person in its shoes could see and hear,
 * is never told who the players are, and loses track of people the way a person would.
 */
export class Sleuth {
  private time = 0;
  private ticks = Math.floor(Math.random() * LOOK);
  private readonly impressions = new Map<number, Impression>();
  private suspect: number | null = null;
  /** Seconds the suspect has been close enough to grab. */
  private reach = 0;
  /** Where something happened. */
  private lead: (Point & { at: number }) | null = null;
  private nextHunch = rand(20, 40);

  private beat: Point | null = null;
  private pause = 0;
  private path: Point[] = [];
  private goal: Point | null = null;
  private replan = 0;
  private stuck = 0;
  private dodge: { dir: Dir; left: number } | null = null;

  constructor(private readonly world: World) {}

  /** A boing, or a jailbreak. Everybody on duty is told where, never who. */
  hear(x: number, z: number) {
    this.lead = { x, z, at: this.time };
  }

  think(scene: Scene): { dir: Dir; run: boolean; tag: number | null } {
    this.time += DT;
    if (this.ticks++ % LOOK === 0) this.look(scene);
    const { me } = scene;
    const suspect = this.suspect === null ? undefined : this.impressions.get(this.suspect);

    this.reach = suspect && this.world.gap(me, suspect) < TAG_RANGE - 0.4 && this.world.sees(me.x, me.z, suspect.x, suspect.z) ? this.reach + DT : 0;
    if (this.reach > 0.3 && scene.ready) {
      const tag = this.suspect!;
      this.reach = 0;
      this.suspect = null;
      this.impressions.delete(tag);
      return { dir: 0, run: false, tag };
    }

    // Somebody already caught comes first, unless the next one is right there.
    if (suspect && !(scene.towing && gap(me, suspect) > 5)) return { ...this.head(me, suspect, gap(me, suspect) > 3), tag: null };
    if (scene.towing) return { ...this.head(me, this.world.jail.door, false), tag: null };
    if (this.lead) return { ...this.head(me, this.lead, gap(me, this.lead) > 5), tag: null };
    return { ...this.patrol(scene), tag: null };
  }

  private inView(me: Body, p: Point): boolean {
    const d = gap(me, p);
    if (d > SIGHT) return false;
    if (d > NEARBY && me.moving && Math.abs(wrap(Math.atan2(p.z - me.z, p.x - me.x) - me.h)) > 1.4) return false;
    return this.world.sees(me.x, me.z, p.x, p.z);
  }

  private look({ me, people, guessesLeft, towing }: Scene) {
    const dt = LOOK * DT;
    const seen = people().filter((p) => this.inView(me, p));
    const noted = seen.map((p) => {
      let i = this.impressions.get(p.id);
      if (!i || this.time - i.seen > FORGET) this.impressions.set(p.id, (i = { x: p.x, z: p.z, seen: 0, still: 0, ran: 0, suspicion: 0 }));
      Object.assign(i, { x: p.x, z: p.z, seen: this.time, still: p.act === Act.Idle ? i.still + dt : 0, ran: p.act === Act.Run ? i.ran + dt : 0 });
      if (telling(p.act)) i.suspicion = 1;
      else if (i.still > STANDS || i.ran > RUNS) i.suspicion = Math.max(i.suspicion, SURE);
      return { p, i };
    });
    // Everybody looks the same, so a suspect in a crowd is easily confused with the next person.
    for (const { p, i } of noted) {
      if (i.suspicion < HUNCH || telling(p.act) || gap(me, p) < 5) continue;
      const other = noted.find((o) => o.p !== p && gap(o.p, p) < CROWDED);
      if (other && Math.random() < 1 - Math.exp(-MIX_UP * dt)) [i.suspicion, other.i.suspicion] = [other.i.suspicion, i.suspicion];
    }

    const last = this.suspect === null ? undefined : this.impressions.get(this.suspect);
    if (last && this.time - last.seen > FORGET) {
      // Gone. The place where they were last seen is all there is to go by.
      this.lead = { x: last.x, z: last.z, at: last.seen };
      this.impressions.delete(this.suspect!);
    }
    if (!last || this.time - last.seen > FORGET) this.suspect = null;

    const enough = guessesLeft > 1 ? HUNCH : SURE;
    const best = noted.reduce<(typeof noted)[number] | null>((a, b) => (b.i.suspicion >= enough && b.i.suspicion > (a?.i.suspicion ?? 0) ? b : a), null);
    if (best && best.i.suspicion > (this.suspect === null ? 0 : (last?.suspicion ?? 0))) this.suspect = best.p.id;
    if (this.suspect !== null) {
      if (best?.i.suspicion === 1) this.lead = null;
      return;
    }
    if (towing) return;

    if (this.lead) {
      const age = this.time - this.lead.at;
      const there = gap(me, this.lead) < 5 && this.world.sees(me.x, me.z, this.lead.x, this.lead.z);
      if (!there && age < 14) return;
      // Too late to see it happen. It was one of these people, or somebody long gone.
      const { x, z } = this.lead;
      if (there && guessesLeft > 1 && Math.random() < 0.65) this.accuse(noted.filter(({ p }) => gap(p, { x, z }) < 1.5 + Math.min(age, 5)).map(({ i }) => i), { x, z });
      this.lead = null;
      return;
    }
    if (this.time > this.nextHunch) {
      this.nextHunch = this.time + rand(25, 50);
      if (guessesLeft > 2) this.accuse(noted.filter(({ p }) => gap(me, p) < 9).map(({ i }) => i), me);
    }
  }

  /** Takes a guess, more likely at those near the place in question. */
  private accuse(among: Impression[], near: Point) {
    const pick = among.map((i) => ({ i, score: Math.random() / (1 + gap(i, near)) })).sort((a, b) => b.score - a.score)[0];
    if (pick) pick.i.suspicion = HUNCH + 0.1;
  }

  /** Strolls from place to place, looking around in between, and keeps away from the jail while somebody is in it. */
  private patrol({ me, held }: Scene): { dir: Dir; run: boolean } {
    const { door } = this.world.jail;
    const allowed = (p: Point) => !held || gap(p, door) > CAMP_RANGE + 2;
    if (this.beat && !allowed(this.beat)) this.beat = null;
    if (this.beat && gap(me, this.beat) < 1) {
      this.beat = null;
      this.pause = rand(0.4, 2);
    }
    // No loitering right in front of it.
    if (this.pause > 0 && allowed(me)) {
      this.pause -= DT;
      return { dir: 0, run: false };
    }
    for (let i = 0; i < 20 && !this.beat; i++) {
      const p = this.world.nav.randomPoint();
      if (allowed(p) && gap(p, me) > 7) this.beat = p;
    }
    return this.head(me, this.beat ?? this.world.start, false);
  }

  private head(me: Body, to: Point, run: boolean): { dir: Dir; run: boolean } {
    if (this.dodge) {
      this.dodge.left -= DT;
      if (this.dodge.left > 0) return { dir: this.dodge.dir, run: false };
      this.dodge = null;
      this.goal = null;
    }
    this.stuck = me.moving ? 0 : this.stuck + DT;
    if (this.stuck > 0.8) {
      this.stuck = 0;
      this.beat = null;
      this.dodge = { dir: dirOf(rand(-Math.PI, Math.PI)), left: rand(0.2, 0.5) };
    }
    this.replan -= DT;
    if (!this.goal || gap(this.goal, to) > 0.8 || (this.replan <= 0 && !this.path.length)) {
      this.goal = { x: to.x, z: to.z };
      this.path = this.world.nav.findPath(me.x, me.z, to.x, to.z);
      this.replan = 0.4;
    }
    while (this.path.length && gap(me, this.path[0]) < 0.3) this.path.shift();
    const next = this.path[0];
    return next ? { dir: dirOf(Math.atan2(next.z - me.z, next.x - me.x)), run } : { dir: 0, run: false };
  }
}
