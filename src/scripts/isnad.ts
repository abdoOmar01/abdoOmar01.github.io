/** The routes of a hadith. One is always chosen, and its words are shown; a narrator lights every route through him. */
export function setupIsnad(root: HTMLElement) {
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const narrators = [...root.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
  const panels = [...root.querySelectorAll<HTMLElement>('[data-panel]')];
  const told = [...root.querySelectorAll<HTMLElement>('[data-told]')];
  const drawn = [...root.querySelectorAll<HTMLElement | SVGElement>('[data-routes]')].map((el) => ({ el, routes: el.dataset.routes!.split(' ').map(Number) }));
  const other = document.querySelector<HTMLAnchorElement>('[data-other-language]');
  /** Names follow the reading direction, from the right in Arabic. */
  const way = getComputedStyle(root).direction === 'rtl' ? -1 : 1;
  let chosen = 0;

  function show(route: number, narrator = '') {
    chosen = route;
    const lit = drawn.find(({ el }) => narrator && (el as HTMLButtonElement).value === narrator)?.routes ?? [route];
    for (const { el, routes } of drawn) {
      el.classList.toggle('lit', routes.some((r) => lit.includes(r)));
      el.classList.toggle('now', routes.includes(route));
    }
    tabs.forEach((el, i) => {
      el.setAttribute('aria-selected', String(i === route));
      el.tabIndex = i === route ? 0 : -1;
    });
    for (const el of narrators) el.setAttribute('aria-pressed', String(el.value === narrator));
    for (const el of panels) el.classList.toggle('open', el.dataset.panel === String(route));
    for (const el of told) el.classList.toggle('open', el.dataset.told === narrator);
    // The page in the other language opens the same narration.
    if (other) other.hash = `open=${tabs[route].value}`;
  }

  tabs.forEach((el, i) => {
    el.addEventListener('click', () => show(i));
    el.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + way, ArrowLeft: i - way, ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      const next = (to + tabs.length) % tabs.length;
      show(next);
      tabs[next].focus({ preventScroll: true });
    });
  });
  for (const el of narrators) {
    const routes = el.dataset.routes!.split(' ').map(Number);
    // The words shown have to belong to one of the lit routes.
    el.addEventListener('click', () => show(routes.includes(chosen) ? chosen : routes[0], el.getAttribute('aria-pressed') === 'true' ? '' : el.value));
  }

  root.classList.add('live');
  show(Math.max(tabs.findIndex((el) => location.hash === `#open=${el.value}`), 0));
}
