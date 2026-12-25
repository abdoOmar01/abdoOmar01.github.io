interface Point { x: number; y: number }
interface Box { left: number; top: number; right: number; bottom: number }

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Where a name can sit around its star, best first: which way to go across and down. */
const SIDES = [[1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 1], [0, -1]] as const;
const GAP = 18; // from the middle of a star to its name
const STAR = 16;

/** Keeps the names beside their stars and clear of each other. */
export function placeNames(labels: HTMLElement[]) {
  let sizes: { w: number; h: number }[] = [];
  let edge = { x: 0, y: 0 };
  const sides = labels.map(() => 0);

  /** Offset of a name's top left corner from its star. */
  const offset = (i: number, side: number) => {
    const [across, along] = SIDES[side];
    const { w, h } = sizes[i];
    return {
      x: across > 0 ? GAP - (along ? 6 : 0) : across < 0 ? -GAP - w + (along ? 6 : 0) : -w / 2,
      y: along > 0 ? GAP - (across ? 8 : 0) : along < 0 ? -GAP - h + (across ? 8 : 0) : -h / 2,
    };
  };

  return {
    measure(frame: HTMLElement) {
      edge = { x: frame.clientWidth / 2 + 40, y: frame.clientHeight / 2 };
      sizes = labels.map((l) => ({ w: l.offsetWidth, h: l.offsetHeight }));
      // The chosen project's name is hidden, so measure it by its neighbours' height and its own text.
      const h = Math.max(...sizes.map((s) => s.h));
      sizes = sizes.map((s, i) => (s.w ? s : { w: (labels[i].textContent ?? '').length * 8.6 + 18, h }));
      if (!h) sizes = []; // names are not shown on small screens
    },
    /** `seats` are the stars, in pixels from the middle of the frame. */
    place(seats: Point[], chosen: number) {
      if (!sizes.length) return;
      const box = (i: number, side: number): Box => {
        const o = offset(i, side);
        const [left, top] = [seats[i].x + o.x, seats[i].y + o.y];
        return { left, top, right: left + sizes[i].w, bottom: top + sizes[i].h };
      };
      const stars = seats.map((p) => ({ left: p.x - STAR, top: p.y - STAR, right: p.x + STAR, bottom: p.y + STAR }));
      const beam = { left: seats[chosen].x - 5, right: seats[chosen].x + 5, top: -1e4, bottom: seats[chosen].y };
      const cost = (i: number, side: number) => {
        const b = box(i, side);
        let sum = side * 12 + 3 * overlap(b, beam);
        stars.forEach((s, j) => j !== i && (sum += 3 * overlap(b, s)));
        sides.forEach((other, j) => {
          const shared = j === i || j === chosen ? 0 : overlap(b, box(j, other));
          if (shared) sum += 160 + 4 * shared; // enough to move at the first touch
        });
        return sum + 40 * (Math.max(0, b.right - edge.x) + Math.max(0, -edge.x - b.left) + Math.max(0, b.bottom - edge.y) + Math.max(0, -edge.y - b.top));
      };
      // Two rounds let early choices react to later ones. A name moves only for a clear gain, so it never flickers.
      for (let round = 0; round < 2; round++) {
        labels.forEach((_, i) => {
          if (i === chosen) return;
          const costs = SIDES.map((_, side) => cost(i, side));
          const best = costs.indexOf(Math.min(...costs));
          if (costs[sides[i]] > costs[best] + 130) sides[i] = best;
        });
      }
      labels.forEach((label, i) => {
        const o = offset(i, sides[i]);
        const [x, y] = [`${o.x.toFixed(1)}px`, `${o.y.toFixed(1)}px`];
        if (label.style.getPropertyValue('--nx') !== x) label.style.setProperty('--nx', x);
        if (label.style.getPropertyValue('--ny') !== y) label.style.setProperty('--ny', y);
      });
    },
  };
}
