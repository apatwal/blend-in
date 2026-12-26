import type { Act } from './map';

/**
 * A snapshot is the same bytes for everybody. Each character is seven bytes: id, act,
 * facing, position. Nothing in it differs between an NPC and a player.
 */
export interface EntityState {
  id: number;
  act: Act;
  h: number;
  x: number;
  z: number;
}
export interface Snapshot {
  tick: number;
  /** Seconds left in the current phase. */
  timeLeft: number;
  entities: EntityState[];
}

const HEADER = 7;
const STRIDE = 7;
const TAU = Math.PI * 2;

export function encodeSnapshot(s: Snapshot): Uint8Array {
  const out = new Uint8Array(HEADER + s.entities.length * STRIDE);
  const v = new DataView(out.buffer);
  v.setUint32(0, s.tick);
  v.setUint16(4, Math.max(0, Math.round(s.timeLeft * 10)));
  v.setUint8(6, s.entities.length);
  let o = HEADER;
  for (const e of s.entities) {
    v.setUint8(o, e.id);
    v.setUint8(o + 1, e.act);
    v.setUint8(o + 2, Math.round((((e.h % TAU) + TAU) % TAU) / TAU * 256) & 255);
    v.setInt16(o + 3, Math.round(e.x * 100));
    v.setInt16(o + 5, Math.round(e.z * 100));
    o += STRIDE;
  }
  return out;
}

export function decodeSnapshot(data: ArrayBuffer | Uint8Array): Snapshot {
  const v = data instanceof ArrayBuffer ? new DataView(data) : new DataView(data.buffer, data.byteOffset, data.byteLength);
  const n = v.getUint8(6);
  const entities: EntityState[] = [];
  for (let i = 0, o = HEADER; i < n; i++, o += STRIDE) {
    entities.push({
      id: v.getUint8(o),
      act: v.getUint8(o + 1) as Act,
      h: (v.getUint8(o + 2) / 256) * TAU,
      x: v.getInt16(o + 3) / 100,
      z: v.getInt16(o + 5) / 100,
    });
  }
  return { tick: v.getUint32(0), timeLeft: v.getUint16(4) / 10, entities };
}
