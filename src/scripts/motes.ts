import { mod, near, rad } from '../lib/sky';
import { LEVEL, type Camera } from '../lib/view';

/** How many motes drift in the light, on wide screens and on phones. */
const COUNT = { wide: 70, phone: 30 };
/** Brightest a mote gets, 0 to 1. */
const BRIGHT = 0.95;
/** The light's radius in the drawing's units, a little inside the edge of the net. */
const RADIUS = 368;

const random = (from: number, to: number) => from + Math.random() * (to - from);
const fresh = (life: number) => ({
  life, // 0 on the sky plate, 1 at the net
  r: Math.sqrt(Math.random()) * RADIUS,
  a: random(0, 360),
  climb: 1 / random(7, 14), // part of the way up in one second
  drift: random(-3, 3), // degrees per second
  size: random(9, 19),
});

/** Motes of light rising from the sky plate to the star net, swept round when the net turns. */
export function motes(canvas: HTMLCanvasElement, still: MediaQueryList) {
  const pen = canvas.getContext('2d')!;
  const all = Array.from({ length: COUNT.wide }, () => fresh(Math.random()));
  let cam: Camera | undefined;
  let [low, high]: number[] = [LEVEL.plate, LEVEL.net]; // the light goes from one to the other
  let turn = NaN; // of the net, in degrees
  let turned = 0; // since the last frame
  let wind = 0; // how fast the motes are carried round, in degrees per second
  let [width, height, unit, fine] = [0, 0, 1, 1];
  let [seen, running, last] = [false, 0, 0];

  const spark = document.createElement('canvas');
  spark.width = spark.height = 32;
  const brush = spark.getContext('2d')!;
  const glow = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
  for (const [at, colour] of [[0, '#fff'], [0.14, '#e2fff9'], [0.26, '#8df0dc80'], [0.55, '#8df0dc22'], [1, '#8df0dc00']] as const) glow.addColorStop(at, colour);
  brush.fillStyle = glow;
  brush.fillRect(0, 0, 32, 32);

  function frame(now: number) {
    running = requestAnimationFrame(frame);
    // Every picture makes the browser put the whole scene together again, so slow drifting gets half as many.
    if (now - last < 28 && !turned && Math.abs(wind) < 15) return;
    const dt = Math.min((now - last) / 1000, 0.05) || 1 / 60;
    last = now;
    // Turning the net picks the motes up quickly; they calm down slowly.
    const pull = Math.min(Math.max(turned / dt, -150), 150);
    wind += (pull - wind) * (1 - Math.exp(-(Math.abs(pull) > Math.abs(wind) ? 7 : 1.3) * dt));
    turned = 0;

    pen.setTransform(fine, 0, 0, fine, (width * fine) / 2, (height * fine) / 2);
    pen.clearRect(-width / 2, -height / 2, width, height);
    const count = width < 544 ? COUNT.phone : COUNT.wide;
    for (let i = 0; i < count; i++) {
      const m = all[i];
      m.life += m.climb * dt;
      if (m.life >= 1) Object.assign(m, fresh(0));
      m.a = mod(m.a + (m.drift + wind * (0.25 + 0.75 * m.life)) * dt, 360);
      if (!cam) continue;
      const p = cam.at(m.r * Math.cos(rad(m.a)), m.r * Math.sin(rad(m.a)), low + m.life * (high - low));
      pen.globalAlpha = BRIGHT * Math.sin(Math.PI * m.life);
      pen.drawImage(spark, p.x * unit - m.size / 2, p.y * unit - m.size / 2, m.size, m.size);
    }
  }

  /** Runs only while it can be seen, and never for people who asked for less motion. */
  function update() {
    const wanted = seen && !document.hidden && !still.matches;
    if (wanted && !running) {
      last = performance.now();
      running = requestAnimationFrame(frame);
    } else if (!wanted && running) {
      cancelAnimationFrame(running);
      running = 0;
    }
    if (still.matches) pen.clearRect(-width, -height, width * 2, height * 2);
  }
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    update();
  }).observe(canvas);
  document.addEventListener('visibilitychange', update);
  still.addEventListener('change', update);

  return {
    /** The view and the turn of the net as they are drawn now. */
    look(camera: Camera, net: number, from: number, to: number) {
      [cam, low, high] = [camera, from, to];
      if (!Number.isNaN(turn)) turned += near(net - turn);
      turn = net;
    },
    measure(frame: HTMLElement, unitPixels: number) {
      [width, height, unit, fine] = [frame.clientWidth, frame.clientHeight, unitPixels, Math.min(devicePixelRatio, 2)];
      canvas.width = width * fine;
      canvas.height = height * fine;
    },
  };
}
