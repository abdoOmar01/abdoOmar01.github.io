const SPACE = 22; // least room between two names
const BEND = 1.7; // radius of the curve, in widths

/** The sciences of an ayah stand on a curve of light. The chosen one lights the words it is about. */
export function setupAyah(root: HTMLElement) {
  const curve = root.querySelector<HTMLElement>('[data-curve]')!;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')!)!);
  const words = [...root.querySelectorAll<HTMLElement>('[data-word]')];
  const lit = tabs.map((t) => new Set(t.dataset.lit!.split(' ').flatMap((r) => {
    const [a, b] = r.split('-').map(Number);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  })));
  const [line, halo] = root.querySelectorAll<SVGPathElement>('[data-line]');
  const mark = root.querySelector<SVGPathElement>('[data-mark]')!;
  const other = document.querySelector<HTMLAnchorElement>('[data-other-language]');
  /** Names follow the reading direction, from the right in Arabic. */
  const way = getComputedStyle(curve).direction === 'rtl' ? -1 : 1;
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  let chosen = 0;
  let width = 1;
  let slides = false; // the names do not all fit, and slide along the curve
  let centre: number[] = [];
  let at = 0; // what is in the middle, along the curve
  let spot = 0; // where the mark is
  let running = 0;

  /** Place `along` the curve from its middle, in reading direction. */
  const on = (along: number) => {
    const r = width * BEND;
    const turn = (way * along) / r;
    return { x: r * Math.sin(turn), y: r * (Math.cos(turn) - 1), lean: (-turn * 180) / Math.PI };
  };
  function draw() {
    const half = width * BEND * Math.asin(0.5 / BEND);
    tabs.forEach((el, i) => {
      const { x, y, lean } = on(centre[i] - at);
      el.style.transform = `translate(calc(${x.toFixed(1)}px - 50%), ${y.toFixed(1)}px) rotate(${lean.toFixed(2)}deg)`;
      const room = half - Math.abs(centre[i] - at) - el.offsetWidth / 2;
      el.style.opacity = slides ? Math.min(Math.max(room / 40 + 1, 0), 1).toFixed(2) : '';
    });
    const m = on(spot - at);
    mark.setAttribute('transform', `translate(${m.x.toFixed(1)} ${m.y.toFixed(1)})`);
  }
  function glide() {
    cancelAnimationFrame(running);
    const [a, s] = [at, spot];
    const [toAt, toSpot] = [slides ? centre[chosen] : 0, centre[chosen]];
    const begin = performance.now();
    const step = (now: number) => {
      const t = still.matches ? 1 : Math.min(Math.max(now - begin, 0) / 320, 1);
      const k = 1 - (1 - t) ** 3;
      at = a + (toAt - a) * k;
      spot = s + (toSpot - s) * k;
      draw();
      if (t < 1) running = requestAnimationFrame(step);
    };
    step(begin);
  }
  function choose(i: number, focus = false) {
    chosen = i;
    tabs.forEach((t, k) => {
      t.setAttribute('aria-selected', String(k === i));
      t.tabIndex = k === i ? 0 : -1;
      panels[k].classList.toggle('open', k === i);
    });
    words.forEach((w, k) => w.classList.toggle('lit', lit[i].has(k)));
    // The page in the other language opens the same science.
    if (other) other.hash = `open=${panels[i].id}`;
    if (focus) tabs[i].focus({ preventScroll: true });
    glide();
  }
  function measure() {
    width = curve.clientWidth;
    const sizes = tabs.map((t) => t.offsetWidth);
    const free = width * 1.02 - sizes.reduce((a, b) => a + b, 0);
    slides = free < SPACE * tabs.length;
    const gap = slides ? SPACE : free / tabs.length;
    let far = 0;
    centre = sizes.map((w) => (far += w + gap) - w / 2 - gap / 2);
    centre = centre.map((c) => c - far / 2);
    const half = width * BEND * Math.asin(0.5 / BEND);
    const d = 'M' + Array.from({ length: 49 }, (_, i) => on(-half + (half * i) / 24)).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');
    line.setAttribute('d', d);
    halo.setAttribute('d', d);
    curve.style.setProperty('--rise', `${-on(half).y}px`);
    cancelAnimationFrame(running);
    spot = centre[chosen];
    at = slides ? spot : 0;
    draw();
  }

  tabs.forEach((t, i) => t.addEventListener('click', () => !moved && choose(i)));
  curve.addEventListener('keydown', (e) => {
    const to = { ArrowRight: chosen + way, ArrowLeft: chosen - way, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    choose((to + tabs.length) % tabs.length, true);
  });

  /* Sliding by finger or mouse, where the names do not all fit. */
  let held: number | null = null;
  let moved = false;
  let from = 0;
  curve.addEventListener('pointerdown', (e) => {
    moved = false;
    if (!slides || e.button !== 0) return;
    held = e.pointerId;
    from = e.clientX;
  });
  curve.addEventListener('pointermove', (e) => {
    if (e.pointerId !== held) return;
    if (!moved) {
      if (Math.abs(e.clientX - from) < 6) return;
      moved = true;
      curve.setPointerCapture(held);
      cancelAnimationFrame(running);
    }
    at = Math.min(Math.max(at + way * (from - e.clientX), centre[0]), centre[centre.length - 1]);
    spot = at;
    from = e.clientX;
    draw();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== held) return;
    held = null;
    if (moved) choose(centre.reduce((best, c, i) => (Math.abs(c - at) < Math.abs(centre[best] - at) ? i : best), 0));
  };
  curve.addEventListener('pointerup', release);
  curve.addEventListener('pointercancel', release);

  root.classList.add('live');
  measure();
  choose(Math.max(panels.findIndex((p) => location.hash === `#open=${p.id}`), 0));
  cancelAnimationFrame(running);
  measure();
  new ResizeObserver(measure).observe(curve);
  document.fonts.ready.then(measure);
}
