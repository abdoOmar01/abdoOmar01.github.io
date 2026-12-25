import { mod, rad } from './sky';

/**
 * The gear train inside the brass. The axle that carries the star net drives it,
 * and the last wheel goes round once in a lunar month. The train is our own; that
 * astrolabes had geared calendars inside is not (Isfahan, 1221/2, now in Oxford).
 * Angles are clockwise from the top; at angle 0 a wheel has a tooth at the top.
 */
const MODULE = 6.4; // one tooth size for all, so that any two can mesh
export const pitch = (teeth: number) => (teeth * MODULE) / 2;
const at = (r: number, a: number) => `${(r * Math.sin(rad(a))).toFixed(1)} ${(-r * Math.cos(rad(a))).toFixed(1)}`;

/** Half widths of a tooth at root, pitch line and tip, as a share of one tooth's space. */
export const TOOTH = { root: 0.34, pitch: 0.235, tip: 0.12, up: 0.9 * MODULE, down: 1.15 * MODULE };

/** Outline of a wheel with openings between its spokes. Fill with the even-odd rule. */
export function gear(teeth: number, spokes = 0, middle = 0.36) {
  const r = pitch(teeth);
  const space = 360 / teeth;
  const [root, tip] = [r - TOOTH.down, r + TOOTH.up];
  const points = Array.from({ length: teeth }, (_, i) => i * space).flatMap((c) => [
    at(root, c - TOOTH.root * space), at(r, c - TOOTH.pitch * space), at(tip, c - TOOTH.tip * space),
    at(tip, c + TOOTH.tip * space), at(r, c + TOOTH.pitch * space), at(root, c + TOOTH.root * space),
  ]);
  const [rim, hub] = [r - 24, r * middle];
  const half = 180 / (spokes || 1);
  const openings = Array.from({ length: spokes }, (_, i) => {
    const c = (2 * i + 1) * half;
    const [a, b] = [half - 480 / hub, half - 480 / rim];
    return `M${at(hub, c - a)}L${at(rim, c - b)}A${rim} ${rim} 0 0 1 ${at(rim, c + b)}L${at(hub, c + a)}A${hub} ${hub} 0 0 0 ${at(hub, c - a)}Z`;
  });
  return `M${points.join('L')}Z${openings.join('')}`;
}

export interface Wheel {
  x: number;
  y: number;
  /** The wheel, and the small one fixed on top of it that drives the next. */
  teeth: number;
  pinion: number;
  spokes: number;
  /** Turns for one turn of the axle, and its angle when the axle is at 0. */
  ratio: number;
  offset: number;
}
const AXLE: Wheel = { x: 0, y: 0, teeth: 0, pinion: 13, spokes: 0, ratio: 1, offset: 0 };

/** A wheel driven by the pinion of `a`, touching it in direction `dir`. */
function driven(a: Wheel, dir: number, teeth: number, pinion: number, spokes: number): Wheel {
  const far = pitch(a.pinion) + pitch(teeth);
  const space = 360 / teeth;
  const phase = (dir - a.offset) / (360 / a.pinion);
  return {
    x: a.x + far * Math.sin(rad(dir)),
    y: a.y - far * Math.cos(rad(dir)),
    teeth, pinion, spokes,
    ratio: (-a.ratio * a.pinion) / teeth,
    offset: mod(dir + 180 - (0.5 - phase) * space, space),
  };
}
const first = driven(AXLE, 270, 43, 14, 5);
const second = driven(first, 170, 40, 15, 5);
const month = driven(second, 90, 47, 0, 6);
/** From the axle to the moon's wheel. */
export const TRAIN = [AXLE, first, second, month];

export const SIDEREAL_DAY = 0.99726956633;
export const LUNAR_MONTH = 29.530588853;
const DAY = 864e5;
const NEW_MOON = Date.UTC(2000, 0, 6, 14, 20); // of the average moon

/** Age of the average moon, as a part of its month: 0 is new, 0.5 is full. */
export const moonAge = (time: number) => mod((time - NEW_MOON) / DAY / LUNAR_MONTH, 1);

/** Whole turn of the axle at a moment, in degrees, where `sky` is its angle as it is seen. */
export function axleTurn(time: number, sky: number) {
  const turns = (time - NEW_MOON) / DAY / SIDEREAL_DAY;
  return sky + 360 * Math.round(turns - sky / 360);
}

/** Outline of the lit part of the moon at an age, as seen from the northern hemisphere. */
export function litPart(age: number, r: number) {
  const waxing = age <= 0.5;
  const c = Math.cos(2 * Math.PI * age);
  const side = waxing ? 1 : 0;
  return `M0 ${-r}A${r} ${r} 0 0 ${side} 0 ${r}A${Math.abs(c * r).toFixed(2)} ${r} 0 0 ${c > 0 ? 1 - side : side} 0 ${-r}Z`;
}
