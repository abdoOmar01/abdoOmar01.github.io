import { deg } from '../lib/sky';
import type { Camera } from '../lib/view';

const SVG = 'http://www.w3.org/2000/svg';
const SPACE = [12, 26]; // least and most between two controls
const ABOVE = 8; // between the curve and the words standing on it
const WIDEST = 62; // how far round the curve can go, in degrees

export type Arc = ReturnType<typeof placeArc>;

/**
 * Stands the controls on the curve of light in front of the brass. They are
 * spaced along the curve itself, so they never meet however it is tilted.
 */
export function placeArc(line: SVGGElement, fan: SVGPathElement, items: HTMLElement[]) {
  const halo = line.appendChild(document.createElementNS(SVG, 'path'));
  halo.classList.add('halo');
  // One piece of the curve under each control, so that it can light up.
  const pieces = items.map(() => line.appendChild(document.createElementNS(SVG, 'path')));
  /** Middle, half the width and height of each control, along the curve in pixels. */
  let seats: { el: HTMLElement; at: number; half: number; rise: number }[] = [];
  let [half, unit, bottom] = [0, 1, 0];
  let drawn = ''; // the view it was last drawn for
  /** The right half of the curve in pixels, with the distance along it. The left half mirrors it. */
  let path = [{ x: 0, y: 0, far: 0 }, { x: 1, y: 0, far: 1 }];
  let [end, reach] = [1, 1]; // where the curve ends, and the part of it that is drawn

  const at = (along: number) => {
    const far = Math.min(Math.abs(along), end);
    const i = Math.max(path.findIndex((p) => p.far >= far), 1);
    const [a, b] = [path[i - 1], path[i]];
    const k = (far - a.far) / (b.far - a.far);
    return { x: Math.sign(along) * (a.x + (b.x - a.x) * k), y: a.y + (b.y - a.y) * k };
  };
  /** Middle of something standing on the curve, `rise` above it, and how far it leans. */
  function above(along: number, w: number, rise: number) {
    const [p, q, m] = [at(along - w * 0.8), at(along + w * 0.8), at(along)];
    const slope = Math.atan2(q.y - p.y, q.x - p.x);
    return { x: m.x + Math.sin(slope) * rise, y: m.y - Math.cos(slope) * rise - bottom, lean: deg(slope) };
  }
  function stand(el: HTMLElement, along: number, w: number, rise: number) {
    const { x, y, lean } = above(along, w, rise);
    for (const [name, v] of [['--ax', x], ['--ay', y], ['--lean', lean]] as const) {
      if (el.style.getPropertyValue(name) !== v.toFixed(1)) el.style.setProperty(name, v.toFixed(1));
    }
  }
  const rise = (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize) * 0.72 + ABOVE;

  items.forEach((el, i) => {
    const light = (on: boolean) => pieces[i].classList.toggle('lit', on);
    el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && light(true));
    el.addEventListener('pointerleave', () => light(false));
    el.addEventListener('focusin', () => light(el.matches(':focus-visible') || !!el.querySelector(':focus-visible')));
    el.addEventListener('focusout', () => light(false));
  });

  return {
    stand,
    rise,
    reach: () => reach,
    /** How far along the curve a place `x` pixels from the middle is. */
    along(x: number) {
      const i = path.findIndex((p) => p.x >= Math.abs(x));
      if (i < 1) return Math.sign(x) * (i ? end : 0);
      const [a, b] = [path[i - 1], path[i]];
      return Math.sign(x) * (a.far + ((b.far - a.far) * (Math.abs(x) - a.x)) / (b.x - a.x));
    },
    /** A line that runs above the curve, in pixels from its middle. */
    line(from: number, to: number, height: number) {
      return 'M' + Array.from({ length: 25 }, (_, i) => above(from + ((to - from) * i) / 24, 6, height)).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');
    },
    measure(frame: HTMLElement, unitPixels: number) {
      [half, unit, bottom] = [frame.clientWidth / 2, unitPixels, frame.clientHeight / 2];
      drawn = '';
      const on = items.filter((el) => getComputedStyle(el).position === 'absolute');
      // In reading direction, from the right in Arabic.
      if (on[0] && getComputedStyle(on[0].parentElement!).direction === 'rtl') on.reverse();
      const middle = (on.length - 1) / 2;
      seats = on.map((el) => ({ el, at: 0, half: el.offsetWidth / 2, rise: rise(el) }));
      for (const side of [-1, 1]) {
        const width = seats.reduce((sum, s, j) => sum + (Math.sign(j - middle) === side ? 2 * s.half : 0), seats[middle].half);
        const space = Math.min(Math.max((half - width) / middle, SPACE[0]), SPACE[1]);
        for (let i = middle + side; seats[i]; i += side) {
          const inner = seats[i - side];
          seats[i].at = inner.at + side * (inner.half + space + seats[i].half);
        }
      }
    },
    /** Says whether anything moved. */
    draw(cam: Camera) {
      // Turning moves nothing here; only tilting does.
      const view = `${cam.scale.toFixed(4)} ${cam.lift.toFixed(1)}`;
      if (view === drawn) return false;
      drawn = view;
      path = [{ x: 0, y: cam.front(0).y * unit, far: 0 }];
      for (let a = 2; a <= WIDEST; a += 2) {
        const p = cam.front(a);
        const b = path[path.length - 1];
        const [x, y] = [p.x * unit, p.y * unit];
        path.push({ x, y, far: b.far + Math.hypot(x - b.x, y - b.y) });
        if (x > half - 2) break;
      }
      end = path[path.length - 1].far;
      for (const { el, at: along, half: w, rise: r } of seats) stand(el, along, w, r);

      const last = seats.length - 1;
      reach = seats.length === 5 ? Math.min(end, Math.max(-seats[0].at + seats[0].half, seats[last].at + seats[last].half) + 12) : end;
      items.forEach((el, n) => {
        const i = seats.findIndex((s) => s.el === el);
        if (i < 0) return pieces[n].setAttribute('d', '');
        const between = (j: number) => (seats[j].at + seats[j].half + seats[j + 1].at - seats[j + 1].half) / 2;
        const [from, to] = [i ? between(i - 1) : -reach, i < last ? between(i) : reach];
        const steps = Math.max(Math.ceil((to - from) / 12), 2);
        pieces[n].setAttribute('d', 'M' + Array.from({ length: steps + 1 }, (_, s) => {
          const p = at(from + ((to - from) * s) / steps);
          return `${(p.x / unit).toFixed(1)} ${(p.y / unit).toFixed(1)}`;
        }).join('L'));
      });

      halo.setAttribute('d', pieces.map((p) => p.getAttribute('d')).join(''));

      // The light that spreads from the edge of the brass to the curve.
      const round = Array.from({ length: 27 }, (_, i) => (i - 13) * 3.8);
      const point = (a: number, what: 'arc' | 'brass') => {
        const p = cam.front(a, what);
        return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      };
      fan.setAttribute('d', `M${round.map((a) => point(a, 'brass')).join('L')}L${round.reverse().map((a) => point(a, 'arc')).join('L')}Z`);
      return true;
    },
  };
}
