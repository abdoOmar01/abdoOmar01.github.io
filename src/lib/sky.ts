/** Where the stars and the sun are, for a moment and a place. Angles are in degrees. */
export const OBLIQUITY = 23.44;
/** How far the sky turns in one hour. */
export const TURN_PER_HOUR = 15.0410686;

export const rad = (d: number) => (d * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;
export const mod = (v: number, m = 360) => ((v % m) + m) % m;
/** The same angle, between -180 and 180. */
export const near = (d: number) => mod(d + 180) - 180;

export interface Spot { ra: number; dec: number }
/** `name` is the English one, which other files know a city by. */
export interface Place { name: string; ar: string; lat: number; lon: number; zone: string }

const daysSince2000 = (date: Date) => date.getTime() / 864e5 - 10957.5;

/** Right ascension that is due south right now: the turn of the star net. */
export const siderealAngle = (date: Date, lon: number) =>
  mod(280.46061837 + 360.98564736629 * daysSince2000(date) + lon);

export function sunAt(date: Date): Spot & { lon: number } {
  const d = daysSince2000(date);
  const g = rad(357.529 + 0.98560028 * d);
  const lon = mod(280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g));
  return { lon, ...onSunPath(lon) };
}

/** Point on the sun's yearly path. */
export const onSunPath = (lon: number): Spot => ({
  ra: mod(deg(Math.atan2(Math.sin(rad(lon)) * Math.cos(rad(OBLIQUITY)), Math.cos(rad(lon))))),
  dec: deg(Math.asin(Math.sin(rad(OBLIQUITY)) * Math.sin(rad(lon)))),
});

/** Height above the horizon. */
export function heightOf({ ra, dec }: Spot, lat: number, sidereal: number) {
  const s = Math.sin(rad(lat)) * Math.sin(rad(dec)) + Math.cos(rad(lat)) * Math.cos(rad(dec)) * Math.cos(rad(sidereal - ra));
  return deg(Math.asin(Math.max(-1, Math.min(1, s))));
}

/** Air bends light, so things are seen on the horizon when they are really this far below it. */
export const STAR_HORIZON = -0.57;
export const SUN_HORIZON = -0.83;

/** Is it up, and in how many hours does that change? `hours` is null if it never does here. */
export function nextChange(spot: Spot, lat: number, sidereal: number, horizon = STAR_HORIZON) {
  const c = (Math.sin(rad(horizon)) - Math.sin(rad(lat)) * Math.sin(rad(spot.dec))) / (Math.cos(rad(lat)) * Math.cos(rad(spot.dec)));
  if (c <= -1) return { up: true, hours: null };
  if (c >= 1) return { up: false, hours: null };
  const half = deg(Math.acos(c));
  const now = near(sidereal - spot.ra);
  const up = Math.abs(now) < half;
  return { up, hours: (up ? half - now : mod(-half - now)) / TURN_PER_HOUR };
}

/** Sunrise and sunset around a midday, or whether the sun stays up or down all day. */
export function sunTimes(midday: Date, { lat, lon }: Place) {
  const cross = (side: 1 | -1) => {
    let t = midday.getTime();
    // Each pass uses the sun's position at the last answer; three are plenty.
    for (let i = 0; i < 4; i++) {
      const sun = sunAt(new Date(t));
      const c = (Math.sin(rad(SUN_HORIZON)) - Math.sin(rad(lat)) * Math.sin(rad(sun.dec))) / (Math.cos(rad(lat)) * Math.cos(rad(sun.dec)));
      if (Math.abs(c) >= 1) return null;
      t += near(side * deg(Math.acos(c)) - near(siderealAngle(new Date(t), lon) - sun.ra)) * 24e4;
    }
    return new Date(t);
  };
  const [rise, set] = [cross(-1), cross(1)];
  if (rise && set) return { rise, set, allDay: false };
  const sun = sunAt(midday);
  return { rise: null, set: null, allDay: heightOf(sun, lat, sun.ra) > SUN_HORIZON };
}
