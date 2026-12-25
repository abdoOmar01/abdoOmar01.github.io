import data from '../content/isnad/niyya.json';

export type Person = keyof typeof data.people;
export const { trunk, people } = data as { trunk: Person[]; people: Record<Person, { ar: string; en: string }> };
export const routes = data.routes.map((r) => ({ ...r, student: r.student as Person, teacher: r.teacher as Person }));

/**
 * Where everyone stands, in percent: `along` the way from the Prophet ﷺ to
 * al-Bukhari, and `across` it. The page is drawn lying on wide screens and
 * standing on narrow ones, so there are two distances along.
 */
export interface Spot { along: { wide: number; tall: number }; across: number; routes: number[]; level: number }
const LEVELS = [
  { wide: 4.5, tall: 3 }, { wide: 15, tall: 14.5 }, { wide: 25.5, tall: 26 }, { wide: 36, tall: 37.5 }, { wide: 46.5, tall: 49 },
  { wide: 57.5, tall: 63 }, { wide: 72, tall: 78 }, { wide: 92, tall: 97 },
];
/** How far a line runs straight on from each level before it bends. Names stand on these straight pieces. */
const STRAIGHT = { wide: [0, 0, 0, 0, 4, 9.5, 11.5], tall: [0, 0, 0, 0, 2, 5, 9] };
const all = routes.map((_, i) => i);
const row = (i: number) => ((i + 0.5) / routes.length) * 100;
const spot = (level: number, through: number[]): Spot => ({
  along: LEVELS[level], level, routes: through, across: through.reduce((sum, i) => sum + row(i), 0) / through.length,
});

export const prophet = spot(0, all);
export const elders = trunk.map((id, i) => ({ id, ...spot(i + 1, all) }));
export const students = [...new Set(routes.map((r) => r.student))].map((id) => ({ id, ...spot(5, all.filter((i) => routes[i].student === id)) }));
export const teachers = routes.map((r, i) => ({ id: r.teacher, ...spot(6, [i]) }));
export const book = spot(7, all);

/** The lines between them, each with the routes that run along it. */
const chain = [prophet, ...elders];
const links: [Spot, Spot][] = [
  ...chain.slice(1).map((to, i): [Spot, Spot] => [chain[i], to]),
  ...students.map((s): [Spot, Spot] => [chain[chain.length - 1], s]),
  ...teachers.map((t): [Spot, Spot] => [students.find((s) => s.routes.includes(t.routes[0]))!, t]),
  ...teachers.map((t): [Spot, Spot] => [t, book]),
];
export const lines = (shape: 'wide' | 'tall') => links.map(([a, b]) => {
  const [start, to] = [a.along[shape], b.along[shape]];
  const from = start + STRAIGHT[shape][a.level];
  const middle = (from + to) / 2;
  const point = (along: number, across: number) => (shape === 'wide' ? [along, across] : [across, along]).map((v) => Number(v.toFixed(2))).join(' ');
  return {
    d: `M${point(start, a.across)}L${point(from, a.across)}C${point(middle, a.across)} ${point(middle, b.across)} ${point(to, b.across)}`,
    routes: a.routes.filter((r) => b.routes.includes(r)), level: a.level,
  };
});

/** The words of a narration, each marked if the first narration does not have it at that place. */
export function compared(text: string, first: string) {
  const plain = (s: string) => s.replace(/[\u064B-\u0652\u0670]|[^\p{L}\p{M}\s]/gu, '').toLowerCase();
  const [words, others] = [text.split(' '), first.split(' ').map(plain)];
  const same = words.map((w) => others.map((o) => o === plain(w)));
  /** Longest run of shared words from here to the end. */
  const left = Array.from({ length: words.length + 1 }, () => new Array<number>(others.length + 1).fill(0));
  for (let i = words.length - 1; i >= 0; i--) {
    for (let j = others.length - 1; j >= 0; j--) left[i][j] = same[i][j] ? left[i + 1][j + 1] + 1 : Math.max(left[i + 1][j], left[i][j + 1]);
  }
  let j = 0;
  return words.map((word, i) => {
    while (j < others.length && !same[i][j] && left[i][j + 1] > left[i + 1][j]) j++;
    const shared = j < others.length && same[i][j];
    if (shared) j++;
    return { word, lit: !shared };
  });
}
