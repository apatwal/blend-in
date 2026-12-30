import * as THREE from 'three';
import { CARRY_HEIGHT, DOWN_SECONDS, VENT_SECONDS, WALK_SPEED } from '../../shared/constants';
import { Act } from '../../shared/map';
import type { MapId } from '../../shared/maps';
import type { World } from '../../shared/world';
import type { EntityState } from '../../shared/snapshot';
import { Kit } from './kit';

interface Outfit { coat: string; trim: string; hat: string; band: string; legs: string; shoes: string }
/** One per round, worn by the entire town. */
const OUTFITS: Outfit[] = [
  { coat: '#f0b93a', trim: '#fff3d9', hat: '#e4553a', band: '#fff3d9', legs: '#3f5668', shoes: '#2d2430' },
  { coat: '#3fa08f', trim: '#ffe3a8', hat: '#ffb52e', band: '#2d6b60', legs: '#5a4257', shoes: '#33222f' },
  { coat: '#e4684a', trim: '#ffe9cf', hat: '#3c6f8c', band: '#ffe9cf', legs: '#4a4a63', shoes: '#2a2530' },
  { coat: '#8f79c4', trim: '#fff0d2', hat: '#f2b8c2', band: '#6b4f9c', legs: '#3d4a5e', shoes: '#2b2632' },
  { coat: '#7fae4c', trim: '#fff6d8', hat: '#8a4f34', band: '#ffcf5e', legs: '#5b4a3a', shoes: '#30241f' },
  { coat: '#e98ba0', trim: '#fff4e4', hat: '#2f7f7a', band: '#ffd9df', legs: '#4c4468', shoes: '#2a2433' },
];
const SKIN = '#f1bd92';

interface Look { torso: Kit; head: Kit; arm: Kit; leg: Kit }

/** What everyone wears to school, again one per round. School colours first. */
const HOODIES: Outfit[] = [
  { coat: '#e3b23c', trim: '#fff3d2', hat: '#3a2a22', band: '#26231f', legs: '#2f3338', shoes: '#f3efe2' },
  { coat: '#3a3a40', trim: '#e3b23c', hat: '#6b4329', band: '#e3b23c', legs: '#4a607a', shoes: '#f3efe2' },
  { coat: '#d9604a', trim: '#ffe9d4', hat: '#2c2320', band: '#3f7cac', legs: '#3f536b', shoes: '#f7f2e4' },
  { coat: '#4f8fc0', trim: '#eaf5fa', hat: '#7a4a26', band: '#e3b23c', legs: '#39404a', shoes: '#fff4dc' },
  { coat: '#64a36f', trim: '#f2f7e2', hat: '#33241f', band: '#d9604a', legs: '#51607a', shoes: '#fbf4e2' },
  { coat: '#9a78bd', trim: '#fbeefc', hat: '#4b2f20', band: '#3b8f8a', legs: '#363d4c', shoes: '#f6f0e2' },
];

/** Dressed for an afternoon of culture. */
const GALLERY: Outfit[] = [
  { coat: '#f4f0e6', trim: '#d9503a', hat: '#2b2b3a', band: '#e3b23c', legs: '#3d4a6e', shoes: '#2a2430' },
  { coat: '#3f6f8c', trim: '#f4e6c8', hat: '#d9503a', band: '#7a4a30', legs: '#c9b48c', shoes: '#4a2f25' },
  { coat: '#d98a3c', trim: '#2f5f5a', hat: '#2f5f5a', band: '#f4e6c8', legs: '#4a4258', shoes: '#2d2430' },
  { coat: '#7a5a9c', trim: '#ffd98a', hat: '#ffb52e', band: '#3f8a80', legs: '#39404a', shoes: '#f3efe2' },
  { coat: '#4f9a78', trim: '#fff3d9', hat: '#7a3a4c', band: '#d98a3c', legs: '#5a4a3e', shoes: '#2b2320' },
  { coat: '#d9708a', trim: '#fff3e4', hat: '#3a5a86', band: '#f4cf6b', legs: '#454a66', shoes: '#fbf4e2' },
];

/** Everybody at the Grand Gallery came straight from the office. */
const OFFICE: Outfit[] = [
  { coat: '#dfe1e8', trim: '#a3222c', hat: '#5b3622', band: '#f4f4f6', legs: '#2c3566', shoes: '#1f1c26' },
  { coat: '#cfe0ea', trim: '#2f5f8c', hat: '#2f2622', band: '#eef6fa', legs: '#3a3a44', shoes: '#241f1f' },
  { coat: '#f0e2c4', trim: '#2f7a5a', hat: '#a5572c', band: '#fbf3df', legs: '#5a4636', shoes: '#2b2320' },
  { coat: '#e6d3dc', trim: '#6b3f8c', hat: '#6d6460', band: '#f7ecf1', legs: '#414a5e', shoes: '#26222c' },
  { coat: '#d5e4cf', trim: '#d98a2a', hat: '#3f2a20', band: '#eef6ea', legs: '#38503f', shoes: '#22261f' },
  { coat: '#e9e4da', trim: '#26262e', hat: '#c99a4a', band: '#faf7f0', legs: '#6b3038', shoes: '#241a1c' },
];

function clerk(o: Outfit): Look {
  const torso = new Kit()
    // Short-sleeved shirt over a good lunch, tie over that.
    .ball(0.38, o.coat, 0, 0.14, 0.03, [1.02, 1, 0.96], 2).cyl(0.33, 0.22, 0.4, 10, o.coat, 0, 0.14, 0)
    .cyl(0.34, 0.36, 0.14, 10, o.legs, 0, -0.17, 0.01).cyl(0.23, 0.2, 0.09, 10, o.band, 0, 0.5, 0)
    .box(0.1, 0.09, 0.07, o.trim, 0, 0.44, 0.22).box(0.12, 0.2, 0.05, o.trim, 0, 0.26, 0.335, [-0.42, 0, 0]).box(0.15, 0.2, 0.05, o.trim, 0, 0.08, 0.395, [-0.08, 0, 0]);
  const head = new Kit()
    .ball(0.29, SKIN, 0, 0.22, 0, [1, 0.98, 0.96], 2)
    .ball(0.075, '#e79c78', 0, 0.17, 0.28, [1, 0.85, 1], 1)
    // Eyes that have seen the accounts.
    .ball(0.092, '#fffdf8', -0.105, 0.28, 0.215, [1, 1.12, 0.75], 1).ball(0.092, '#fffdf8', 0.105, 0.28, 0.215, [1, 1.12, 0.75], 1)
    .ball(0.046, '#4a2c1c', -0.095, 0.285, 0.275, [1, 1.1, 0.6], 1).ball(0.046, '#4a2c1c', 0.095, 0.285, 0.275, [1, 1.1, 0.6], 1)
    .ball(0.06, SKIN, -0.29, 0.2, 0, [0.6, 1, 0.8], 1).ball(0.06, SKIN, 0.29, 0.2, 0, [0.6, 1, 0.8], 1)
    .ball(0.3, o.hat, 0, 0.31, -0.06, [1.03, 0.92, 1], 2).ball(0.15, o.hat, -0.07, 0.49, 0.13, [1.5, 0.55, 0.9], 1);
  const bare = new Kit()
    .cyl(0.088, 0.115, 0.17, 7, o.coat, 0, -0.16, 0).cyl(0.075, 0.085, 0.26, 7, SKIN, 0, -0.4, 0).ball(0.092, SKIN, 0, -0.44, 0);
  return { torso, head, arm: bare, leg: leg(o.legs, o.shoes) };
}

function visitor(o: Outfit): Look {
  const torso = new Kit()
    .cyl(0.32, 0.22, 0.64, 8, o.coat, 0, -0.05, 0)
    .cyl(0.33, 0.325, 0.08, 8, o.trim, 0, -0.07, 0)
    // Scarf, one end over the shoulder
    .cyl(0.26, 0.21, 0.17, 8, o.trim, 0, 0.49, 0).box(0.13, 0.36, 0.06, o.trim, 0.12, 0.2, 0.25, [-0.14, 0, 0.1])
    // Tote bag, for the postcards
    .box(0.09, 0.36, 0.36, o.band, 0.37, -0.16, 0, [0, 0, 0.06]).box(0.05, 0.52, 0.05, o.band, 0.18, 0.14, 0.24, [-0.16, 0, 0.55]).box(0.05, 0.52, 0.05, o.band, 0.18, 0.14, -0.24, [0.16, 0, 0.55]);
  const head = new Kit()
    .ball(0.27, SKIN, 0, 0.24, 0, [1, 1.02, 0.96])
    .ball(0.055, '#e39a72', 0, 0.2, 0.27, 1, 0)
    .ball(0.034, '#2a1f28', -0.1, 0.27, 0.235, [1, 1.35, 0.7]).ball(0.034, '#2a1f28', 0.1, 0.27, 0.235, [1, 1.35, 0.7])
    .ball(0.045, '#eda184', -0.17, 0.17, 0.19, [1, 0.7, 0.6], 0).ball(0.045, '#eda184', 0.17, 0.17, 0.19, [1, 0.7, 0.6], 0)
    .ball(0.275, '#5b3a2a', 0, 0.27, -0.055, [1.02, 0.98, 0.95])
    // Beret, worn at an angle
    .cyl(0.27, 0.27, 0.06, 10, o.hat, 0, 0.4, 0).ball(0.35, o.hat, -0.05, 0.5, 0, [1.08, 0.36, 1.05], 2).cyl(0.022, 0.015, 0.09, 5, o.hat, -0.05, 0.6, 0);
  return { torso, head, arm: arm(o.coat, o.trim, SKIN), leg: leg(o.legs, o.shoes) };
}

function student(o: Outfit): Look {
  const torso = new Kit()
    .cyl(0.31, 0.22, 0.62, 8, o.coat, 0, -0.04, 0)
    .cyl(0.32, 0.315, 0.09, 8, o.trim, 0, -0.06, 0)
    .cyl(0.27, 0.2, 0.17, 8, o.coat, 0, 0.5, -0.03)
    .box(0.32, 0.17, 0.06, o.trim, 0, 0.08, 0.27, [-0.12, 0, 0])
    .box(0.025, 0.2, 0.03, o.trim, -0.06, 0.34, 0.235, [-0.12, 0, 0]).box(0.025, 0.2, 0.03, o.trim, 0.06, 0.34, 0.235, [-0.12, 0, 0])
    // Backpack, with straps
    .box(0.42, 0.5, 0.2, o.band, 0, 0.06, -0.33).box(0.3, 0.2, 0.08, o.trim, 0, 0.1, -0.45).box(0.36, 0.09, 0.18, o.trim, 0, 0.55, -0.32)
    .box(0.06, 0.44, 0.05, o.band, -0.17, 0.14, 0.23, [-0.16, 0, 0]).box(0.06, 0.44, 0.05, o.band, 0.17, 0.14, 0.23, [-0.16, 0, 0]);
  const head = new Kit()
    .ball(0.27, SKIN, 0, 0.24, 0, [1, 1.02, 0.96])
    .ball(0.05, '#e39a72', 0, 0.2, 0.27, 1, 0)
    .ball(0.036, '#2a1f28', -0.1, 0.27, 0.235, [1, 1.35, 0.7]).ball(0.036, '#2a1f28', 0.1, 0.27, 0.235, [1, 1.35, 0.7])
    .ball(0.045, '#eda184', -0.17, 0.17, 0.19, [1, 0.7, 0.6], 0).ball(0.045, '#eda184', 0.17, 0.17, 0.19, [1, 0.7, 0.6], 0)
    // Mop of hair
    .ball(0.31, o.hat, 0, 0.33, -0.06, [1.02, 0.9, 0.98]).ball(0.15, o.hat, -0.12, 0.5, 0.12, [1.2, 0.7, 1]).ball(0.14, o.hat, 0.11, 0.5, 0.13, [1.2, 0.75, 1]).ball(0.11, o.hat, 0.02, 0.6, -0.02);
  return { torso, head, arm: arm(o.coat, o.trim, SKIN), leg: leg(o.legs, o.shoes) };
}

function townsfolk(o: Outfit): Look {
  const torso = new Kit()
    .cyl(0.33, 0.21, 0.66, 8, o.coat, 0, -0.06, 0)
    .cyl(0.345, 0.335, 0.1, 8, o.trim, 0, -0.08, 0)
    .cyl(0.25, 0.23, 0.15, 8, o.trim, 0, 0.52, 0)
    .box(0.12, 0.3, 0.07, o.trim, 0.1, 0.28, 0.22, [-0.12, 0, 0.12]);
  for (const y of [0.1, 0.28]) torso.ball(0.032, o.shoes, -0.04, y, 0.3 - y * 0.16, 1, 0);
  const head = new Kit()
    .ball(0.27, SKIN, 0, 0.24, 0, [1, 1.02, 0.96])
    .ball(0.055, '#e39a72', 0, 0.2, 0.27, 1, 0)
    .ball(0.034, '#2a1f28', -0.1, 0.27, 0.235, [1, 1.35, 0.7])
    .ball(0.034, '#2a1f28', 0.1, 0.27, 0.235, [1, 1.35, 0.7])
    .ball(0.045, '#eda184', -0.17, 0.17, 0.19, [1, 0.7, 0.6], 0)
    .ball(0.045, '#eda184', 0.17, 0.17, 0.19, [1, 0.7, 0.6], 0)
    .ball(0.262, '#5b3a2a', 0, 0.27, -0.05, [1.02, 0.95, 0.95])
    .cyl(0.38, 0.29, 0.1, 10, o.hat, 0, 0.36, 0)
    .cyl(0.29, 0.28, 0.07, 10, o.band, 0, 0.44, 0)
    .cyl(0.28, 0.21, 0.17, 10, o.hat, 0, 0.5, 0);
  return { torso, head, arm: arm(o.coat, o.trim, SKIN), leg: leg(o.legs, o.shoes) };
}
const arm = (sleeve: string, cuff: string, hand: string) => new Kit()
  .cyl(0.085, 0.1, 0.36, 6, sleeve, 0, -0.36, 0).cyl(0.095, 0.095, 0.06, 6, cuff, 0, -0.39, 0).ball(0.088, hand, 0, -0.44, 0);
const leg = (cloth: string, shoe: string) => new Kit()
  .cyl(0.1, 0.13, 0.38, 6, cloth, 0, -0.38, 0).box(0.19, 0.12, 0.31, shoe, 0, -0.48, 0.05);

function detective(): Look {
  const coat = '#5d4a44';
  const dark = '#3b2d2c';
  const torso = new Kit()
    .cyl(0.42, 0.24, 0.82, 8, coat, 0, -0.2, 0)
    .cyl(0.335, 0.325, 0.09, 8, dark, 0, 0.12, 0)
    .box(0.13, 0.11, 0.05, '#ffb52e', 0, 0.11, 0.32)
    .cyl(0.3, 0.33, 0.2, 8, coat, 0, 0.5, 0)
    .box(0.1, 0.24, 0.06, '#d2402c', 0, 0.36, 0.25, [-0.15, 0, 0]);
  const head = new Kit()
    .ball(0.27, SKIN, 0, 0.24, 0, [1, 1.02, 0.96]).ball(0.07, '#e39a72', 0, 0.2, 0.27, 1, 0)
    .ball(0.034, '#2a1f28', -0.1, 0.27, 0.235, [1, 1.1, 0.7]).ball(0.034, '#2a1f28', 0.1, 0.27, 0.235, [1, 1.1, 0.7])
    .box(0.3, 0.07, 0.07, '#4a2f25', 0, 0.09, 0.25)
    .cyl(0.56, 0.54, 0.05, 12, coat, 0, 0.38, 0).cyl(0.31, 0.3, 0.09, 10, '#d2402c', 0, 0.42, 0)
    .cyl(0.3, 0.24, 0.24, 10, coat, 0, 0.48, 0);
  return { torso, head, arm: arm(coat, dark, SKIN), leg: leg('#2f2a35', '#1f1a22') };
}

/** The detective's cover at the museum. Fools nobody, and is not meant to. */
function guard(): Look {
  const [vest, stripe, navy] = ['#f2d21f', '#eef3f4', '#27406b'];
  const torso = new Kit()
    .cyl(0.36, 0.23, 0.68, 8, vest, 0, -0.08, 0)
    .cyl(0.37, 0.365, 0.09, 8, navy, 0, -0.1, 0).cyl(0.35, 0.335, 0.08, 8, stripe, 0, 0.1, 0).cyl(0.31, 0.295, 0.07, 8, stripe, 0, 0.3, 0)
    .cyl(0.25, 0.23, 0.13, 8, navy, 0, 0.52, 0).box(0.09, 0.26, 0.05, '#1f2c46', 0, 0.3, 0.25, [-0.15, 0, 0])
    .box(0.12, 0.17, 0.09, '#23202a', 0.33, 0, 0.16).box(0.03, 0.16, 0.03, '#23202a', 0.36, 0.14, 0.16);
  const head = new Kit()
    .ball(0.27, SKIN, 0, 0.24, 0, [1, 1.02, 0.96]).ball(0.07, '#e39a72', 0, 0.2, 0.27, 1, 0)
    .ball(0.034, '#2a1f28', -0.1, 0.27, 0.235, [1, 1.1, 0.7]).ball(0.034, '#2a1f28', 0.1, 0.27, 0.235, [1, 1.1, 0.7])
    .box(0.3, 0.07, 0.07, '#4a2f25', 0, 0.09, 0.25).ball(0.265, '#4a2f25', 0, 0.26, -0.05, [1.02, 0.95, 0.95])
    .cyl(0.29, 0.3, 0.1, 10, '#1f2c46', 0, 0.38, 0).cyl(0.3, 0.37, 0.12, 10, navy, 0, 0.48, 0).box(0.42, 0.04, 0.2, '#1a1f2e', 0, 0.37, 0.3, [0.2, 0, 0]).ball(0.05, '#ffcf5e', 0, 0.49, 0.32, 1, 0);
  return { torso, head, arm: arm(navy, vest, SKIN), leg: leg('#22304f', '#1a1720') };
}

/** Googly eyes and a tongue, worn over the usual face while goofing off. */
const silly = () => new Kit()
  .ball(0.155, '#fffdf5', -0.14, 0.3, 0.25, [1, 1.1, 0.8]).ball(0.175, '#fffdf5', 0.15, 0.32, 0.25, [1, 1.1, 0.8])
  .ball(0.066, '#2a1f28', -0.09, 0.26, 0.365, 1, 0).ball(0.066, '#2a1f28', 0.19, 0.38, 0.375, 1, 0)
  .ball(0.125, '#5b1d2a', 0, 0.09, 0.22, [1.3, 0.85, 0.6])
  .box(0.16, 0.06, 0.24, '#ff5f7a', 0, 0.02, 0.36, [0.7, 0, 0]).ball(0.082, '#ff5f7a', 0, -0.03, 0.46, [1, 0.7, 1]).build();

/** Joint angles and offsets that make up a pose. */
const P = { lift: 0, lean: 1, roll: 2, twist: 3, nod: 4, look: 5, lx: 6, lz: 7, rx: 8, rz: 9, legL: 10, legR: 11, tip: 12 } as const;
const JOINTS = 13;

interface Person {
  pose: Float32Array;
  act: Act;
  since: number;
  stride: number;
  x: number;
  /** Height of whatever they are standing on, or being held up by. */
  y: number;
  z: number;
  h: number;
  seen: number;
  /** Personal rhythm, so sixty people do not sway in unison. */
  beat: number;
}

/** Sets the pose for an act. Everybody is animated by this one function. */
function strike(p: Float32Array, act: Act, s: number, stride: number, beat: number) {
  p.fill(0);
  const breath = Math.sin(s * 2.1 + beat) * 0.02;
  p[P.lz] = 0.12;
  p[P.rz] = -0.12;
  p[P.lift] = breath * 0.4;
  switch (act) {
    case Act.Walk: {
      const c = Math.sin(stride);
      p[P.legL] = c * 0.75;
      p[P.legR] = -c * 0.75;
      p[P.lx] = -c * 0.6;
      p[P.rx] = c * 0.6;
      p[P.lift] = Math.abs(Math.cos(stride)) * 0.07;
      p[P.roll] = c * 0.045;
      p[P.lean] = 0.07;
      break;
    }
    case Act.Run: {
      const c = Math.sin(stride);
      p[P.legL] = c * 1.05;
      p[P.legR] = -c * 1.05;
      p[P.lx] = -c * 1.15 - 0.5;
      p[P.rx] = c * 1.15 - 0.5;
      p[P.lift] = Math.abs(Math.cos(stride)) * 0.13;
      p[P.roll] = c * 0.06;
      p[P.lean] = 0.26;
      p[P.nod] = -0.12;
      break;
    }
    case Act.Idle:
      // Glance around now and then.
      p[P.look] = Math.sin(s * 0.55 + beat * 3) > 0.35 ? Math.sin(s * 0.9 + beat) * 0.7 : 0;
      p[P.roll] = Math.sin(s * 0.8 + beat) * 0.025;
      break;
    case Act.Sit:
    case Act.Sip:
    case Act.Play: {
      p[P.lift] = -0.02;
      p[P.legL] = p[P.legR] = -1.45;
      p[P.lx] = p[P.rx] = -0.55;
      if (act === Act.Sit) p[P.look] = Math.sin(s * 0.5 + beat) * 0.5;
      if (act === Act.Sip) {
        const up = Math.max(0, Math.sin(s * 1.5 - 0.6)) ** 0.6;
        p[P.rx] = -0.9 - up * 1.25;
        p[P.rz] = 0.1 + up * 0.35;
        p[P.nod] = -up * 0.22;
      }
      if (act === Act.Play) {
        const reach = Math.max(0, Math.sin(s * 1.7 - 0.8));
        p[P.rx] = -0.8 - reach * 0.7;
        p[P.lean] = 0.12 + reach * 0.16;
        p[P.nod] = 0.25;
        p[P.lx] = -1.5;
        p[P.lz] = -0.35;
      }
      break;
    }
    case Act.Reach: {
      const r = Math.max(0, Math.sin(s * 2.6));
      p[P.rx] = -0.7 - r * 0.9;
      p[P.lx] = -0.3 - (1 - r) * 0.3;
      p[P.lean] = 0.08 + r * 0.14;
      p[P.nod] = 0.15;
      break;
    }
    case Act.Toss: {
      const c = (s * 0.75) % 1;
      const wind = c < 0.55 ? c / 0.55 : 0;
      const throwing = c >= 0.55 ? Math.sin(((c - 0.55) / 0.45) * Math.PI) : 0;
      p[P.rx] = 0.5 * wind - throwing * 2.3;
      p[P.twist] = wind * 0.3 - throwing * 0.25;
      p[P.lean] = throwing * 0.16;
      break;
    }
    case Act.Look:
      p[P.lean] = 0.16;
      p[P.nod] = Math.sin(s * 1.1) * 0.12 - 0.05;
      p[P.look] = Math.sin(s * 1.6) * 0.3;
      p[P.lx] = 0.45;
      p[P.rx] = -2.0;
      p[P.rz] = 0.42;
      break;
    case Act.Bend:
      p[P.lean] = 0.62 + Math.sin(s * 2) * 0.06;
      p[P.nod] = 0.1;
      p[P.lx] = p[P.rx] = -0.75 + Math.sin(s * 3) * 0.12;
      break;
    case Act.Dance: {
      const b = s * 7;
      p[P.lift] = Math.abs(Math.sin(b)) * 0.13;
      p[P.roll] = Math.sin(b) * 0.16;
      p[P.twist] = Math.sin(b * 0.5) * 0.5;
      p[P.lx] = -1.6 + Math.sin(b) * 0.9;
      p[P.rx] = -1.6 - Math.sin(b) * 0.9;
      p[P.lz] = 0.6;
      p[P.rz] = -0.6;
      p[P.legL] = Math.max(0, Math.sin(b)) * -0.6;
      p[P.legR] = Math.max(0, -Math.sin(b)) * -0.6;
      break;
    }
    case Act.Startled:
      p[P.lift] = Math.max(0, 0.35 - s * 1.4) * Math.abs(Math.sin(s * 14));
      p[P.lean] = -0.16;
      p[P.lx] = p[P.rx] = -0.5;
      p[P.lz] = 0.95;
      p[P.rz] = -0.95;
      p[P.look] = Math.sin(s * 7) * 0.3;
      break;
    case Act.Goof: {
      // Three daft hops with a wiggle, spinning round on the second.
      const hop = Math.abs(Math.sin(s * 6.3));
      p[P.lift] = hop * 0.62;
      p[P.roll] = Math.sin(s * 12.6) * 0.3;
      p[P.twist] = s > 0.5 && s < 1 ? (s - 0.5) * 2 * Math.PI * 2 : Math.sin(s * 9) * 0.35;
      p[P.lx] = -2.5 + Math.sin(s * 25) * 0.5;
      p[P.rx] = -2.5 - Math.sin(s * 25) * 0.5;
      p[P.lz] = 0.8;
      p[P.rz] = -0.8;
      p[P.legL] = -hop * 0.7;
      p[P.legR] = hop * 0.7;
      p[P.nod] = -0.42;
      p[P.look] = Math.sin(s * 16) * 0.3;
      break;
    }
    case Act.Vent: {
      // Hands up and straight down, then the same backwards.
      const under = Math.max(0, Math.min(1, (Math.min(s, VENT_SECONDS - s) / VENT_SECONDS) * 3.2));
      p[P.lift] = -1.9 * under;
      p[P.lx] = p[P.rx] = -2.9 * Math.min(1, under * 3);
      break;
    }
    case Act.Haul:
    case Act.Carry: {
      const c = act === Act.Haul ? Math.sin(stride) : 0;
      p[P.legL] = c * 0.6;
      p[P.legR] = -c * 0.6;
      p[P.lift] = act === Act.Haul ? Math.abs(Math.cos(stride)) * 0.05 : breath;
      p[P.roll] = c * 0.09 + Math.sin(s * 5) * 0.03;
      p[P.lx] = p[P.rx] = -2.95;
      p[P.lz] = 0.25;
      p[P.rz] = -0.25;
      p[P.nod] = 0.14;
      break;
    }
    case Act.Held:
      // On their back, across somebody's hands, with everything dangling.
      p[P.tip] = -Math.PI / 2;
      p[P.lift] = -0.18 + Math.sin(s * 5) * 0.03;
      p[P.lx] = -0.9 + Math.sin(s * 7 + beat) * 0.45;
      p[P.rx] = -0.9 - Math.sin(s * 7 + beat) * 0.45;
      p[P.lz] = 1.2;
      p[P.rz] = -1.2;
      p[P.legL] = 0.35 + Math.sin(s * 8) * 0.4;
      p[P.legR] = 0.35 - Math.sin(s * 8) * 0.4;
      p[P.nod] = -0.35;
      p[P.look] = Math.sin(s * 3) * 0.5;
      break;
    case Act.Fly:
      p[P.tip] = -Math.PI / 2 - s * 9;
      p[P.lx] = Math.sin(s * 22) * 1.4 - 1.6;
      p[P.rx] = -Math.sin(s * 22) * 1.4 - 1.6;
      p[P.lz] = 1;
      p[P.rz] = -1;
      p[P.legL] = Math.sin(s * 19) * 0.9;
      p[P.legR] = -Math.sin(s * 19) * 0.9;
      break;
    case Act.Down: {
      // Flat out, then up again bit by bit.
      const up = Math.max(0, Math.min(1, (s - DOWN_SECONDS + 0.55) / 0.5));
      p[P.tip] = (-Math.PI / 2) * (1 - up);
      p[P.lift] = -0.27 * (1 - up);
      p[P.lz] = 1.35 * (1 - up) + 0.12;
      p[P.rz] = -1.35 * (1 - up) - 0.12;
      p[P.legL] = 0.12 * (1 - up);
      p[P.legR] = -0.12 * (1 - up);
      p[P.look] = Math.sin(s * 9) * 0.35 * (1 - up);
      break;
    }
    case Act.Stand:
      p[P.lean] = -0.04;
      p[P.nod] = 0.12 + Math.sin(s * 0.9 + beat) * 0.06;
      p[P.look] = Math.sin(s * 0.7 + beat) > 0.6 ? 0.5 : 0;
      p[P.lx] = p[P.rx] = -0.62;
      p[P.lz] = -0.3;
      p[P.rz] = 0.3;
      break;
    case Act.Cheer:
      p[P.lift] = Math.abs(Math.sin(s * 5 + beat)) * 0.07;
      p[P.lx] = p[P.rx] = -2.6;
      p[P.lz] = 0.35 + Math.sin(s * 10 + beat) * 0.2;
      p[P.rz] = -0.35 - Math.sin(s * 10 + beat) * 0.2;
      break;
  }
}

const HIP = 0.52;

const BODY = ['torso', 'head', 'armL', 'armR', 'legL', 'legR'] as const;

/**
 * Paints only what is behind something. Drawn after the scenery and before the people, so that is
 * always a thing and never a person. It counts as opaque because three.js keeps see-through things for last.
 * The stencil has every pixel painted only once, or arms would show through bodies.
 */
const shade = (color: string) => new THREE.MeshBasicMaterial({
  color, opacity: 0.55, depthFunc: THREE.GreaterDepth, depthWrite: false,
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
});

export class People {
  private parts: Record<(typeof BODY)[number] | 'cup' | 'face', THREE.InstancedMesh>;
  /** Silhouettes, for when people are to be made out behind walls. */
  private readonly shades: THREE.InstancedMesh[];
  private readonly group = new THREE.Group();
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private readonly persons = new Map<number, Person>();
  private readonly target = new Float32Array(JOINTS);
  private outfit = '';
  private frame = 0;
  /** Fires on each footfall of the followed character. */
  onStep: (id: number) => void = () => {};

  constructor(scene: THREE.Scene, private readonly capacity: number, private readonly isDetective = false) {
    const empty = new THREE.BufferGeometry();
    const make = (geo: THREE.BufferGeometry = empty) => {
      const m = new THREE.InstancedMesh(geo, this.material, capacity);
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      m.renderOrder = 2;
      this.group.add(m);
      return m;
    };
    this.parts = { torso: make(), head: make(), armL: make(), armR: make(), legL: make(), legR: make(), cup: make(new Kit().cyl(0.06, 0.08, 0.13, 7, '#fff6df').build()), face: make(silly()) };
    const silhouette = shade(isDetective ? '#d8420c' : '#2b1a4a');
    this.shades = BODY.map((name) => {
      const m = new THREE.InstancedMesh(empty, silhouette, capacity);
      // In the very same places.
      m.instanceMatrix = this.parts[name].instanceMatrix;
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = 1;
      this.group.add(m);
      return m;
    });
    scene.add(this.group);
    this.setOutfit(0, 'square');
  }

  setOutfit(n: number, map: MapId) {
    if (`${map}${n}` === this.outfit) return;
    this.outfit = `${map}${n}`;
    const look = this.isDetective ? (map === 'museum' || map === 'gallery' ? guard() : detective())
      : map === 'school' ? student(HOODIES[n % HOODIES.length])
      : map === 'museum' ? visitor(GALLERY[n % GALLERY.length])
      : map === 'gallery' ? clerk(OFFICE[n % OFFICE.length])
      : townsfolk(OUTFITS[n % OUTFITS.length]);
    const a = look.arm.build();
    const l = look.leg.build();
    const set = (m: THREE.InstancedMesh, g: THREE.BufferGeometry) => {
      if (m.geometry !== g) m.geometry.dispose();
      m.geometry = g;
    };
    set(this.parts.torso, look.torso.build());
    set(this.parts.head, look.head.build());
    set(this.parts.armL, a);
    set(this.parts.armR, a);
    set(this.parts.legL, l);
    set(this.parts.legR, l);
    BODY.forEach((name, i) => { this.shades[i].geometry = this.parts[name].geometry; });
  }

  forget() {
    this.persons.clear();
  }

  /** With `through`, everybody also shows behind walls. */
  draw(world: World, list: EntityState[], now: number, dt: number, through = false) {
    this.frame++;
    const ease = 1 - Math.exp(-dt * 13);
    const turnEase = 1 - Math.exp(-dt * 12);
    let cups = 0;
    let faces = 0;
    const n = Math.min(list.length, this.capacity);
    for (let i = 0; i < n; i++) {
      const e = list[i];
      let p = this.persons.get(e.id);
      if (!p) {
        p = { pose: new Float32Array(JOINTS), act: e.act, since: now, stride: 0, x: e.x, y: e.y ?? world.floorAt(e.x, e.z), z: e.z, h: e.h, seen: 0, beat: (e.id * 2.399) % 6.28 };
        this.persons.set(e.id, p);
      }
      if (p.act !== e.act) {
        p.act = e.act;
        p.since = now;
      }
      const moved = Math.hypot(e.x - p.x, e.z - p.z);
      if (e.act === Act.Walk || e.act === Act.Run || e.act === Act.Haul) {
        const before = Math.floor(p.stride / Math.PI);
        p.stride += Math.min(moved, WALK_SPEED * 2 * dt) * 4.4;
        if (Math.floor(p.stride / Math.PI) !== before) this.onStep(e.id);
      }
      // Short hops, like sliding onto a bench, are eased; real jumps are not.
      const follow = moved > 0.3 && moved < 1.6 ? 1 - Math.exp(-dt * 14) : 1;
      p.x += (e.x - p.x) * follow;
      p.z += (e.z - p.z) * follow;
      const y = e.y ?? world.floorAt(p.x, p.z) + (e.act === Act.Held ? CARRY_HEIGHT : 0);
      // Being picked up takes a moment. Falling keeps its own time.
      p.y += (y - p.y) * (e.act === Act.Fly || Math.abs(y - p.y) < 0.25 ? 1 : 1 - Math.exp(-dt * 16));
      p.h += Math.atan2(Math.sin(e.h - p.h), Math.cos(e.h - p.h)) * turnEase;
      p.seen = this.frame;
      strike(this.target, e.act, now - p.since, p.stride, p.beat);
      if (e.act !== Act.Goof) p.pose[P.twist] = Math.atan2(Math.sin(p.pose[P.twist]), Math.cos(p.pose[P.twist]));
      // Whatever number of somersaults that was, the shortest way up again will do.
      if (e.act !== Act.Fly) p.pose[P.tip] = Math.atan2(Math.sin(p.pose[P.tip]), Math.cos(p.pose[P.tip]));
      for (let j = 0; j < JOINTS; j++) p.pose[j] += (this.target[j] - p.pose[j]) * ease;
      this.place(i, p);
      if (e.act === Act.Goof) this.parts.face.setMatrixAt(faces++, HEAD);
      if (e.act === Act.Sip) {
        CUP.multiplyMatrices(ARM_R, GRIP);
        this.parts.cup.setMatrixAt(cups++, CUP);
      }
    }
    for (const [id, p] of this.persons) if (p.seen !== this.frame) this.persons.delete(id);
    for (const m of Object.values(this.parts)) {
      m.count = m === this.parts.cup ? cups : m === this.parts.face ? faces : n;
      m.instanceMatrix.needsUpdate = true;
    }
    for (const m of this.shades) m.count = through ? n : 0;
  }

  private place(i: number, p: Person) {
    const q = p.pose;
    const m = this.parts;
    joint(ROOT, null, p.x, p.y + HIP + q[P.lift], p.z, q[P.tip], Math.PI / 2 - p.h, 0);
    joint(TORSO, ROOT, 0, 0, 0, q[P.lean], q[P.twist], q[P.roll]);
    m.torso.setMatrixAt(i, TORSO);
    joint(HEAD, TORSO, 0, 0.6, 0, q[P.nod], q[P.look], 0);
    m.head.setMatrixAt(i, HEAD);
    joint(LIMB, TORSO, 0.27, 0.5, 0, q[P.lx], 0, q[P.lz]);
    m.armL.setMatrixAt(i, LIMB);
    joint(ARM_R, TORSO, -0.27, 0.5, 0, q[P.rx], 0, q[P.rz]);
    m.armR.setMatrixAt(i, ARM_R);
    joint(LIMB, ROOT, 0.13, 0, 0, q[P.legL], 0, 0);
    m.legL.setMatrixAt(i, LIMB);
    joint(LIMB, ROOT, -0.13, 0, 0, q[P.legR], 0, 0);
    m.legR.setMatrixAt(i, LIMB);
  }
}

const ROOT = new THREE.Matrix4();
const TORSO = new THREE.Matrix4();
const LIMB = new THREE.Matrix4();
const HEAD = new THREE.Matrix4();
const ARM_R = new THREE.Matrix4();
const CUP = new THREE.Matrix4();
const GRIP = new THREE.Matrix4().makeRotationX(1.9).setPosition(0, -0.5, 0.06);
const euler = new THREE.Euler();
function joint(out: THREE.Matrix4, parent: THREE.Matrix4 | null, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
  out.makeRotationFromEuler(euler.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
  if (parent) out.premultiply(parent);
}
