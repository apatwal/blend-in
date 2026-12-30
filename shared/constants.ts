import type { MapId } from './maps';

/** Simulation rate. Client prediction and the server both step at exactly this rate. */
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
/** A snapshot is broadcast every N ticks (15 per second). */
export const SNAPSHOT_EVERY = 2;
/** Remote characters are drawn slightly behind the server so their motion can be interpolated. */
export const VIEW_DELAY_MS = 130;

/** Directions a character can walk in. Fine enough to follow a camera, coarse enough to fit in a byte. */
export const HEADINGS = 128;

export const BODY_RADIUS = 0.35;
export const WALK_SPEED = 2.6;
export const DETECTIVE_SPEED = 3.3;

export const INTERACT_RANGE = 1.7;
export const TAG_RANGE = 3;
/** Extra range the server allows, to be fair to players aiming at a slightly old picture. */
export const TAG_LENIENCY = 0.8;
export const TAG_COOLDOWN = 1;

/** Detectives get about through vents: from this near, in this many seconds, and then not again for this many. */
export const VENT_RANGE = 1.4;
export const VENT_SECONDS = 1.2;
export const VENT_COOLDOWN = 5;

/** Goofing off: seconds of clowning, then of running away, then until it can be done again. */
export const GOOF_SECONDS = 1.5;
export const SPRINT_SECONDS = 2.4;
/** The standard sprint speed. Undercover players and their lookalike NPCs run faster. */
export const RUN_SPEED = 4.9;
export const UNDERCOVER_RUN_SPEED = RUN_SPEED * 1.3;
/** Seconds of running in a full sprint bar, and seconds to fill an empty one. */
export const STAMINA = 3;
export const RECHARGE_SECONDS = 12;
/** Once empty, the bar has to refill this far before running is possible again. */
export const SECOND_WIND = 0.3;
export const GOOF_COOLDOWN = 15;
/** Goofing off this close to the detective is worth more. */
export const GOOF_CLOSE = 7;

/** Picking people up: from this near, at this share of walking pace, for this many seconds at most, and then not again for this many. */
export const LIFT_RANGE = 1.5;
export const CARRY_PACE = 0.75;
export const CARRY_SECONDS = 10;
export const LIFT_COOLDOWN = 2.5;
/** How far off the floor somebody being carried is. */
export const CARRY_HEIGHT = 1.3;
/** Metres per second, forwards and upwards, of the feeblest throw and of the best one. */
export const THROW_SPEED: [number, number] = [3.5, 9.5];
export const THROW_RISE: [number, number] = [2.2, 4.2];
export const GRAVITY = 15;
/** Seconds spent flat on the floor afterwards. */
export const DOWN_SECONDS = 1.4;

export const COUNTDOWN_SECONDS = 8;
export const OBJECTIVES_PER_PLAYER = 4;

export const MIN_PLAYERS = 3;
/** Computer players hiding in the crowd when somebody plays alone: from them as the detective, or along with them. */
export const COMPUTER_HIDERS = 3;
export const COMPUTER_FRIENDS = 2;
/** Seconds, on average, before a computer player who could goof off does. */
export const COMPUTER_GOOF_EVERY = 20;
/** And before one gets on with its errands. */
export const COMPUTER_ERRAND_EVERY = 15;
export const MAX_PLAYERS = 11;
export const NAME_MAX = 14;
export const CODE_LENGTH = 6;
/** No 0/O, 1/I/L: codes get read aloud. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Caught players slip away again if the detective takes longer than this to lock them up. */
export const TOW_SECONDS = 25;
/** How near the jail door counts as delivered. */
export const DOOR_RANGE = 1.9;
/** How near the jail door counts as hanging about. */
export const CAMP_RANGE = 15;
/** Share of the giggles that finishing an errand takes away. */
export const ERRAND_CALM = 0.5;

export type GameMode = 'blend-in' | 'assassin';
export const ASSASSIN_RESPAWN = 5;
export const ASSASSIN_SHOT_COOLDOWN = 1;
export const ASSASSIN_NPC_HIT_COOLDOWN = 3;
export const ASSASSIN_POINTS = { elimination: 100, miss: -25 };
export const ASSASSIN_EYE_HEIGHT = 1.42;

export interface Settings {
  map: MapId;
  duration: number;
  npcCount: number;
  guesses: number;
  /** Seconds an undercover player can go without goofing off before it happens by itself. 0 turns it off. */
  giggles: number;
  /** How many of the players are detectives. At least one player always stays undercover. */
  detectives: number;
  /** Seconds detectives may hang around an occupied jail before everybody is let out. 0 turns it off. */
  camping: number;
  /** Finishing an errand makes the giggles subside. */
  calm: boolean;
  /** Everybody can run for a while on a bar that refills. NPCs run now and then too. */
  sprint: boolean;
  /** Everybody gets a little map with the detectives on it. */
  minimap: boolean;
  /** Everybody except NPCs can pick others up and throw them. */
  throwing: boolean;
  /** The computer plays the detectives, so that everybody can hide. */
  computer: boolean;
}
export type NumberSetting = 'duration' | 'npcCount' | 'guesses' | 'giggles' | 'detectives' | 'camping';
export type SwitchSetting = 'calm' | 'sprint' | 'minimap' | 'throwing' | 'computer';
export const DEFAULT_SETTINGS: Settings = {
  map: 'square', duration: 180, npcCount: 50, guesses: 5, giggles: 45, detectives: 1, camping: 30, calm: true, sprint: true, minimap: true, throwing: true, computer: false,
};
export const SWITCHES: SwitchSetting[] = ['calm', 'sprint', 'minimap', 'throwing', 'computer'];
export type SettingLimits = Record<NumberSetting, { min: number; max: number; step: number }>;
export const SETTING_LIMITS: SettingLimits = {
  duration: { min: 60, max: 600, step: 30 },
  npcCount: { min: 10, max: 100, step: 5 },
  guesses: { min: 1, max: 10, step: 1 },
  giggles: { min: 0, max: 90, step: 15 },
  detectives: { min: 1, max: 4, step: 1 },
  camping: { min: 0, max: 60, step: 15 },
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

/** How many detectives there will really be with this many players. */
export const detectivesFor = (wanted: number, players: number) => Math.max(1, Math.min(wanted, players - 1));

export const DETECTIVE_TEAM_GUESS_MULTIPLIER = 1.75;

export function detectiveGuessBudget(base: number, detectives: number): number {
  if (!detectives) return 0;
  return detectives === 1 ? base : Math.ceil(base * DETECTIVE_TEAM_GUESS_MULTIPLIER);
}

/** Everyone in town wears the same outfit; the outfit changes every round. */
export const OUTFIT_COUNT = 6;
