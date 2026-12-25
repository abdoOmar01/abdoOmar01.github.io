import { APART, type Lift } from '../lib/view';
import type { Arc } from './arc';
import { arcRow } from './row';

const OPEN = 1.9; // seconds
const CLOSE = 1.35;
/** When each part starts to move, and how long it takes, as shares of the whole. The top one goes first. */
const ORDER = { pointer: [0.11, 0.45], net: [0.18, 0.46], plate: [0.26, 0.46], hours: [0.36, 0.47], body: [0.46, 0.47], gears: [0.55, 0.45] } as const;

const part = (p: number, [from, long]: readonly [number, number] | readonly number[]) => Math.min(Math.max((p - from) / long, 0), 1);
/** Starts gently, and settles gently for longer. */
const ease = (x: number) => (x < 0.3 ? (x * x) / 0.3 / 1.7 * 2 : 1 - ((1 - x) ** 2 / 0.7 / 1.7) * 2);

interface Events {
  /** Something moved, so the scene has to be drawn again. */
  move(): void;
  /** It starts to open or close. */
  turn(open: boolean): void;
}

/** Takes the astrolabe apart and explains its parts, whose names stand on the arc. */
export function partsOf(controls: HTMLElement, frame: HTMLElement, arc: Arc, still: MediaQueryList, on: Events) {
  const list = controls.querySelector<HTMLElement>('[data-parts]')!;
  const texts = [...controls.querySelectorAll<HTMLElement>('[data-part-text]')];
  const layers = [...frame.querySelectorAll<HTMLElement | SVGElement>('[data-of]')];

  let open = false;
  let at = 0; // 0 closed, 1 open
  let running = 0;
  let last = 0;
  const row = arcRow(list, arc, still, () => open, (name) => choose(name));

  const lift = (): Lift => ({
    gears: APART.gears * ease(part(at, ORDER.gears)),
    body: APART.body * ease(part(at, ORDER.body)),
    hours: APART.hours * ease(part(at, ORDER.hours)),
    plate: APART.plate * ease(part(at, ORDER.plate)),
    net: APART.net * ease(part(at, ORDER.net)),
    pointer: APART.pointer * ease(part(at, ORDER.pointer)),
  });

  function step(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    at = open ? Math.min(at + dt / OPEN, 1) : Math.max(at - dt / CLOSE, 0);
    running = at === (open ? 1 : 0) ? 0 : requestAnimationFrame(step);
    settle();
  }
  function settle() {
    frame.classList.toggle('apart', at > 0);
    frame.classList.toggle('moving', !!running);
    on.move();
  }
  function set(next: boolean) {
    if (next === open) return;
    open = next;
    controls.classList.toggle('opened', open);
    frame.classList.toggle('opening', open);
    choose('');
    row.measure();
    on.turn(open);
    if (still.matches) {
      at = open ? 1 : 0;
      settle();
    } else if (!running) {
      last = performance.now();
      running = requestAnimationFrame(step);
    }
  }

  /** Explains a part, or none. The others dim. */
  function choose(name: string) {
    frame.classList.toggle('picked', !!name);
    frame.classList.toggle('starry', name === 'stars');
    for (const el of layers) el.classList.toggle('mine', el.dataset.of!.split(' ').includes(name));
    for (const el of texts) el.classList.toggle('told', el.dataset.partText === name);
    row.show(name);
  }

  return {
    lift,
    draw: row.draw,
    measure: row.measure,
    choose,
    toggle: () => set(!open),
    close: () => set(false),
    isOpen: () => open,
    /** Anything not fully closed. */
    isApart: () => at > 0,
    /** How far the view has moved back for it. */
    lean: () => ease(part(at, [0.1, 0.9])),
    /** The hour ring turns a little and back, like a lock. */
    lock: () => 11 * Math.sin(Math.PI * part(at, [0.02, 0.42])),
  };
}
