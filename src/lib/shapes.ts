import type { Point } from './astrolabe';

/** A line of points, x and y in turn. */
export type Line = number[];

/** How far a straight piece may cut a corner of the curve it stands for, in the drawing's units. */
const FINE = 0.3;
const pieces = (r: number, sweep: number) => Math.max(Math.ceil(Math.abs(sweep) / (2 * Math.acos(1 - Math.min(FINE / Math.max(r, FINE), 1)))), 1);

export function round(cx: number, cy: number, r: number): Line {
  const n = pieces(r, 2 * Math.PI);
  return Array.from({ length: n + 1 }, (_, i) => (2 * Math.PI * i) / n).flatMap((a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)]);
}

/** The points of an arc after its first, as SVG describes it. Its axes are never slanted here. */
function arc(line: Line, [x1, y1]: Point, rx: number, ry: number, long: number, sweep: number, [x2, y2]: Point) {
  if (rx < 0.01 || ry < 0.01) return void line.push(x2, y2);
  const [dx, dy] = [(x1 - x2) / 2 / rx, (y1 - y2) / 2 / ry];
  const d = dx * dx + dy * dy;
  const grow = Math.max(Math.sqrt(d), 1); // too small to reach: SVG makes it larger
  // On a circle of radius 1, the middle lies this far along the line that crosses halfway between the ends.
  const k = Math.sqrt(Math.max(1 / Math.max(d, 1e-12) - 1, 0)) * (long === sweep ? -1 : 1);
  const [ux, uy] = [k * dy, -k * dx];
  const from = Math.atan2(dy - uy, dx - ux);
  let turn = Math.atan2(-dy - uy, -dx - ux) - from;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const [cx, cy] = [ux * rx + (x1 + x2) / 2, uy * ry + (y1 + y2) / 2];
  const n = pieces(Math.max(rx, ry) * grow, turn);
  for (let i = 1; i < n; i++) {
    const a = from + (turn * i) / n;
    line.push(cx + rx * grow * Math.cos(a), cy + ry * grow * Math.sin(a));
  }
  line.push(x2, y2);
}

/** An SVG path as lines of points. Knows the commands that the astrolabe is drawn with. */
export function trace(d: string): Line[] {
  const words = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) ?? [];
  const lines: Line[] = [];
  let line: Line = [];
  let [x, y, i, command] = [0, 0, 0, ''];
  const next = () => Number(words[i++]);
  const go = (to: Point) => { [x, y] = to; };
  while (i < words.length) {
    if (/[a-z]/i.test(words[i])) command = words[i++];
    if (command === 'Z') {
      line.push(line[0], line[1]);
      go([line[0], line[1]]);
      continue;
    }
    if (command === 'M') {
      go([next(), next()]);
      lines.push((line = [x, y]));
      command = 'L';
      continue;
    }
    const from: Point = [x, y];
    if (command === 'L') go([next(), next()]);
    else if (command === 'H') x = next();
    else if (command === 'V') y = next();
    else if (command === 'A') {
      const [rx, ry, , long, sweep] = [next(), next(), next(), next(), next()];
      go([next(), next()]);
      arc(line, from, rx, ry, long, sweep, [x, y]);
      continue;
    } else if (command === 'Q' || command === 'C') {
      const bends = Array.from({ length: command === 'Q' ? 1 : 2 }, (): Point => [next(), next()]);
      go([next(), next()]);
      const [a, b] = [bends[0], bends.at(-1)!];
      const n = Math.max(Math.ceil(Math.sqrt((Math.abs(from[0] - 2 * a[0] + b[0]) + Math.abs(from[1] - 2 * a[1] + b[1]) + Math.abs(a[0] - 2 * b[0] + x) + Math.abs(a[1] - 2 * b[1] + y)) / FINE / 2)), 2);
      for (let j = 1; j <= n; j++) {
        const [t, s] = [j / n, 1 - j / n];
        const at = (k: 0 | 1) => (command === 'Q'
          ? s * s * from[k] + 2 * s * t * a[k] + t * t * [x, y][k]
          : s ** 3 * from[k] + 3 * s * s * t * a[k] + 3 * s * t * t * b[k] + t ** 3 * [x, y][k]);
        line.push(at(0), at(1));
      }
      continue;
    } else throw new Error(`The path command "${command}" is not known here.`);
    line.push(x, y);
  }
  return lines;
}

/** Twice the area inside, below zero if the lines run the other way round. */
export const area = (lines: Line[]) => lines.reduce((sum, l) => {
  for (let i = 0; i + 3 < l.length; i += 2) sum += l[i] * l[i + 3] - l[i + 2] * l[i + 1];
  return sum;
}, 0);
export const backwards = (l: Line): Line => {
  const out: Line = [];
  for (let i = l.length - 2; i >= 0; i -= 2) out.push(l[i], l[i + 1]);
  return out;
};
