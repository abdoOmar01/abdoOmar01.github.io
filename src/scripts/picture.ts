import { mod, near } from '../lib/sky';
import { area, backwards, round, trace, type Line } from '../lib/shapes';
import type { Camera } from '../lib/view';

/**
 * Draws the astrolabe on one canvas, for phones and tablets.
 *
 * On computers the browser stacks the sheets of the stage in 3D. Each sheet then takes a large picture of its own in
 * graphics memory, and phones run out of it: they leave out parts of the sheets. Here the same sheets are read from the
 * page, with the colours and widths that the CSS gives them, and drawn one over the other. All of them are parallel, so
 * from the lowest to the highest is always the right order.
 */

type Colour = readonly [red: number, green: number, blue: number, alpha: number];
interface Blend { stops: { at: number; colour: Colour }[]; box: readonly [number, number, number, number] }
type Paint = Colour | Blend;
/** A group that is painted at a certain place in its sheet, such as the sun. */
type Mover = Element | null;

interface Shape {
  lines: Line[];
  fill: Paint | null;
  even: boolean;
  stroke: Colour | null;
  width: number;
  join: CanvasLineJoin;
  cap: CanvasLineCap;
  dash: number[];
  alpha: number;
  clips: Clip[];
  mover: Mover;
  /** Only what lies outside these lines is painted. */
  cut: Line[] | null;
  word: { text: string; x: number; y: number; down: number; turn: number; font: string } | null;
  key: string;
}
interface Clip { lines: Line[]; even: boolean }
interface Sheet {
  el: HTMLElement | SVGSVGElement;
  kind: 'drawing' | 'shade' | 'wave';
  shapes: Shape[];
  shown: boolean;
  alpha: number;
  seen: number; // the alpha as it is now, on its way to the other
  inBody: boolean;
  rises: boolean;
  stale: boolean;
  version: number;
}

/** Room around the frame, in the drawing's units: beside it for the crown when it is turned, and above for the glow. */
const MARGIN = { side: 84, end: 42 };
const RISE = 1100; // ms
const FADE = 300;
const WAVE = 1000;

/** The numbers in `rgb(1, 2, 3)`, `rgba(…)` or `color(srgb 0.1 0.2 0.3 / 0.5)`. */
function colourOf(css: string, light = 1): Colour | null {
  const n = css.replace(/^color\(srgb/, '').match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number);
  if (!n || n.length < 3) return null;
  const by = css.startsWith('color(') ? 255 : 1;
  const [r, g, b] = n.map((v) => Math.min(v * by * light, 255));
  return [r, g, b, n[3] ?? 1];
}
const css = ([r, g, b, a]: Colour, alpha: number) => `rgba(${r.toFixed(0)},${g.toFixed(0)},${b.toFixed(0)},${(a * alpha).toFixed(3)})`;
const number = (el: HTMLElement | SVGElement, name: string) => parseFloat(el.style.getPropertyValue(name)) || 0;

export function picture(canvas: HTMLCanvasElement, frame: HTMLElement, stage: HTMLElement, still: MediaQueryList) {
  const pen = canvas.getContext('2d')!;
  /** The brass and the sky plate, which often stay the same while the stars turn. */
  const under = document.createElement('canvas');
  const underPen = under.getContext('2d')!;
  /** For what has to be cut out before it is laid over the rest. */
  const side = document.createElement('canvas');
  const sidePen = side.getContext('2d')!;

  const plate = stage.querySelector<SVGSVGElement>('[data-plate]')!;
  const hours = stage.querySelector<SVGSVGElement>('[data-hours]')!;
  const body = stage.querySelector<HTMLElement>('[data-body]')!;
  const axles = [...stage.querySelectorAll<HTMLElement>('[data-axle]')];
  const sheets: Sheet[] = [...stage.querySelectorAll<HTMLElement | SVGSVGElement>('.layer')].map((el) => ({
    el, kind: el.matches('.shade') ? 'shade' : el.matches('.wave') ? 'wave' : 'drawing', shapes: [], shown: false, alpha: 1, seen: NaN,
    inBody: body.contains(el), rises: !!el.closest('.rise'), stale: true, version: 0,
  }));

  /* ---- Reading the sheets ---- */
  const traced = new Map<string, Line[]>();
  function linesOf(el: Element): Line[] {
    if (el.tagName === 'circle') return [round(+(el.getAttribute('cx') ?? 0), +(el.getAttribute('cy') ?? 0), +el.getAttribute('r')!)];
    const d = el.getAttribute('d') ?? '';
    let lines = traced.get(d);
    if (!lines) {
      if (traced.size > 600) traced.clear();
      traced.set(d, (lines = trace(d)));
    }
    return lines;
  }
  const IDLE = new DOMMatrix();
  function placed(el: Element, by: DOMMatrix) {
    const own = (el as SVGGraphicsElement).transform?.baseVal.consolidate()?.matrix;
    return own ? by.multiply(DOMMatrix.fromMatrix(own)) : by;
  }
  function moved(lines: Line[], m: DOMMatrix) {
    if (m.isIdentity) return lines;
    return lines.map((l) => {
      const out: Line = new Array(l.length);
      for (let i = 0; i < l.length; i += 2) [out[i], out[i + 1]] = [m.a * l[i] + m.c * l[i + 1] + m.e, m.b * l[i] + m.d * l[i + 1] + m.f];
      return out;
    });
  }
  /** All running the same way round, so that shapes that overlap can be filled as one. */
  const aligned = (lines: Line[]) => (area(lines) < 0 ? lines.map(backwards) : lines);
  /** Every shape in a group, as one. */
  function whole(el: Element, by = IDLE): Line[] {
    return [...el.children].flatMap((c) => (c.tagName === 'g' ? whole(c, placed(c, by)) : aligned(moved(linesOf(c), placed(c, by)))));
  }
  const linked = (sheet: Sheet, value: string | null) => {
    const id = value?.match(/#([\w-]+)/)?.[1];
    return id ? sheet.el.querySelector(`[id="${id}"]`) : null;
  };
  function clipsOf(sheet: Sheet, el: Element): Clip[] {
    const clip = linked(sheet, el.getAttribute('clip-path'));
    if (!clip) return [];
    return [...clipsOf(sheet, clip), { lines: whole(clip), even: clip.firstElementChild!.getAttribute('clip-rule') === 'evenodd' }];
  }
  function blendOf(fill: string, lines: Line[], light: number): Blend | null {
    const id = fill.match(/#([\w-]+)/)?.[1];
    const from = id && stage.querySelector(`[id="${id}"]`);
    if (!from) return null;
    const box = [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number];
    for (const l of lines) for (let i = 0; i < l.length; i += 2) {
      box[0] = Math.min(box[0], l[i]);
      box[1] = Math.min(box[1], l[i + 1]);
      box[2] = Math.max(box[2], l[i]);
      box[3] = Math.max(box[3], l[i + 1]);
    }
    return { box, stops: [...from.children].map((s) => ({ at: Number(s.getAttribute('offset') ?? 0), colour: colourOf(getComputedStyle(s).stopColor, light)! })) };
  }

  function read(sheet: Sheet) {
    sheet.stale = false;
    sheet.version++;
    sheet.shown = true;
    for (let el: Element | null = sheet.el; el && el !== stage; el = el.parentElement) if (getComputedStyle(el).display === 'none') sheet.shown = false;
    const own = getComputedStyle(sheet.el);
    sheet.alpha = Number(own.opacity);
    if (Number.isNaN(sheet.seen) || still.matches) sheet.seen = sheet.alpha;
    if (!sheet.shown || sheet.kind !== 'drawing') return;
    const light = Number(own.filter.match(/brightness\(([\d.]+)\)/)?.[1] ?? 1);
    const out: Shape[] = [];
    let groups = 0;

    /** A shape like the one before it joins it: one call to the canvas instead of many. */
    function add(shape: Omit<Shape, 'key'>, group: number, same: boolean) {
      const key = shape.word || (shape.fill && shape.stroke) || !same ? '' : JSON.stringify([group, shape.fill, shape.stroke, shape.width, shape.join, shape.cap, shape.dash, shape.alpha, shape.clips.length, shape.even]);
      const last = out.at(-1);
      if (key && last?.key === key && last.mover === shape.mover && last.cut === shape.cut) last.lines = last.lines.concat(shape.lines);
      else out.push({ ...shape, key });
    }
    function walk(el: Element, by: DOMMatrix, alpha: number, group: number, clips: Clip[], mover: Mover, cut: Line[] | null) {
      for (const child of el.children) {
        const tag = child.tagName;
        if (!/^(g|path|circle|use|text)$/.test(tag)) continue;
        const style = getComputedStyle(child);
        const opacity = Number(style.opacity);
        if (style.display === 'none' || !opacity) continue;
        const inside = child.hasAttribute('clip-path') ? [...clips, ...clipsOf(sheet, child)] : clips;
        if (tag === 'g') {
          const moves = child.hasAttribute('data-sun') || child.hasAttribute('data-sight');
          const mask = linked(sheet, child.getAttribute('mask'))?.querySelector('g');
          walk(child, moves ? by : placed(child, by), alpha * opacity, opacity < 1 ? ++groups : group, inside, moves ? child : mover, mask ? whole(mask) : cut);
          continue;
        }
        const at = placed(child, by);
        const base = { even: style.fillRule === 'evenodd', width: parseFloat(style.strokeWidth), join: style.strokeLinejoin as CanvasLineJoin, cap: style.strokeLinecap as CanvasLineCap, alpha: alpha * opacity, clips: inside, mover, cut };
        const faded = (c: Colour | null, by: string): Colour | null => c && [c[0], c[1], c[2], c[3] * Number(by)];
        if (tag === 'text') {
          const [x, y] = [Number(child.getAttribute('x')), Number(child.getAttribute('y'))];
          const p = at.transformPoint({ x, y });
          const size = parseFloat(style.fontSize);
          add({
            ...base, lines: [], fill: faded(colourOf(style.fill, light), style.fillOpacity), stroke: null, dash: [],
            word: { text: child.textContent!, x: p.x, y: p.y, down: parseFloat(child.getAttribute('dy') ?? '0') * size, turn: Math.atan2(at.b, at.a), font: `${style.fontWeight} ${size}px ${style.fontFamily}` },
          }, group, false);
          continue;
        }
        const lines = tag === 'use' ? moved(whole(linked(sheet, child.getAttribute('href'))!), at) : moved(linesOf(child), at);
        const fill = style.fill === 'none' ? null : style.fill.startsWith('url') ? blendOf(style.fill, lines, light) : faded(colourOf(style.fill, light), style.fillOpacity);
        const stroke = style.stroke === 'none' || !base.width ? null : faded(colourOf(style.stroke, light), style.strokeOpacity);
        if (!fill && !stroke) continue;
        const solid = ((fill ?? stroke) as Colour)[3] === 1;
        add({ ...base, lines: fill && !base.even ? aligned(lines) : lines, fill, stroke, dash: style.strokeDasharray === 'none' ? [] : style.strokeDasharray.split(',').map(parseFloat), word: null }, group, solid || group > 0);
      }
    }
    walk(sheet.el, IDLE, 1, 0, [], null, null);
    // The glow, the fill and the outline of the star net follow the same lines, which then need placing only once.
    const kept = new Map<string, Line[]>();
    const once = (lines: Line[]) => {
      const key = `${lines.length} ${area(lines)} ${lines.reduce((n, l) => n + l.length, 0)} ${lines[0]?.[0]}`;
      return kept.get(key) ?? (kept.set(key, lines), lines);
    };
    for (const shape of out) {
      shape.lines = once(shape.lines);
      shape.cut &&= once(shape.cut);
    }
    sheet.shapes = out;
  }

  /* ---- Drawing them ---- */
  let [fine, width, height, unit] = [1, 0, 0, 1];
  type Seen = ReturnType<Camera['sheet']>;
  type Pen = CanvasRenderingContext2D;

  /** The lines that each canvas holds at the moment. */
  const holds = new Map<Pen, { lines: Line[]; s: Seen; dx: number; dy: number }>();
  /** Lines as they are seen, in the canvas's own pixels. */
  function path(on: Pen, lines: Line[], s: Seen, dx = 0, dy = 0) {
    const now = holds.get(on);
    if (now?.lines === lines && now.s === s && now.dx === dx && now.dy === dy) return;
    holds.set(on, { lines, s, dx, dy });
    const [k, mx, my] = [unit * fine, (width * fine) / 2, (height * fine) / 2 - s.down * unit * fine];
    on.beginPath();
    for (const l of lines) {
      for (let i = 0; i < l.length; i += 2) {
        const [x, y] = [l[i] + dx, l[i + 1] + dy];
        const w = k / (s.wx * x + s.wy * y + s.w0);
        const [px, py] = [(s.xx * x + s.xy * y + s.x0) * w + mx, (s.yx * x + s.yy * y + s.y0) * w + my];
        if (i) on.lineTo(px, py);
        else on.moveTo(px, py);
      }
      if (l[0] === l[l.length - 2] && l[1] === l[l.length - 1]) on.closePath();
    }
  }
  /** Lays the canvas flat on the sheet, as it lies near one point of it. Lines and letters lean with it. */
  function lay(on: Pen, s: Seen, x: number, y: number, turn = 0, middle = true) {
    const k = unit * fine;
    const w = s.wx * x + s.wy * y + s.w0;
    const [px, py] = [(s.xx * x + s.xy * y + s.x0) / w, (s.yx * x + s.yy * y + s.y0) / w];
    const [a, c, b, d] = [(s.xx - px * s.wx) / w, (s.xy - px * s.wy) / w, (s.yx - py * s.wx) / w, (s.yy - py * s.wy) / w];
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const [e, f] = [px * k + (width * fine) / 2, (py - s.down) * k + (height * fine) / 2];
    const m = [(a * cos + c * sin) * k, (b * cos + d * sin) * k, (c * cos - a * sin) * k, (d * cos - b * sin) * k] as const;
    if (middle) on.setTransform(...m, e, f);
    // Keeps the drawing's own coordinates.
    else on.setTransform(...m, e - m[0] * x - m[2] * y, f - m[1] * x - m[3] * y);
  }
  const flat = (on: Pen) => on.setTransform(1, 0, 0, 1, 0, 0);

  function paint(on: Pen, shape: Shape, s: Seen, alpha: number) {
    const a = shape.alpha * alpha;
    let [dx, dy] = [0, 0];
    if (shape.mover) [dx, dy] = (shape.mover.getAttribute('transform')?.match(/-?[\d.]+/g) ?? [0, 0]).map(Number);
    if (shape.word) {
      const { text, x, y, down, turn, font } = shape.word;
      lay(on, s, x + dx, y + dy, turn);
      on.font = font;
      on.fillStyle = css(shape.fill as Colour, a);
      on.fillText(text, 0, down);
      return flat(on);
    }
    if (shape.clips.length) on.save();
    for (const clip of shape.clips) {
      path(on, clip.lines, s);
      on.clip(clip.even ? 'evenodd' : 'nonzero');
    }
    path(on, shape.lines, s, dx, dy);
    if (shape.fill) {
      if ('stops' in shape.fill) {
        const [x, y, X, Y] = shape.fill.box;
        lay(on, s, 0, 0, 0, false);
        // It runs from corner to corner of the shape's box, and its stripes lean with the box.
        on.transform(X - x, 0, 0, Y - y, x, y);
        const blend = on.createLinearGradient(0, 0, 1, 1);
        for (const stop of shape.fill.stops) blend.addColorStop(stop.at, css(stop.colour, a));
        on.fillStyle = blend;
      } else on.fillStyle = css(shape.fill, a);
      on.fill(shape.even ? 'evenodd' : 'nonzero');
      flat(on);
    }
    if (shape.stroke) {
      lay(on, s, 0, 0);
      on.lineWidth = shape.width;
      on.lineJoin = shape.join;
      on.lineCap = shape.cap;
      on.setLineDash(shape.dash);
      on.strokeStyle = css(shape.stroke, a);
      on.stroke();
      flat(on);
    }
    if (shape.clips.length) on.restore();
  }

  function paintSheet(on: Pen, sheet: Sheet, s: Seen, alpha: number) {
    if (sheet.kind === 'shade') {
      lay(on, s, 0, 0);
      const dark = on.createRadialGradient(0, 0, 0, 0, 0, 580);
      dark.addColorStop(0.72, `rgba(0,0,0,${0.8 * alpha})`);
      dark.addColorStop(1, 'rgba(0,0,0,0)');
      on.fillStyle = dark;
      on.fillRect(-580, -580, 1160, 1160);
      return flat(on);
    }
    for (let i = 0; i < sheet.shapes.length; i++) {
      const shape = sheet.shapes[i];
      if (!shape.cut) {
        paint(on, shape, s, alpha);
        continue;
      }
      sidePen.globalCompositeOperation = 'source-over';
      sidePen.clearRect(0, 0, side.width, side.height);
      for (; sheet.shapes[i]?.cut === shape.cut; i++) paint(sidePen, sheet.shapes[i], s, 1);
      i--;
      sidePen.globalCompositeOperation = 'destination-out';
      sidePen.fillStyle = '#000';
      path(sidePen, shape.cut, s);
      sidePen.fill();
      on.globalAlpha = alpha;
      on.drawImage(side, 0, 0);
      on.globalAlpha = 1;
    }
  }

  /** The part of the axles between two heights. */
  function paintAxles(cam: Camera, from: number, to: number) {
    for (const el of axles) {
      const [x, y, top, show] = [number(el, '--x'), number(el, '--y'), number(el, '--z'), number(el, '--show')];
      const [low, high] = [Math.max(top - number(el, '--long') * 100, from), Math.min(top, to)];
      if (low >= high || !show || !apart) continue;
      const k = unit * fine;
      const [a, b] = [cam.at(x, y, low), cam.at(x, y, high)];
      const thick = 4 * cam.scale * k;
      const [ax, ay, by] = [a.x * k + (width * fine) / 2, a.y * k + (height * fine) / 2, b.y * k + (height * fine) / 2];
      const metal = pen.createLinearGradient(ax - thick, 0, ax + thick, 0);
      for (const [at, c] of [[0, '#6b5127'], [0.4, '#ecd49c'], [1, '#8f6f3a']] as const) metal.addColorStop(at, c);
      pen.globalAlpha = show * axleSeen;
      pen.fillStyle = metal;
      pen.fillRect(ax - thick, by, thick * 2, ay - by + 0.5);
      pen.globalAlpha = 1;
    }
  }

  /* ---- Keeping it up to date ---- */
  let cam: Camera | undefined;
  let state = ''; // of the frame, which the CSS depends on
  let apart = false;
  let axleSeen = 1;
  let plateStyle = '';
  let underKey = '';
  let hourTurn = NaN;
  let waveFrom = -Infinity;
  let start = 0;
  let last = 0;
  let running = 0;
  let fresh = false; // drawn since the last frame of its own

  const watch = new MutationObserver((changes) => {
    for (const { target } of changes) {
      const sheet = sheets.find((s) => s.el.contains(target));
      // What moves is asked for its place on every frame.
      if (sheet && !(target as Element).matches('[data-sun], [data-sight]')) sheet.stale = true;
    }
    again();
  });

  function again() {
    if (!running && cam) running = requestAnimationFrame(() => {
      running = 0;
      if (!fresh) draw(cam!);
      else again();
      fresh = false;
    });
  }

  function draw(next: Camera) {
    if (!width) return void (cam = next);
    cam = next;
    fresh = true;
    const now = performance.now();
    const dt = Math.min(now - last, 50);
    last = now;
    start ||= now;
    let busy = false;

    const seenAs = [...frame.classList].filter((c) => /^(apart|picked|praying|opening|lit-net|lit-whole)$/.test(c)).join();
    if (seenAs !== state) {
      if (seenAs.includes('opening') && !state.includes('opening') && !still.matches) waveFrom = now + 50;
      state = seenAs;
      apart = seenAs.includes('apart');
      for (const sheet of sheets) sheet.stale = true;
    }
    const plateNow = `${plate.style.getPropertyValue('--light')} ${plate.style.getPropertyValue('--g')}`;
    const plateChanged = plateNow !== plateStyle;
    plateStyle = plateNow;

    const risen = still.matches ? 1 : Math.min((now - start) / RISE, 1);
    const up = 1 - (1 - risen) ** 3;
    if (risen < 1) busy = true;

    const lift = number(body, '--z');
    const order = sheets.flatMap((sheet) => {
      if (sheet.stale || (plateChanged && sheet.el === plate)) read(sheet);
      if (!sheet.shown || sheet.kind === 'wave') return [];
      if (sheet.seen !== sheet.alpha) {
        const step = dt / FADE;
        sheet.seen += Math.min(Math.max(sheet.alpha - sheet.seen, -step), step);
        if (sheet.seen !== sheet.alpha) busy = true;
      }
      let a = number(sheet.el, '--a');
      if (sheet.el === hours) {
        // It comes round gently when another city is chosen.
        const left = near(a - hourTurn);
        if (Number.isNaN(hourTurn) || still.matches || frame.classList.contains('moving') || Math.abs(left) < 0.4) hourTurn = a;
        else {
          hourTurn = mod(hourTurn + left * (1 - Math.exp(-dt / 110)));
          busy = true;
        }
        a = hourTurn;
      }
      const z = number(sheet.el, '--z') + (sheet.inBody ? lift : 0) - (sheet.rises ? 130 * (1 - up) : 0);
      const alpha = sheet.seen * (sheet.rises ? up : 1);
      return alpha > 0.004 ? [{ sheet, z, a, alpha }] : [];
    }).sort((p, q) => p.z - q.z);
    axleSeen = sheets.find((s) => s.el.matches('.wheel'))!.seen;

    // Up to the sky plate, nothing changes while only the stars turn.
    const split = apart ? 0 : order.findIndex(({ sheet }) => sheet.el === plate) + 1;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    if (split) {
      const s = cam.sheet(0);
      const key = [s.xx, s.yx, s.w0, s.down, canvas.width, ...order.slice(0, split).flatMap(({ sheet, z, a, alpha }) => [sheet.version, z, a.toFixed(2), alpha])].join();
      if (key !== underKey) {
        underKey = key;
        underPen.clearRect(0, 0, under.width, under.height);
        for (const { sheet, z, a, alpha } of order.slice(0, split)) paintSheet(underPen, sheet, cam.sheet(z, a), alpha);
      }
      pen.drawImage(under, 0, 0);
    }
    let below = -1e4;
    for (const { sheet, z, a, alpha } of order.slice(split)) {
      if (apart) paintAxles(cam, below, z);
      below = z;
      paintSheet(pen, sheet, cam.sheet(z, a, number(sheet.el, '--x'), number(sheet.el, '--y')), alpha);
    }
    if (apart) paintAxles(cam, below, 1e4);

    const wave = (now - waveFrom) / WAVE;
    if (wave < 1) {
      busy = true;
      if (wave > 0) {
        const eased = 1 - (1 - wave) ** 2;
        const s = cam.sheet(number(stage.querySelector<SVGElement>('[data-wave]')!, '--z'));
        path(pen, [round(0, 0, 470 * (0.04 + 1.21 * eased))], s);
        lay(pen, s, 0, 0);
        pen.lineWidth = 7 * (0.04 + 1.21 * eased);
        pen.strokeStyle = `rgba(216,255,247,${0.9 * (1 - eased)})`;
        pen.stroke();
        flat(pen);
      }
    }
    if (busy) again();
  }

  for (const p of [pen, underPen, sidePen]) p.textAlign = 'center';
  // A phone may drop the canvases while the page is in the background. They come back empty.
  for (const c of [canvas, under, side]) {
    c.addEventListener('contextrestored', () => {
      underKey = '';
      holds.clear();
      for (const p of [pen, underPen, sidePen]) p.textAlign = 'center';
      if (cam) draw(cam);
    });
  }
  watch.observe(stage, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'd', 'transform'] });

  return {
    draw,
    measure(unitPixels: number) {
      unit = unitPixels;
      [width, height] = [frame.clientWidth + 2 * MARGIN.side * unit, frame.clientHeight + 2 * MARGIN.end * unit];
      fine = Math.min(devicePixelRatio, 3);
      Object.assign(canvas.style, { left: `${-MARGIN.side * unit}px`, top: `${-MARGIN.end * unit}px`, width: `${width}px`, height: `${height}px` });
      for (const c of [canvas, under, side]) {
        c.width = Math.round(width * fine);
        c.height = Math.round(height * fine);
      }
      for (const p of [pen, underPen, sidePen]) p.textAlign = 'center';
      underKey = '';
      // The widths of lines depend on the width of the page, and the letters on the site's own font.
      for (const sheet of sheets) sheet.stale = true;
      if (cam) draw(cam);
    },
  };
}
