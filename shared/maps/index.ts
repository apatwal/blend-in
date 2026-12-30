import type { World } from '../world';
import { gallery } from './gallery';
import { museum } from './museum';
import { school } from './school';
import { square } from './square';

export const WORLDS = { square, school, museum, gallery } as const satisfies Record<string, World>;
export type MapId = keyof typeof WORLDS;
export const MAP_IDS = Object.keys(WORLDS) as MapId[];
export const worldOf = (id: MapId): World => WORLDS[id];
