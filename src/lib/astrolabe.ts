/**
 * Drawing of a planispheric astrolabe: the sky projected from the south
 * celestial pole onto the plane of the equator. South is up, as on the
 * historical instruments, so noon is at the top and sunrise on the left.
 * Every function returns SVG text, because the sky plate is redrawn in the
 * browser when the visitor changes place.
 */
import { deg, mod, OBLIQUITY, onSunPath, rad, sunAt, type Spot } from './sky';
import { STAR_NAMES, STARS, type StarName } from './stars';

export type Point = readonly [number, number];
const n = (v: number) => Number(v.toFixed(2));

/** Point at `a` degrees clockwise from the top. */
export const polar = (r: number, a: number): Point => [n(r * Math.sin(rad(a))), n(-r * Math.cos(rad(a)))];
const line = (a: Point, b: Point) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
const circle = (cx: number, cy: number, r: number, name = '') => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"${name && ` class="${name}"`}/>`;
/** Flat ring between two radii. */
export const ring = (a: number, b: number) => `M0 ${-b}A${b} ${b} 0 1 1 -.01 ${-b}ZM0 ${-a}A${a} ${a} 0 1 0 .01 ${-a}Z`;
function ticks(count: number, from: number, to: number, skip = 0) {
  let d = '';
  for (let i = 0; i < count; i++) if (!skip || i % skip) d += line(polar(from, (i * 360) / count), polar(to, (i * 360) / count));
  return d;
}

/** The plate ends at the southern tropic, as on real instruments. */
export const EDGE = 380;
const EQUATOR = EDGE / Math.tan(rad((90 + OBLIQUITY) / 2));
const TROPIC = EQUATOR * Math.tan(rad((90 - OBLIQUITY) / 2));
/** Distance from the centre for a declination. */
export const reach = (dec: number) => EQUATOR * Math.tan(rad((90 - dec) / 2));

/* ---- Base ---------------------------------------------------------------- */
export const RIM = 470;
export const CROWN = 'M-214 -418C-176 -435 -158 -442 -150 -464C-126 -455 -102 -463 -96 -484C-74 -477 -52 -484 -47 -504C-46 -530 -24 -543 0 -543C24 -543 46 -530 47 -504C52 -484 74 -477 96 -484C102 -463 126 -455 150 -464C158 -442 176 -435 214 -418A470 470 0 0 0 -214 -418Z';
/** `marks` are the 24 hours, from midnight. */
export function hours(marks: readonly string[]) {
  let text = '';
  for (let h = 0; h < 24; h++) {
    const a = h * 15 + 180;
    const [x, y] = polar(434, a);
    const upright = Math.cos(rad(a)) >= -0.01 ? a : a + 180;
    text += `<text x="${x}" y="${y}" dy=".36em" transform="rotate(${upright % 360} ${x} ${y})"${h % 2 ? ' class="odd"' : ''}>${marks[h]}</text>`;
  }
  return `<path d="${ticks(360, 397, 404, 5)}${ticks(72, 397, 410, 3)}${ticks(24, 397, 414)}${ticks(48, 455, 463)}"/>${text}<g data-band></g><g class="prayers" data-prayer-marks>${`<path d="${NICHE}"/>`.repeat(5)}</g>`;
}

/** Day and night along the inside of the hour ring, for sunrise and sunset in minutes after midnight. */
export function daylight(rise: number | null, set: number | null, allDay: boolean) {
  if (rise === null || set === null) return circle(0, 0, 390, allDay ? 'light' : 'dark');
  const [a, b] = [rise / 4 + 180, set / 4 + 180];
  const [p, q] = [polar(390, a), polar(390, b)];
  const long = mod(b - a, 360) > 180 ? 1 : 0;
  const mark = `<path class="mark" d="${line(polar(383, a), polar(417, a))}${line(polar(383, b), polar(417, b))}"/>`;
  return `${circle(0, 0, 390, 'dark')}<path class="light" d="M${p[0]} ${p[1]}A390 390 0 ${long} 1 ${q[0]} ${q[1]}"/>${mark}`;
}

/** The dark glass under the lines of the sky plate, which covers the gears. */
export const DISC = '<circle class="disc" r="382.5"/>';

/* ---- Sky plate ----------------------------------------------------------- */
/** Lines of equal height and direction for one latitude. Works on both sides of the equator. */
export function plate(latitude: number, words: { east: string; west: string }) {
  const lat = rad(Math.abs(latitude) < 0.3 ? 0.3 : latitude);
  const north = lat > 0;
  const height = (h: number) => {
    const d = Math.sin(lat) + Math.sin(rad(h));
    return Math.abs(d) < 0.002 ? null : { y: (-EQUATOR * Math.cos(lat)) / d, r: (EQUATOR * Math.cos(rad(h))) / Math.abs(d) };
  };
  const horizon = height(0)!;
  const round = (c: { y: number; r: number }) => `M0 ${n(c.y - c.r)}A${n(c.r)} ${n(c.r)} 0 1 1 -.01 ${n(c.y - c.r)}Z`;
  // North of the equator the visible sky is inside the horizon circle; south of it, outside.
  const sky = north ? round(horizon) : `M-400 -400H400V400H-400Z${round(horizon)}`;
  const at = (h: number, name: string) => {
    const c = height(h);
    return c ? circle(0, c.y, c.r, name) : '';
  };
  let lines = '';
  for (let a = -75; a <= 75; a += 15) {
    lines += circle((EQUATOR / Math.cos(lat)) * Math.tan(rad(a)), EQUATOR * Math.tan(lat), EQUATOR / (Math.cos(lat) * Math.cos(rad(a))));
  }
  for (let h = 10; h <= 80; h += 10) lines += at(h, h % 30 ? '' : 'major');
  const [x, y] = [326, n(Math.min(Math.max(horizonAt(horizon, 326) + 26, -170), 170))];
  return `<defs><clipPath id="disc"><circle r="${EDGE}"/></clipPath><clipPath id="above" clip-path="url(#disc)"><path d="${sky}" clip-rule="evenodd"/></clipPath></defs>
<g clip-path="url(#disc)">${at(-18, 'dusk')}<path d="${sky}" class="day" fill-rule="evenodd"/></g>
<g clip-path="url(#above)"><path d="M0 ${-EDGE}V${EDGE}"/>${lines}</g>
<g class="tropics">${circle(0, 0, EQUATOR)}${circle(0, 0, TROPIC)}<path d="M${-EDGE} 0H${EDGE}"/></g>
<g clip-path="url(#disc)">${at(0, 'horizon')}</g>
<text x="${-x}" y="${y}">${words.east}</text><text x="${x}" y="${y}">${words.west}</text>`;
}
/** How low the horizon line is at `x`. */
function horizonAt({ y, r }: { y: number; r: number }, x: number) {
  const h = Math.sqrt(Math.max(r * r - x * x, 0));
  return y < 0 ? y + h : y - h;
}

/** From the point overhead down towards a direction, as far as the plate goes, and the place where it ends. */
export function directionLine(latitude: number, azimuth: number) {
  const [lat, a] = [rad(latitude), rad(azimuth)];
  const points: Point[] = [];
  for (let h = 0; h <= 90; h++) {
    const up = rad(h);
    const dec = Math.asin(Math.sin(lat) * Math.sin(up) + Math.cos(lat) * Math.cos(up) * Math.cos(a));
    const west = Math.atan2(-Math.sin(a) * Math.cos(up), Math.sin(up) * Math.cos(lat) - Math.cos(up) * Math.sin(lat) * Math.cos(a));
    const r = reach(deg(dec));
    if (r <= EDGE - 3) points.push(polar(r, deg(west)));
    else if (points.length) break;
  }
  return points.length > 1 ? { d: `M${points.map((p) => p.join(' ')).join('L')}`, end: points[0] } : null;
}
/** A small prayer niche on the hour ring. */
export const NICHE = 'M-7.5 -450V-459C-7.5 -465 -2 -466 0 -469C2 -466 7.5 -465 7.5 -459V-450Z';

/* ---- Star net ------------------------------------------------------------
 * Points are given by distance from the centre and right ascension. The whole
 * net is then turned by the sidereal angle.
 */
const at = (r: number, ra: number) => polar(r, -ra);
const SHIFT = (EDGE - TROPIC) / 2;
const SUN_RING = (EDGE + TROPIC) / 2;
const BAND = 21;
const CENTRE = at(SHIFT, 270);
/** Distance from the pin to a circle that shares the sun ring's centre. */
const sunRing = (ra: number, r = SUN_RING) => {
  const d = rad(ra - 270);
  return SHIFT * Math.cos(d) + Math.sqrt(r * r - (SHIFT * Math.sin(d)) ** 2);
};
const onSunRing = (lon: number, r = SUN_RING): Point => {
  const spot = onSunPath(lon);
  const p = at(reach(spot.dec), spot.ra);
  return [n(CENTRE[0] + ((p[0] - CENTRE[0]) * r) / SUN_RING), n(CENTRE[1] + ((p[1] - CENTRE[1]) * r) / SUN_RING)];
};
export const starPoint = (star: Spot) => at(reach(star.dec), star.ra);
export const sunPoint = (lon: number) => onSunRing(lon);

type Root = readonly [radius: number, ra: number];
const inner = (ra: number): Root => [sunRing(ra, SUN_RING - BAND + 5), ra];
const outer = (ra: number): Root => [sunRing(ra) - 4, ra];
/** Where each pointer grows from the frame, and how far it bends on the way to its star. */
const ROOTS: Record<StarName, readonly [Root, number]> = {
  Vega: [[40, 246], 26], Deneb: [[40, 346], -24], Capella: [[40, 54], -18], Alkaid: [[40, 172], -20],
  Alphecca: [[196, 247], -14], Rasalhague: [[262, 247], -20],
  Alpheratz: [inner(341), -20], Altair: [inner(312), -30], Arcturus: [inner(216), 26], Denebola: [inner(160), 9],
  Aldebaran: [[EQUATOR, 54], 18], Procyon: [[EQUATOR, 98], 14], Rigel: [[EQUATOR, 64], 16], Sirius: [[EQUATOR, 90], 20],
  Alphard: [[374, 158], 26], Spica: [outer(188), 16], Diphda: [outer(10), -16],
};
function dagger([r, ra]: Root, tip: Point, bend: number, w: number) {
  const a = at(r, ra);
  const [dx, dy] = [tip[0] - a[0], tip[1] - a[1]];
  const l = Math.hypot(dx, dy);
  const [nx, ny] = [-dy / l, dx / l];
  const m: Point = [a[0] + dx * 0.42 + nx * bend, a[1] + dy * 0.42 + ny * bend];
  const off = (p: Point, k: number) => `${n(p[0] + nx * k)} ${n(p[1] + ny * k)}`;
  return `M${off(a, w)}Q${off(m, w * 1.05)} ${tip[0]} ${tip[1]}Q${off(m, -w * 0.75)} ${off(a, -w)}Z`;
}
/** Straight bar between two distances, flared at both ends. */
function bar(ra: number, from: number, to: number, flare: number, long: number) {
  const p = (r: number, k: number) => {
    const c = at(r, ra);
    return `${n(c[0] + Math.cos(rad(ra)) * k)} ${n(c[1] - Math.sin(rad(ra)) * k)}`;
  };
  const side = (k: number) => [p(from, k * flare), p(from + long * 0.42, k * 5), p(from + long, k * 4.5), p(to - 32, k * 4.5), p(to - 12, k * 5), p(to, k * 13)];
  const [a, b] = [side(1), side(-1)];
  return `M${a[0]}Q${a[1]} ${a[2]}L${a[3]}Q${a[4]} ${a[5]}L${b[5]}Q${b[4]} ${b[3]}L${b[2]}Q${b[1]} ${b[0]}Z`;
}

/** A month on the sun's path: where the sun is when it starts, and in its middle. */
export interface Month { name: string; from: number; middle: number }

/** The months of the solar calendar, which stay in the same place every year. */
export const solarMonths = (year: number, names: readonly string[]): Month[] =>
  names.map((name, i) => ({ name, from: sunAt(new Date(Date.UTC(year, i, 1))).lon, middle: sunAt(new Date(Date.UTC(year, i, 16))).lon }));

/** Months engraved on the inside of the sun's path. */
export function engrave(months: Month[]) {
  let marks = '';
  let names = '';
  for (const { name, from, middle } of months) {
    marks += line(onSunRing(from), onSunRing(from, SUN_RING - BAND));
    const [x, y] = onSunRing(middle, SUN_RING - 13.5);
    names += `<text x="${x}" y="${y}" dy=".35em" transform="rotate(${n(deg(Math.atan2(x - CENTRE[0], CENTRE[1] - y)))} ${x} ${y})">${name}</text>`;
  }
  return { marks, names };
}

export function net(chosen: StarName[]) {
  const path = (d: string) => `<path d="${d}"/>`;
  const [p, q, u, v] = [at(EQUATOR + 4, 39), at(EQUATOR + 4, 130), at(EQUATOR - 4, 130), at(EQUATOR - 4, 39)];
  let frame = path(ring(EDGE - 9, EDGE)) + `<g transform="translate(${CENTRE[0]} ${CENTRE[1]})">${path(ring(SUN_RING - BAND, SUN_RING))}</g>` + path(ring(15, 40));
  for (const ra of [39, 130, 247]) frame += path(bar(ra, 30, sunRing(ra, SUN_RING - BAND + 3), 15, 66));
  for (const ra of [39, 130]) frame += path(bar(ra, sunRing(ra) - 3, EDGE - 6, 13, 31));
  frame += path(`M${p[0]} ${p[1]}A${n(EQUATOR + 4)} ${n(EQUATOR + 4)} 0 0 0 ${q[0]} ${q[1]}L${u[0]} ${u[1]}A${n(EQUATOR - 4)} ${n(EQUATOR - 4)} 0 0 1 ${v[0]} ${v[1]}Z`);

  let pointers = '';
  let stars = '';
  for (const name of STAR_NAMES) {
    const mine = chosen.includes(name);
    const [root, bend] = ROOTS[name];
    const tip = starPoint(STARS[name]);
    const foot = at(...root);
    const shape = path(dagger(root, tip, bend, mine ? 6.5 : 4.2)) + circle(foot[0], foot[1], mine ? 9.5 : 6.5);
    frame += shape;
    if (mine) pointers += `<g data-pointer="${name}">${shape}</g>`;
    stars += circle(foot[0], foot[1], mine ? 3.4 : 2.2, 'boss') + `<g data-dot="${name}"${mine ? ' class="mine"' : ''}>${circle(tip[0], tip[1], mine ? 5 : 2.2)}</g>`;
  }

  let marks = '';
  for (let l = 0; l < 360; l += 5) marks += line(onSunRing(l), onSunRing(l, SUN_RING - (l % 30 ? 5 : 7)));
  return { frame, pointers, stars, marks };
}
export const SUN = `<circle r="11"/><path d="${ticks(12, 15, 21)}"/>`;

/* ---- Pointer ------------------------------------------------------------- */
export const POINTER = `M-7 -29L-7 -374L0 -397L7 -374L7 -29A30 30 0 0 1 6 29L4 172A9 9 0 1 1 -4 172L-6 29A30 30 0 0 1 -7 -29Z`;
/** The sight that slides along the pointer to the chosen star. */
export const SIGHT = ring(23, 30);

/** Star with four long and four short points, drawn upright over the instrument. */
export const STAR = Array.from({ length: 16 }, (_, i) => polar(i % 2 ? 3.9 : i % 4 ? 7 : 11, i * 22.5).join(' ')).join('L').replace(/^/, 'M') + 'Z';
