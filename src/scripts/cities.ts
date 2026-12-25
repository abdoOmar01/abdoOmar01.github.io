import type { Place } from '../lib/sky';
import type { Arc } from './arc';

const SPACE = 24; // between two names
const FAST = 900; // pixels per second above which only the clock follows

/** "São Paulo" is found by typing "sao", and "الإسكندرية" by typing "الاسكندريه". */
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/ø/gi, 'o').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
/** Every way to begin typing a city: in English, and in Arabic with or without its article. */
const keysOf = (p: Place) => [p.name, p.ar, p.ar.replace(/^ال/, '')].map(plain);

interface Events {
  /** A city slides through the middle, too fast to turn the sky for it. */
  pass(place: Place): void;
  /** A city is in the middle. */
  arrive(place: Place): void;
  close(): void;
}

/** Turns the arc into an endless dial of cities, west to east. The one in the middle is chosen. */
export function cityDial(root: HTMLElement, list: HTMLElement, steps: HTMLElement[], rail: SVGPathElement, places: Place[], arc: Arc, still: MediaQueryList, on: Events) {
  const names = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
  const keys = places.map(keysOf);
  let half: number[] = []; // half the width of each name
  let centre: number[] = []; // place of each name along the loop, in pixels
  let round = 1; // length of the loop
  let rise = 0;
  let open = false;
  let at = 0; // what is in the middle, in pixels along the loop
  let goal = 0;
  let speed = 0;
  let [here, shown, before] = [0, 0, 0]; // in the middle; what the sky shows; where it was when opened

  /** Shortest way between two places on the loop. */
  const way = (d: number) => d - round * Math.round(d / round);
  const nearest = (p: number) => {
    let best = 0;
    centre.forEach((c, i) => Math.abs(way(c - p)) < Math.abs(way(centre[best] - p)) && (best = i));
    return best;
  };

  function draw() {
    if (!open) return;
    const wide = getComputedStyle(steps[0]).position === 'absolute';
    const edge = arc.reach();
    if (wide) steps.forEach((el, i) => arc.stand(el, (i ? 1 : -1) * (edge - el.offsetWidth / 2 - 6), el.offsetWidth / 2, rise));
    const limit = edge - (wide ? Math.max(...steps.map((el) => el.offsetWidth)) + 20 : 4);
    names.forEach((el, i) => {
      const d = way(centre[i] - at);
      const room = limit - Math.abs(d) - half[i]; // left between the name and the end
      el.classList.toggle('seen', room > 0);
      if (room <= 0) return;
      arc.stand(el, d, half[i], rise);
      el.style.opacity = i === here ? '1' : (Math.min(room / 24, 1) * (0.6 + 0.4 * Math.min(room / limit, 1))).toFixed(2);
    });
    rail.setAttribute('d', arc.line(-limit, limit, rise));
  }

  /** Brings what is in the middle up to date. */
  function follow() {
    const now = nearest(at);
    if (now !== here) {
      names[here].classList.remove('here');
      names[here].setAttribute('aria-selected', 'false');
      here = now;
      names[here].classList.add('here');
      names[here].setAttribute('aria-selected', 'true');
      list.setAttribute('aria-activedescendant', names[here].id);
      on.pass(places[here]);
    }
    if (shown !== here && Math.abs(speed) < FAST) {
      shown = here;
      on.arrive(places[here]);
    }
  }

  let running = 0;
  let last = 0;
  function frame(now: number) {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    if (held === null) {
      speed += ((goal - at) * 95 - speed * 19) * dt;
      at += speed * dt;
      if (Math.abs(goal - at) < 0.1 && Math.abs(speed) < 2) [at, speed] = [goal, 0];
    }
    follow();
    draw();
    running = open && (held !== null || at !== goal) ? requestAnimationFrame(frame) : 0;
  }
  function move() {
    if (still.matches && held === null) {
      [at, speed] = [goal, 0];
      follow();
      draw();
    } else if (!running) {
      last = performance.now();
      running = requestAnimationFrame(frame);
    }
  }
  const go = (i: number) => {
    goal = at + way(centre[i] - at);
    move();
  };
  /** The city being slid to, so that quick presses add up. */
  const next = (by: number) => {
    const i = (nearest(goal) + by + names.length) % names.length;
    goal += way(centre[i] - goal);
    move();
  };

  function finish(back = false) {
    if (!open) return;
    if (back) goal = at + way(centre[before] - at);
    else goal = at + way(centre[nearest(goal)] - at);
    // Whatever was still sliding is settled at once.
    [at, speed, held] = [goal, 0, null];
    follow();
    cancelAnimationFrame(running);
    running = 0;
    open = false;
    root.classList.remove('choosing');
    clearTimeout(resting);
    on.close();
  }

  /* ---- Mouse, touch and scrolling ---- */
  let held: number | null = null;
  let moved = false;
  let from = { x: 0, y: 0, t: 0 };
  let resting = 0;
  list.addEventListener('pointerdown', (e) => {
    if (!open || e.button !== 0 || held !== null) return;
    held = e.pointerId;
    moved = false;
    from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  });
  list.addEventListener('pointermove', (e) => {
    if (e.pointerId !== held) return;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (!moved) {
      if (Math.hypot(dx, dy) < 6) return;
      if (e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) {
        held = null; // scrolling the page
        return move();
      }
      moved = true;
      speed = 0;
      list.setPointerCapture(e.pointerId);
      list.classList.add('dragging');
    }
    const middle = list.getBoundingClientRect().left + list.clientWidth / 2;
    const by = arc.along(from.x - middle) - arc.along(e.clientX - middle);
    const dt = Math.max(e.timeStamp - from.t, 1) / 1000;
    from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    at += by;
    goal = at;
    speed += (by / dt - speed) * Math.min(dt * 25, 1);
    move();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== held) return;
    held = null;
    list.classList.remove('dragging');
    if (moved) {
      if (e.timeStamp - from.t > 80) speed = 0;
      speed = Math.min(Math.max(speed, -2600), 2600);
      goal = at + speed * 0.22;
      goal += way(centre[nearest(goal)] - goal);
      move();
    } else if (e.type === 'pointerup') press(e.target as Element);
  };
  list.addEventListener('pointerup', release);
  list.addEventListener('pointercancel', release);
  function press(target: Element) {
    const i = names.indexOf(target.closest<HTMLElement>('[role="option"]')!);
    if (i === here && Math.abs(goal - at) < 2) finish();
    else if (i >= 0) go(i);
  }
  // Presses made by a screen reader.
  list.addEventListener('click', (e) => e.detail === 0 && press(e.target as Element));
  list.addEventListener('wheel', (e) => {
    if (!open || e.ctrlKey) return;
    e.preventDefault();
    const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    goal += e.deltaMode ? by * 40 : by;
    move();
    clearTimeout(resting);
    resting = window.setTimeout(() => {
      goal += way(centre[nearest(goal)] - goal);
      move();
    }, 130);
  }, { passive: false });
  steps.forEach((el, i) => el.addEventListener('click', () => next(i ? 1 : -1)));

  /* ---- Keyboard ---- */
  let typed = '';
  let typedAt = 0;
  list.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.timeStamp - typedAt > 1000) typed = '';
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next(-1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(names.length - 1);
    else if (e.key === 'Enter' || (e.key === ' ' && !typed)) finish();
    else if (e.key.length === 1) {
      typedAt = e.timeStamp;
      typed += plain(e.key);
      // The same letter again goes on to the next city that starts with it.
      const again = typed.length > 1 && new Set(typed).size === 1;
      const start = nearest(goal) + (typed.length === 1 || again ? 1 : 0);
      for (let k = 0; k < names.length; k++) {
        const i = (start + k) % names.length;
        if (keys[i].some((k) => k.startsWith(again ? typed[0] : typed))) {
          go(i);
          break;
        }
      }
    } else return;
    e.preventDefault();
  });
  root.addEventListener('keydown', (e) => {
    if (open && e.key === 'Escape') finish(true);
  });

  return {
    draw,
    finish,
    isOpen: () => open,
    measure() {
      half = names.map((el) => el.offsetWidth / 2);
      rise = arc.rise(names[0]);
      const was = here;
      let far = 0;
      centre = half.map((h) => {
        const c = far + h;
        far += 2 * h + SPACE;
        return c;
      });
      round = far;
      at = goal = centre[was];
      speed = 0;
      draw();
    },
    open(place: Place) {
      open = true;
      typed = '';
      names[here].classList.remove('here');
      names[here].setAttribute('aria-selected', 'false');
      here = shown = before = places.indexOf(place);
      names[here].classList.add('here');
      names[here].setAttribute('aria-selected', 'true');
      list.setAttribute('aria-activedescendant', names[here].id);
      at = goal = centre[here];
      speed = 0;
      root.classList.add('choosing');
      draw();
      list.focus({ preventScroll: true });
    },
  };
}
