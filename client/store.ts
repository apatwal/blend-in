import { useSyncExternalStore } from 'react';
import type { PrivateRole, Reveal, RoomState, Seat } from '../shared/protocol';

export interface Toast {
  id: number;
  text: string;
  tone: 'plain' | 'good' | 'bad';
}

export interface AppState {
  link: 'connecting' | 'online' | 'offline';
  /** A saved seat is being reclaimed after a reload or a dropped connection. */
  resuming: boolean;
  seat: Seat | null;
  room: RoomState | null;
  role: PrivateRole;
  reveal: Reveal | null;
  toasts: Toast[];
  /** Shown on the home screen. */
  message: string;
  /** Whole seconds left in the current phase. */
  timeLeft: number;
  respawn: number;
  roundScore: number;
  shotWait: number;
  /** What E would do right now. */
  prompt: { label: string; onList: boolean; rescue: boolean } | null;
  /** 0..1 while the player's own character is busy with something. */
  progress: { value: number; label: string; seated: boolean } | null;
  /** The urge to goof off: whole seconds left (-1: switched off) and until it can be done again. */
  giggle: { left: number; rest: number };
  /** 1 being led to jail, 2 in it. `slip` is the time until prisoners get away. */
  custody: { state: 0 | 1 | 2; slip: number };
  /** Somebody within reach could be picked up, or already is; or somebody else has picked up this player. And how far a throw has been wound up, 0..1. */
  hands: { can: boolean; full: boolean; aloft: boolean; force: number };
  /** The sprint bar, 0..1 in small steps. */
  stamina: { level: number; winded: boolean };
  /** Whole seconds until loitering opens the jail, or -1. */
  camp: number;
  /** The vent the detective is standing at: where it would take them, and what is in the way of that. */
  vent: { to: string; wait: number; towing: boolean } | null;
  /** The character the detective would tag. */
  target: 'none' | 'far' | 'walled' | 'ready';
  muted: boolean;
  /** Moving the mouse looks around, and a click acts. */
  looking: boolean;
  /** Show on-screen controls. */
  touch: boolean;
  /** Which player the end-of-round camera is showing. */
  spotlight: string | null;
  /** Which touch controls this person has used before. Those are not explained again. */
  learned: ReadonlySet<Lesson>;
}
export type Lesson = 'walk' | 'look' | 'mark' | 'zoom';
const LEARNED_KEY = 'blendin.learned';

export const NO_ROLE: PrivateRole = { role: 'spectator', entity: null, objectives: [], friends: [] };

let state: AppState = {
  link: 'connecting', resuming: false, seat: null, room: null, role: NO_ROLE, reveal: null, toasts: [], message: '',
  timeLeft: 0, respawn: 0, roundScore: 0, shotWait: 0, prompt: null, progress: null, giggle: { left: -1, rest: 0 }, custody: { state: 0, slip: 0 }, hands: { can: false, full: false, aloft: false, force: 0 }, stamina: { level: 1, winded: false }, camp: -1, vent: null, target: 'none', muted: false, looking: false, touch: false, spotlight: null,
  learned: new Set((localStorage.getItem(LEARNED_KEY) ?? '').split(' ') as Lesson[]),
};
const listeners = new Set<() => void>();

export const getState = () => state;
export const ownDetective = (s: AppState) => s.room?.round?.detectives.find((d) => d.id === s.seat?.playerId);
export function setState(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

export function learn(lesson: Lesson) {
  if (state.learned.has(lesson)) return;
  const learned = new Set([...state.learned, lesson]);
  localStorage.setItem(LEARNED_KEY, [...learned].join(' ').trim());
  setState({ learned });
}

let nextToast = 1;
export function toast(text: string, tone: Toast['tone'] = 'plain') {
  const id = nextToast++;
  setState({ toasts: [...state.toasts.slice(-3), { id, text, tone }] });
  setTimeout(() => setState({ toasts: state.toasts.filter((t) => t.id !== id) }), 4200);
}
