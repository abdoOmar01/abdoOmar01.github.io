import { RIM } from './astrolabe';
import { rad } from './sky';

/**
 * How the instrument is seen. The same numbers drive the CSS 3D layers and the
 * flat stars, names and beam on top, so the two always line up. Lengths are in
 * the drawing's units; the sky plate is 380 units from centre to edge.
 */
export interface View {
  /** Turn of the whole instrument, clockwise. */
  turn: number;
  /** 0 is straight above, 90 is edge-on. */
  tilt: number;
}
export const START: View = { turn: -14, tilt: 55 };
export const TILT_MIN = 24;
export const TILT_MAX = 74;
export const DISTANCE = 2400;
export const LEVEL = { floor: -54, plate: 0, net: 150, pointer: 153 };

/** How far each part has risen from its place; the gears spread from 0 to 1. The back stays where it is. */
export type Lift = { gears: number; body: number; hours: number; plate: number; net: number; pointer: number };
export const FLAT: Lift = { gears: 0, body: 0, hours: 0, plate: 0, net: 0, pointer: 0 };
/** The parts apart, with the gears in view. */
export const APART: Lift = { gears: 1, body: 142, hours: 208, plate: 345, net: 305, pointer: 408 };
/** The inside of the back, where the axles stand. */
export const BACK = -38;
/** Height of a level of gears. Closed, all three lie inside the body. */
export const gearLevel = (level: number, spread: number) => -31 + 9 * level + spread * (52 + 32 * level);

/** The curve of light in front of the brass, where the controls sit. */
export const ARC = { radius: 650, level: LEVEL.floor };

/** Width that always holds the instrument. Only the crown may reach a little past it. */
export const SPAN = 984;

export type Camera = ReturnType<typeof camera>;

/** Places the instrument in a frame `room` units high, with the middle of the arc on its lower edge, moving back if it would not fit. */
export function camera({ turn, tilt }: View, space?: number, lift = FLAT) {
  const [ct, st, ca, sa] = [Math.cos(rad(turn)), Math.sin(rad(turn)), Math.cos(rad(tilt)), Math.sin(rad(tilt))];
  const height = (along: number, z: number) => ((along * ca - z * sa) * DISTANCE) / (DISTANCE - along * sa - z * ca);
  // The crown counts as if it went all the way round, so spinning never changes the distance.
  const top = Math.min(height(-545, LEVEL.plate + lift.body), height(-RIM, lift.hours), height(-400, LEVEL.pointer + lift.pointer));
  const bottom = height(ARC.radius, ARC.level);
  const room = space ?? bottom - top;
  const scale = Math.min(1, room / (bottom - top));
  const middle = bottom - room / 2 / scale;
  return {
    scale,
    lift: -middle * scale,
    height: bottom - top,
    /** A point of the arc, or of the brass's front edge, `a` degrees to the right of the front. The turn makes no difference. */
    front(a: number, what: 'arc' | 'brass' = 'arc') {
      const [r, z] = what === 'arc' ? [ARC.radius, ARC.level] : [476, LEVEL.floor];
      const along = r * Math.cos(rad(a));
      const k = DISTANCE / (DISTANCE - along * sa - z * ca);
      return { x: r * Math.sin(rad(a)) * k * scale, y: ((along * ca - z * sa) * k - middle) * scale };
    },
    /** Where a point appears, measured from the middle of the frame. */
    at(x: number, y: number, z: number) {
      const along = x * st + y * ct;
      const k = DISTANCE / (DISTANCE - along * sa - z * ca);
      return { x: (x * ct - y * st) * k * scale, y: ((along * ca - z * sa) * k - middle) * scale };
    },
    /**
     * The same for many points of one flat sheet at height `z`, turned by `a` degrees about (ox, oy).
     * A point (x, y) of it is seen at ((xx x + xy y + x0) / w, (yx x + yy y + y0) / w - down), where w = wx x + wy y + w0.
     */
    sheet(z: number, a = 0, ox = 0, oy = 0) {
      const [c, s, k] = [Math.cos(rad(turn + a)), Math.sin(rad(turn + a)), DISTANCE * scale];
      const along = ox * st + oy * ct;
      return {
        xx: k * c, xy: -k * s, x0: k * (ox * ct - oy * st),
        yx: k * ca * s, yy: k * ca * c, y0: k * (ca * along - sa * z),
        wx: -sa * s, wy: -sa * c, w0: DISTANCE - z * ca - sa * along,
        down: middle * scale,
      };
    },
    /** The other way round: the point at height `z` that is seen at a place in the frame, or null above its horizon. */
    on(px: number, py: number, z: number) {
      const down = py / scale + middle;
      const slope = DISTANCE * ca + down * sa;
      if (slope <= 0) return null;
      const along = (down * (DISTANCE - z * ca) + DISTANCE * z * sa) / slope;
      const across = ((px / scale) * (DISTANCE - along * sa - z * ca)) / DISTANCE;
      return { x: across * ct + along * st, y: along * ct - across * st };
    },
  };
}
