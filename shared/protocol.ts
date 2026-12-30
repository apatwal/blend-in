import type { GameMode, SettingLimits, Settings } from './constants';
import type { Kind } from './map';
import type { MapId } from './maps';

export type Phase = 'lobby' | 'countdown' | 'playing' | 'reveal';
export type Role = 'detective' | 'undercover' | 'assassin' | 'spectator';
/** What somebody on their own can start: hiding from the computer, looking for it, or just walking about. */
export type PracticeRole = 'undercover' | 'detective' | 'explore';

/** What everyone in the room may know about a player. Must never hint at who controls which character. */
export interface PublicPlayer {
  id: string;
  name: string;
  connected: boolean;
  ready: boolean;
  score: number;
  /** Rounds spent as detective. */
  detectiveCount: number;
  status: 'lobby' | 'undercover' | 'detective' | 'assassin' | 'towed' | 'jailed' | 'spectating';
}

/** Somebody the detective has caught. Their name is out until they get away. */
export interface Prisoner {
  entity: number;
  name: string;
  jailed: boolean;
}

export interface PublicRound {
  number: number;
  /** Somebody trying the game out by themselves. Points do not count. */
  practice: boolean;
  /** Everybody played by the computer. Which characters those are is not known, except for detectives. */
  computers: { id: string; name: string; status: PublicPlayer['status'] }[];
  map: MapId;
  outfit: number;
  /** Detectives are always in plain sight, so their characters are no secret. */
  detectives: { id: string; entity: number; guessLimit: number; guessesLeft: number }[];
  /** Unspent guesses for the whole detective team. */
  guessesLeft: number;
  undercoverLeft: number;
  /** Characters proven to be NPCs by a wrong guess. */
  cleared: number[];
  prisoners: Prisoner[];
}

export interface RoomState {
  code: string;
  mode: GameMode;
  phase: Phase;
  hostId: string;
  settings: Settings;
  limits: SettingLimits;
  minPlayers: number;
  players: PublicPlayer[];
  round: PublicRound | null;
}

export interface Objective {
  kind: Kind;
  done: boolean;
}

/** Sent only to the player it describes. */
export interface PrivateRole {
  role: Role;
  /** The character this player controls. */
  entity: number | null;
  objectives: Objective[];
  /** For undercover players: the characters of the others. A detective is never sent any. */
  friends: number[];
}

export type RoundOutcome = 'detective' | 'undercover' | 'assassin' | 'cancelled';
export type EndReason = 'all-caught' | 'time' | 'no-guesses' | 'detective-left' | 'undercover-left' | 'assassin-time';

export interface RevealPlayer {
  id: string;
  name: string;
  role: Exclude<Role, 'spectator'>;
  entity: number;
  fate: 'survived' | 'caught' | 'left' | 'detective';
  /** Seconds into the round. */
  caughtAt: number | null;
  objectivesDone: number;
  objectivesTotal: number;
  goofs: number;
  points: number;
  award: { title: string; detail: string } | null;
  assassin?: { eliminations: number; misses: number; deaths: number };
}

export interface Reveal {
  roundNumber: number;
  outcome: RoundOutcome;
  reason: EndReason;
  players: RevealPlayer[];
}

/** Private motion state of the receiver's own character, used to correct client prediction. */
export type SelfState = [
  ack: number, x: number, z: number, h: number,
  stage: number, slot: number, t: number, armed: 0 | 1, daze: number, goof: number, sprint: number,
  /** Seconds until the giggles win (-1: never), and until goofing off is possible again. For detectives: until the next vent is. */
  giggle: number, rest: number,
  /** 0 free, 1 being led to jail, 2 in jail. */
  custody: 0 | 1 | 2,
  /** Seconds until prisoners slip away: the receiver, or for a detective whoever is next to go. */
  slip: number,
  stamina: number, winded: 0 | 1,
  /** For detectives: seconds until loitering opens the jail, or -1 while nobody is loitering. */
  camp: number,
  /** The vent being crawled to. */
  exit: number,
  /** Seconds until an Assassin player respawns. */
  respawn?: number,
  /** The Assassin player's own score for this round. */
  score?: number,
  /** Seconds until the Assassin player can shoot again. */
  shotWait?: number,
  /** Whoever the receiver is holding overhead, -1 for nobody, or -2 while their arms are still tired. */
  hands?: number,
];

export interface ShotFeedback {
  volume: number;
  result?: 'elimination' | 'miss' | 'npc-hit' | 'down';
  /** The last known position of a shooter who hit an NPC, sent to nearby rivals. */
  alert?: { x: number; z: number };
}

/** What was pressed along with a direction. */
export const Press = { None: 0, Interact: 1, Goof: 2, /** Picks somebody up, or puts them down again. */ Grab: 3 } as const;
export type Press = (typeof Press)[keyof typeof Press];
/** Added to a press while the run key is held. */
export const RUN = 4;
/** Added once for every bit of force behind a throw, up to this many times. The direction that comes along is where to. */
export const THROW = 8;
export const FULL_FORCE = 7;

export type Escape = 'rescued' | 'slipped' | 'camped';

export type GameEvent =
  | { type: 'tag'; entity: number; hit: false; by: string }
  | { type: 'tag'; entity: number; hit: true; by: string; name: string }
  /** Somebody is goofing off right here. Says where, never who. */
  | { type: 'goof'; x: number; z: number }
  /** A detective climbs into one vent, and is about to come out of another. */
  | { type: 'vent'; from: number; to: number }
  | { type: 'jailed'; names: string[] }
  /** Prisoners are on the loose: let out by a friend, by dawdling on the way, or because detectives loitered at the jail. */
  | { type: 'escape'; names: string[]; how: Escape; x: number; z: number }
  | { type: 'notice'; text: string };

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export interface Seat {
  code: string;
  token: string;
  playerId: string;
}

export interface ClientToServer {
  create: (p: { name: string; mode?: GameMode }, cb: (r: Result<Seat>) => void) => void;
  join: (p: { name: string; code: string }, cb: (r: Result<Seat>) => void) => void;
  /** `takeover` lets a reloaded tab replace a connection the server still thinks is alive. */
  resume: (p: { code: string; token: string; takeover: boolean }, cb: (r: Result<Seat>) => void) => void;
  leave: () => void;
  ready: (ready: boolean) => void;
  settings: (s: Partial<Settings>) => void;
  start: (cb: (r: Result) => void) => void;
  /** Starts a round for somebody who is alone in their room, in the way they want to. */
  practice: (as: PracticeRole, cb: (r: Result) => void) => void;
  toLobby: () => void;
  kick: (playerId: string) => void;
  /** One message per simulation step: sequence number, direction 0..HEADINGS (0 is standing still), what else was pressed. */
  input: (seq: number, dir: number, press: number) => void;
  tag: (entity: number, cb: (r: Result) => void) => void;
  shoot: (yaw: number, pitch: number, cb: (r: Result) => void) => void;
  /** For detectives standing at a vent: crawls to another one. */
  vent: (to: number, cb: (r: Result) => void) => void;
}

export interface ServerToClient {
  room: (s: RoomState) => void;
  role: (r: PrivateRole) => void;
  snap: (data: ArrayBuffer | Uint8Array, self: SelfState | null) => void;
  event: (e: GameEvent) => void;
  shot: (feedback: ShotFeedback) => void;
  objective: (index: number) => void;
  /** You goofed off: the points it earned, 0 if the giggles got you. */
  goofed: (points: number) => void;
  /** You let people out of jail. */
  rescued: (points: number) => void;
  reveal: (r: Reveal | null) => void;
  /** The seat is gone: replaced by another tab, removed by the host, or expired. */
  closed: (reason: string) => void;
}
