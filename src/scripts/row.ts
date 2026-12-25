import type { Arc } from './arc';

const SPACE = 24; // least room between two names

/** Names standing on the arc, one of which can be chosen. They slide where they do not all fit. */
export function arcRow(list: HTMLElement, arc: Arc, still: MediaQueryList, isOpen: () => boolean, pick: (name: string) => void) {
  const names = [...list.querySelectorAll<HTMLButtonElement>('button')];
  const [rail, mark] = [list.querySelector<SVGPathElement>('.rail')!, list.querySelector<SVGPathElement>('.mark')!];
  /** Names follow the reading direction, from the right in Arabic. */
  const way = getComputedStyle(list).direction === 'rtl' ? -1 : 1;
  let chosen = '';
  let half: number[] = [];
  let centre: number[] = [];
  let slides = false;
  let place = 0; // what is in the middle of the arc, along it
  let glide = 0;
  const seat = () => names.findIndex((n) => n.value === chosen);

  function draw() {
    if (!isOpen()) return;
    const edge = arc.reach();
    names.forEach((el, i) => {
      const d = centre[i] - place;
      arc.stand(el, way * d, half[i], arc.rise(el));
      const room = edge - Math.abs(d) - half[i];
      el.style.opacity = slides ? Math.min(Math.max(room / 30 + 1, 0), 1).toFixed(2) : '';
      el.style.pointerEvents = slides && room < -half[i] ? 'none' : '';
    });
    rail.setAttribute('d', arc.line(-edge, edge, 12));
    const i = seat();
    mark.toggleAttribute('hidden', i < 0);
    if (i >= 0) {
      const [x, y] = arc.line(way * (centre[i] - place), way * (centre[i] - place), 0).slice(1).split('L')[0].split(' ');
      mark.setAttribute('transform', `translate(${x} ${y})`);
    }
  }
  function measure() {
    half = names.map((el) => el.offsetWidth / 2);
    const free = 2 * arc.reach() - 2 * half.reduce((a, b) => a + b, 0);
    slides = free < SPACE * names.length;
    const gap = slides ? SPACE : Math.min(free / names.length, 64);
    let far = 0;
    centre = half.map((h) => (far += 2 * h + gap) - h - gap / 2);
    centre = centre.map((c) => c - far / 2);
    const i = seat();
    place = slides ? (i < 0 ? limit(centre[1] ?? 0) : centre[i]) : 0;
    draw();
  }
  const limit = (p: number) => Math.min(Math.max(p, centre[0]), centre[centre.length - 1]);
  function slideTo(goal: number) {
    cancelAnimationFrame(glide);
    const from = place;
    const start = performance.now();
    const go = (now: number) => {
      const t = still.matches ? 1 : Math.min(Math.max(now - start, 0) / 300, 1);
      place = from + (goal - from) * (1 - (1 - t) ** 3);
      draw();
      if (t < 1) glide = requestAnimationFrame(go);
    };
    go(start);
  }
  /** Marks a name as chosen, or none. */
  function show(name: string) {
    chosen = name;
    for (const el of names) el.setAttribute('aria-pressed', String(el.value === name));
    if (!isOpen()) return;
    const i = seat();
    if (slides && i >= 0) slideTo(centre[i]);
    else draw();
  }
  names.forEach((el) => el.addEventListener('click', () => {
    if (!moved) pick(chosen === el.value ? '' : el.value);
  }));
  list.addEventListener('keydown', (e) => {
    const i = names.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowRight: i + way, ArrowLeft: i - way, Home: 0, End: names.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    const next = names[(to + names.length) % names.length];
    pick(next.value);
    next.focus({ preventScroll: true });
  });

  /* Sliding by finger or mouse. */
  let held: number | null = null;
  let moved = false;
  let from = { x: 0, y: 0 };
  list.addEventListener('pointerdown', (e) => {
    moved = false;
    if (!slides || e.button !== 0) return;
    held = e.pointerId;
    from = { x: e.clientX, y: e.clientY };
  });
  list.addEventListener('pointermove', (e) => {
    if (e.pointerId !== held) return;
    if (!moved) {
      const [dx, dy] = [Math.abs(e.clientX - from.x), Math.abs(e.clientY - from.y)];
      if (Math.max(dx, dy) < 6) return;
      if (dy > dx) return void (held = null);
      moved = true;
      cancelAnimationFrame(glide);
      list.setPointerCapture(held);
    }
    place = limit(place + way * (from.x - e.clientX));
    from = { x: e.clientX, y: e.clientY };
    draw();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== held) return;
    held = null;
    if (moved && e.type === 'pointerup') pick(names[centre.reduce((best, c, i) => (Math.abs(c - place) < Math.abs(centre[best] - place) ? i : best), 0)].value);
  };
  list.addEventListener('pointerup', release);
  list.addEventListener('pointercancel', release);

  return { draw, measure, show };
}
