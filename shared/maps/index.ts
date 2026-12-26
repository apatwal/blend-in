import type { World } from '../world';
import { school } from './school';
import { square } from './square';

export const WORLDS = { square, school } as const satisfies Record<string, World>;
export type MapId = keyof typeof WORLDS;
export const MAP_IDS = Object.keys(WORLDS) as MapId[];
export const worldOf = (id: MapId): World => WORLDS[id];
