import type { MapId } from './maps';

/** Simulation rate. Client prediction and the server both step at exactly this rate. */
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
/** A snapshot is broadcast every N ticks (15 per second). */
export const SNAPSHOT_EVERY = 2;

export const BODY_RADIUS = 0.35;
export const WALK_SPEED = 2.6;
export const DETECTIVE_SPEED = 3.3;

export const INTERACT_RANGE = 1.7;
export const TAG_RANGE = 3;
/** Extra range the server allows, to be fair to players aiming at a slightly old picture. */
export const TAG_LENIENCY = 0.8;
export const TAG_COOLDOWN = 1;

/** Goofing off: seconds of clowning, then of running away, then until it can be done again. */
export const GOOF_SECONDS = 1.5;
export const SPRINT_SECONDS = 2.4;
export const SPRINT_FACTOR = 1.9;
export const GOOF_COOLDOWN = 15;
/** Goofing off this close to the detective is worth more. */
export const GOOF_CLOSE = 7;

export const COUNTDOWN_SECONDS = 8;
export const OBJECTIVES_PER_PLAYER = 4;

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 11;
export const NAME_MAX = 14;
export const CODE_LENGTH = 6;
/** No 0/O, 1/I/L: codes get read aloud. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Caught players slip away again if the detective takes longer than this to lock them up. */
export const TOW_SECONDS = 25;
/** How near the jail door counts as delivered. */
export const DOOR_RANGE = 1.9;

export interface Settings {
  map: MapId;
  duration: number;
  npcCount: number;
  guesses: number;
  /** Seconds an undercover player can go without goofing off before it happens by itself. 0 turns it off. */
  giggles: number;
}
export const DEFAULT_SETTINGS: Settings = { map: 'square', duration: 180, npcCount: 50, guesses: 5, giggles: 45 };
export type SettingLimits = Record<Exclude<keyof Settings, 'map'>, { min: number; max: number; step: number }>;
export const SETTING_LIMITS: SettingLimits = {
  duration: { min: 60, max: 600, step: 30 },
  npcCount: { min: 40, max: 60, step: 5 },
  guesses: { min: 1, max: 10, step: 1 },
  giggles: { min: 0, max: 90, step: 15 },
};

export const POINTS = {
  objective: 25,
  allObjectives: 50,
  survived: 100,
  goof: 15,
  goofClose: 30,
  /** For each friend let out of jail. */
  rescue: 40,
  catch: 60,
  cleanSweep: 100,
  spareGuess: 10,
};

/** Everyone in town wears the same outfit; the outfit changes every round. */
export const OUTFIT_COUNT = 6;
