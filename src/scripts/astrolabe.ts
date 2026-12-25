import { daylight, directionLine, DISC, EDGE, engrave, plate, type Point, reach, starPoint, sunPoint } from '../lib/astrolabe';
import { axleTurn, litPart, moonAge, pitch, TRAIN } from '../lib/gears';
import { figures } from '../lib/figures';
import { hijriMonths, hijriNow, moonPath } from '../lib/hijri';
import { PRAYERS, qiblaFrom, type Prayer } from '../lib/prayers';
import { EASTWARD, guessPlace, nameIn } from '../lib/places';
import { deg, heightOf, mod, near, nextChange, rad, siderealAngle, sunAt, SUN_HORIZON, sunTimes, TURN_PER_HOUR, type Place } from '../lib/sky';
import { STARS, type StarName } from '../lib/stars';
import { BACK, camera, FLAT, gearLevel, LEVEL, SPAN, START, TILT_MAX, TILT_MIN } from '../lib/view';
import { placeArc } from './arc';
import { cityDial } from './cities';
import { motes } from './motes';
import { placeNames } from './names';
import { partsOf } from './parts';
import { picture } from './picture';
import { prayersOf } from './prayers';
import type { Words } from '../i18n/ui';
import { SITE } from '../site';


/** Something that eases back to zero, like a part with a little weight. */
class Spring {
  value = 0;
  speed = 0;
  step(dt: number) {
    this.speed += (-this.value * 90 - this.speed * 17) * dt;
    this.value += this.speed * dt;
    if (Math.abs(this.value) < 0.02 && Math.abs(this.speed) < 0.2) this.value = this.speed = 0;
    return this.value !== 0;
  }
}

/** Runs the astrolabe: the real sky, turning the whole or only the star net by hand, choosing projects by their star, and moving through the day. */
export function setupAstrolabe(root: HTMLElement, text: Words) {
  const find = <T extends Element>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const stage = find<HTMLElement>('stage');
  const frame = find<HTMLElement>('frame');
  const netLayer = find<SVGElement>('net');
  const arm = find<SVGElement>('arm');
  const sight = find<SVGGElement>('sight');
  const sunMark = find<SVGGElement>('sun');
  const hourRing = find<SVGElement>('hours');
  const plateLayer = find<SVGElement>('plate');
  const [down, up, foot] = [find<SVGPathElement>('down'), find<SVGPathElement>('up'), find<SVGCircleElement>('foot')];
  const flag = find<HTMLElement>('flag');
  const spots = [...root.querySelectorAll<HTMLAnchorElement>('[data-spot-for]')];
  const labels = spots.map((s) => s.querySelector<HTMLElement>('[data-name]')!);
  const panels = [...root.querySelectorAll<HTMLElement>('[data-panel]')];
  const clock = find<HTMLTimeElement>('clock');
  const dateText = find<HTMLElement>('date');
  const hijriText = find<HTMLElement>('hijri');
  const moon = find<SVGPathElement>('moon');
  const dial = find<HTMLElement>('dial');
  const band = find<SVGGElement>('band');
  const sunText = find<HTMLElement>('sun-times');
  const [hintView, hintTime] = [find<HTMLElement>('hint-view'), find<HTMLElement>('hint-time')];
  const [before, after] = [find<HTMLElement>('previous-name'), find<HTMLElement>('next-name')];
  const placeName = find<HTMLElement>('place-name');
  const playButton = find<HTMLButtonElement>('play');
  const nowButton = find<HTMLButtonElement>('now');
  const resetButton = find<HTMLButtonElement>('reset');
  const placeButton = find<HTMLButtonElement>('place');
  const clockThere = find<HTMLElement>('clock-there');
  const [months, monthMarks] = [find<SVGGElement>('months'), find<SVGPathElement>('month-marks')];
  /** 1 where the text runs to the right, -1 in Arabic. */
  const way = text.dir === 'rtl' ? -1 : 1;
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const starNames = spots.map((s) => s.dataset.spotFor as StarName);
  const stars = starNames.map((name) => ({ ...STARS[name], at: starPoint(STARS[name]) }));
  const dots = Object.keys(STARS).map((name) => ({ star: STARS[name as StarName], el: netLayer.querySelector(`[data-dot="${name}"]`)! }));

  const names = placeNames(labels);
  const arc = placeArc(find<SVGGElement>('arc'), find<SVGPathElement>('fan'), [...root.querySelectorAll<HTMLElement>('[data-item]')]);
  const cities = cityDial(find<HTMLElement>('place').parentElement!, find<HTMLElement>('cities'), [find<HTMLElement>('west'), find<HTMLElement>('east')], find<SVGPathElement>('rail'), EASTWARD, arc, still, {
    pass(next) {
      clockThere.textContent = shown().toLocaleTimeString(text.locale, { timeZone: next.zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    },
    arrive(next) {
      setPlace(next);
      showTime({ ease: true });
    },
    close() {
      placeButton.setAttribute('aria-expanded', 'false');
      arc.measure(frame, unit);
      draw();
      placeButton.focus({ preventScroll: true });
    },
  });
  const core = find<HTMLButtonElement>('core');
  const playInside = find<HTMLButtonElement>('play-inside');
  const clockInside = find<HTMLElement>('clock-inside');
  const placesThere = [...root.querySelectorAll<HTMLElement>('[data-place-there]')];
  const [rim, wave] = [find<SVGElement>('rim'), find<SVGElement>('wave')];
  const glows = [...root.querySelectorAll<SVGElement>('[data-glow]')];
  const wheels = [...root.querySelectorAll<SVGElement>('[data-wheel]')].map((el) => ({ el, wheel: TRAIN[+el.dataset.wheel!], level: +el.dataset.level! }));
  const axles = [...root.querySelectorAll<HTMLElement>('[data-axle]')];
  const [body, moonDial] = [find<HTMLElement>('body'), find<SVGElement>('dialplate')];
  const [moonLit, moonHand] = [find<SVGPathElement>('lit'), find<SVGPathElement>('age')];
  const parts = partsOf(find<HTMLElement>('controls'), frame, arc, still, {
    move: () => draw(),
    turn(open) {
      core.setAttribute('aria-expanded', String(open));
      core.setAttribute('aria-label', open ? text.closeUp : text.openUp);
      if (open) {
        if (cities.isOpen()) cities.finish();
        prayers.close();
        // Parts lie too close together when seen from above.
        if (!parts.isApart()) lean = Math.max(56 - view.tilt, 0);
        frame.classList.remove('new');
        try { localStorage.setItem('opened', '1'); } catch { /* private window */ }
      } else {
        // Closed, the view may not lean as far as it could with the parts apart.
        const back = Math.max(TILT_MIN - view.tilt, 0);
        view.tilt += back;
        lean -= back;
      }
    },
  });
  const ask = find<HTMLButtonElement>('ask');
  const nowThere = find<HTMLButtonElement>('now-there');
  const qiblaName = find<HTMLElement>('qibla-name');
  let qiblaEnd: Point | null = null; // where its line ends on the plate
  const prayers = prayersOf(find<HTMLElement>('controls'), frame, arc, still, text, {
    go(to) {
      stopPlaying();
      ahead = to.getTime() - Date.now() + 500;
      showTime({ ease: true });
    },
    turn: () => showTime(),
  });
  let lean = 0; // how much further back the view leans when all is apart
  const dust = motes(find<HTMLCanvasElement>('motes'), still);
  /** Phones and tablets get one drawing instead of the browser's 3D sheets. The CSS asks the same question. */
  const handheld = matchMedia('(pointer: coarse), (max-width: 36rem)');
  let drawing: ReturnType<typeof picture> | undefined;

  let place: Place = guessPlace(Intl.DateTimeFormat().resolvedOptions().timeZone, SITE.place);
  let ahead = 0; // how far the shown time is from now, in ms
  let selected = 0;
  let sky = 0; // turn of the star net at the shown time
  const netEase = new Spring(); // what is left of a jump in time
  const armEase = new Spring(); // pointer's distance from its star
  const sightEase = new Spring();
  const turnEase = new Spring(); // what is left of a turn back to the starting view
  const tiltEase = new Spring();
  const eases = [netEase, armEase, sightEase, turnEase, tiltEase];

  /* ---- Drawing ---- */
  const view = { ...START };
  const spin = { turn: 0, tilt: 0, net: 0 }; // speed left after letting go, in degrees per second
  let [unit, room, top] = [1, 1, 0]; // pixels per unit, height of the frame, top of the beam
  let cam = camera(view);
  let [plateAt, netAt, armAt]: number[] = [LEVEL.plate, LEVEL.net, LEVEL.pointer]; // heights as they are now
  let ageDrawn = NaN;
  let ringTurn = NaN; // of the hour ring
  const netTurn = () => sky + netEase.value;
  const armTurn = () => netTurn() - stars[selected].ra + armEase.value;

  /** Moves a drawn part, but only when it shows, since each move repaints its layer. */
  function move(part: SVGGElement, x: number, y: number, least = 0.05) {
    const [px, py] = (part.dataset.at ?? '1e9,1e9').split(',').map(Number);
    if (Math.hypot(px - x, py - y) < least) return;
    part.dataset.at = `${x},${y}`;
    part.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
  }

  function draw() {
    const turn = netTurn();
    const [c, s] = [Math.cos(rad(turn)), Math.sin(rad(turn))];
    const risen = parts.isApart() ? parts.lift() : FLAT;
    const seen = { turn: view.turn + turnEase.value, tilt: view.tilt + tiltEase.value + (parts.isApart() ? lean * parts.lean() : 0) };
    [plateAt, netAt, armAt] = [LEVEL.plate + risen.plate, LEVEL.net + risen.net, LEVEL.pointer + risen.pointer];
    cam = camera(seen, room, risen);
    dust.look(cam, turn, plateAt, netAt);
    if (arc.draw(cam)) {
      cities.draw();
      parts.draw();
      prayers.draw();
    }
    const set = (el: HTMLElement | SVGElement, name: string, value: string) => {
      if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    };
    set(stage, '--turn', `${seen.turn.toFixed(2)}deg`);
    set(stage, '--tilt', `${seen.tilt.toFixed(2)}deg`);
    set(stage, '--scale', cam.scale.toFixed(4));
    set(stage, '--lift', cam.lift.toFixed(2));
    set(plateLayer, '--z', (plateAt + 0.8).toFixed(1));
    set(netLayer, '--z', netAt.toFixed(1));
    set(arm, '--z', armAt.toFixed(1));
    set(hourRing, '--z', (risen.hours + 0.6).toFixed(1));
    set(hourRing, '--a', `${(ringTurn + (parts.isApart() ? parts.lock() : 0)).toFixed(2)}deg`);
    glows.forEach((el, i) => set(el, '--z', (plateAt + ((netAt - plateAt) * (28 + i * 30)) / 150).toFixed(1)));
    if (qiblaEnd && prayers.isOpen()) {
      const q = cam.at(...qiblaEnd, plateAt);
      set(qiblaName, '--px', q.x.toFixed(2));
      set(qiblaName, '--py', q.y.toFixed(2));
    }
    const pin = cam.at(0, 0, armAt);
    set(core, '--px', pin.x.toFixed(2));
    set(core, '--py', pin.y.toFixed(2));
    set(body, '--z', risen.body.toFixed(1));
    if (parts.isApart()) {
      set(rim, '--z', (risen.hours + 0.5).toFixed(1));
      set(wave, '--z', netAt.toFixed(1));
      const free = Math.min(risen.plate / 60, 1).toFixed(2);
      for (const { el, level } of wheels) set(el, '--z', gearLevel(level, risen.gears).toFixed(1));
      set(moonDial, '--z', (gearLevel(2, risen.gears) + 2).toFixed(1));
      axles.forEach((el, i) => {
        // The one in the middle turns the stars and the gears; it goes all the way up.
        const top = i ? gearLevel(Math.min(i, 2), risen.gears) : armAt;
        set(el, '--turn', `${seen.turn.toFixed(2)}deg`);
        set(el, '--z', top.toFixed(1));
        set(el, '--show', i ? '1' : Math.min(risen.pointer / 80, 1).toFixed(2));
        set(el, '--long', ((top - BACK) / 100).toFixed(3));
      });
      set(plateLayer, '--g', free);
      drawTrain(turn);
    }
    set(netLayer, '--a', `${turn.toFixed(3)}deg`);
    set(arm, '--a', `${armTurn().toFixed(3)}deg`);
    move(sight, 0, -reach(stars[selected].dec) - sightEase.value);

    const seats = stars.map(({ at: [x, y] }, i) => {
      const [px, py] = [x * c - y * s, x * s + y * c];
      const p = cam.at(px, py, netAt);
      set(spots[i], '--px', p.x.toFixed(2));
      set(spots[i], '--py', p.y.toFixed(2));
      if (i === selected) {
        // One beam: down to the star's place on the sky plate, and up to its name.
        const f = cam.at(px, py, plateAt);
        down.setAttribute('d', `M${f.x.toFixed(1)} ${f.y.toFixed(1)}L${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
        up.setAttribute('d', `M${p.x.toFixed(1)} ${p.y.toFixed(1)}V${top.toFixed(1)}`);
        foot.setAttribute('cx', f.x.toFixed(1));
        foot.setAttribute('cy', f.y.toFixed(1));
        flag.classList.toggle('flip', way * p.x > SPAN * 0.12 === way > 0);
        set(flag, '--px', p.x.toFixed(2));
      }
      return { x: p.x * unit, y: p.y * unit };
    });
    names.place(seats, selected);
    if (handheld.matches) drawing?.draw(cam);
  }

  /** The gears follow the axle, and the axle follows the star net. */
  function drawTrain(turn: number) {
    // What is left of a jump in time still has to be turned back, by the wheels too.
    const time = shown().getTime() + (netEase.value / TURN_PER_HOUR) * 36e5;
    const axle = axleTurn(time, turn);
    for (const { el, wheel } of wheels) el.style.setProperty('--a', `${mod(axle * wheel.ratio + wheel.offset).toFixed(2)}deg`);
    const age = moonAge(time);
    if (Math.abs(age - ageDrawn) < 0.0008) return;
    ageDrawn = age;
    moonLit.setAttribute('d', litPart(age, 38));
    // The last of an odd number of meshes turns against the axle, and the hand is fixed to it.
    moonHand.setAttribute('transform', `rotate(${(-age * 360).toFixed(1)})`);
  }

  let running = 0;
  let last = 0;
  function tick(now: number) {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    const busy = [...eases.map((s) => s.step(dt)), glide(dt)].some(Boolean);
    if (spin.net) showSoon(now);
    else draw();
    if (!busy) rest();
    running = busy ? requestAnimationFrame(tick) : 0;
  }
  /** Keeps turning a little after it is let go, then comes to rest. */
  function glide(dt: number) {
    if (held !== null || (!spin.turn && !spin.tilt && !spin.net)) return false;
    view.turn += spin.turn * dt;
    view.tilt = Math.min(Math.max(view.tilt + spin.tilt * dt, TILT_MIN), TILT_MAX);
    ahead += (spin.net * dt * 36e5) / TURN_PER_HOUR;
    const slow = Math.exp(-5 * dt);
    spin.turn = Math.abs(spin.turn) > 1 ? spin.turn * slow : 0;
    spin.tilt = Math.abs(spin.tilt) > 1 ? spin.tilt * slow : 0;
    spin.net = Math.abs(spin.net) > 1 ? spin.net * slow : 0;
    return true;
  }
  function settle() {
    if (still.matches) {
      for (const s of eases) s.value = s.speed = 0;
      spin.turn = spin.tilt = spin.net = 0;
      draw();
      rest();
    } else if (!running) {
      last = performance.now();
      running = requestAnimationFrame(tick);
    }
  }

  /** The clock is lit while the star net is being turned. */
  function rest() {
    if (held === null) root.classList.remove('timing');
  }

  /* ---- Time and place ---- */
  const shown = () => new Date(Date.now() + ahead);
  let zoned: Intl.DateTimeFormat;
  let time: Intl.DateTimeFormat;
  let day: Intl.DateTimeFormat;
  function setPlace(next: Place) {
    place = next;
    const base = { timeZone: next.zone } as const;
    zoned = new Intl.DateTimeFormat('en-US', { ...base, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
    time = new Intl.DateTimeFormat(text.locale, { ...base, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    day = new Intl.DateTimeFormat(text.locale, { ...base, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const qibla = qiblaFrom(next);
    const line = qibla === null ? null : directionLine(next.lat, qibla);
    qiblaEnd = line && line.end;
    qiblaName.hidden = !line;
    qiblaName.textContent = text.qibla.replace('{angle}', figures(Math.round(qibla ?? 0), text.lang));
    plateLayer.innerHTML = DISC + plate(next.lat, text) + (line ? `<g class="qibla"><path class="glow" d="${line.d}"/><path d="${line.d}"/><circle class="tip" cx="${line.end[0]}" cy="${line.end[1]}" r="9"/></g>` : '');
    placeName.textContent = nameIn(next, text.lang);
    for (const el of placesThere) el.textContent = nameIn(next, text.lang);
  }
  /** The wall clock in the chosen place. */
  function wall(date: Date) {
    const part = Object.fromEntries(zoned.formatToParts(date).map((p) => [p.type, Number(p.value)]));
    return { ...part, minutes: part.hour * 60 + part.minute } as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'minutes', number>;
  }

  let worded = 0; // when the words were last updated
  let late = 0; // timer for the last update of a row
  let light = NaN;
  let dayShown = '';
  let ringShown = 0; // the Hijri month the ring was drawn for
  /** `quick` leaves out the words, for frames in between. */
  function showTime({ ease = false, quick = false } = {}) {
    const date = shown();
    const before = netTurn();
    sky = siderealAngle(date, place.lon);
    netEase.value = ease ? near(before - sky) : netEase.value;

    const sun = sunAt(date);
    const w = wall(date);
    const [x, y] = sunPoint(sun.lon);
    move(sunMark, x, y, 0.4);
    // The hour ring is set so that the sun always points at the clock time of the place.
    const ring = near(sky - sun.ra - (w.minutes / 4 + 180));
    if (!(Math.abs(ring - ringTurn) < 0.05)) ringTurn = ring;
    const height = heightOf(sun, place.lat, sky);
    const glow = 0.07 + 0.2 * Math.min(Math.max((height + 8) / 30, 0), 1);
    if (!(Math.abs(glow - light) < 0.012)) plateLayer.style.setProperty('--light', (light = glow).toFixed(3));
    draw();
    if (ease) settle();
    if (quick) return;
    clearTimeout(late);

    for (const { star, el } of dots) el.classList.toggle('set', !nextChange(star, place.lat, sky).up);
    stars.forEach((star, i) => spots[i].classList.toggle('set', !nextChange(star, place.lat, sky).up));

    const clockText = time.format(date);
    clock.textContent = clockThere.textContent = clockInside.textContent = clockText;
    clock.dateTime = date.toISOString();
    dateText.textContent = day.format(date);
    dial.setAttribute('aria-valuenow', String(w.minutes));
    dial.setAttribute('aria-valuetext', clockText);
    const h = hijriNow(new Date(w.year, w.month - 1, w.day, w.hour, w.minute), height > SUN_HORIZON, SITE.hijriAdjust);
    hijriText.textContent = figures(`${h.day} ${text.hijriMonths[h.month - 1]} ${h.year}`, text.lang);
    if (text.ring.calendar === 'hijri' && ringShown !== h.year * 12 + h.month) {
      ringShown = h.year * 12 + h.month;
      const drawn = engrave(hijriMonths(new Date(w.year, w.month - 1, w.day), h, text.ring.months, SITE.hijriAdjust));
      months.innerHTML = drawn.names;
      monthMarks.setAttribute('d', drawn.marks);
    }
    moon.setAttribute('d', moonPath(h.day, 9));
    nowButton.hidden = nowThere.hidden = ahead === 0;
    hintTime.hidden = ahead !== 0;
    const today = `${place.name} ${w.year}-${w.month}-${w.day}`;
    if (today !== dayShown) {
      dayShown = today;
      showDay(new Date(date.getTime() + (720 - w.minutes) * 60_000));
      prayers.setDay(w, place, h.month === 9, (d) => wall(d).minutes, (d) => time.format(d));
    }
    prayers.tell(date);
    describe();
  }

  /** For many changes in a row: draws every one, and updates the words about 11 times a second. */
  function showSoon(now: number) {
    const quick = now - worded < 90;
    if (!quick) worded = now;
    clearTimeout(late);
    if (quick) late = window.setTimeout(showTime, 100);
    showTime({ quick });
  }

  /** Day and night on the hour ring. */
  function showDay(midday: Date) {
    const { rise, set, allDay } = sunTimes(midday, place);
    band.innerHTML = daylight(rise && wall(rise).minutes, set && wall(set).minutes, allDay);
    sunText.textContent = rise && set
      ? text.sunTimes.replace('{rise}', time.format(rise)).replace('{set}', time.format(set))
      : allDay ? text.sunAlways : text.sunNever;
  }

  /** "Vega, above the horizon until 20:13" */
  function describe() {
    const { up: isUp, hours } = nextChange(stars[selected], place.lat, sky);
    const when = hours === null ? '' : time.format(new Date(shown().getTime() + hours * 36e5));
    const line = panels[selected].querySelector('[data-star-line]')!;
    const words = text.star[isUp ? (when ? 'up' : 'always') : when ? 'down' : 'never'].replace('{star}', text.stars[starNames[selected]]).replace('{time}', when);
    if (line.textContent !== words) line.textContent = words;
    for (const el of [down, foot]) el.classList.toggle('low', !isUp);
  }

  let minute = 0;
  function live() {
    clearTimeout(minute);
    if (!playing) showTime();
    minute = window.setTimeout(live, 60_000 - (Date.now() % 60_000) + 50);
  }

  /* ---- Projects ---- */
  /** Make a project current without moving the pointer; its spring carries it there. */
  function mark(index: number) {
    if (index === selected) return;
    armEase.value = near(armTurn() - (netTurn() - stars[index].ra));
    sightEase.value += reach(stars[selected].dec) - reach(stars[index].dec);
    selected = index;
    show();
  }
  function show() {
    spots.forEach((spot, i) => {
      spot.classList.toggle('on', i === selected);
      spot.tabIndex = i === selected ? 0 : -1;
      spot.setAttribute('aria-pressed', String(i === selected));
      netLayer.querySelector(`[data-pointer="${starNames[i]}"]`)!.classList.toggle('on', i === selected);
      panels[i].hidden = i !== selected;
    });
    flag.children[0].textContent = spots[selected].getAttribute('aria-label');
    flag.children[1].textContent = text.stars[starNames[selected]];
    const title = (i: number) => spots[mod(i, spots.length)].getAttribute('aria-label');
    before.textContent = title(selected - 1);
    after.textContent = title(selected + 1);
    describe();
  }
  function select(index: number, focus = false) {
    mark(mod(index, stars.length));
    settle();
    if (focus) spots[selected].focus({ preventScroll: true });
  }

  spots.forEach((spot, i) => {
    spot.setAttribute('role', 'button');
    spot.draggable = false;
    // Mouse and touch are handled by the frame below; this is for the keyboard and screen readers.
    spot.addEventListener('click', (e) => {
      e.preventDefault();
      if (e.detail === 0) select(i);
    });
    spot.addEventListener('keydown', (e) => {
      const move: Record<string, number> = { ArrowRight: way, ArrowDown: 1, ArrowLeft: -way, ArrowUp: -1 };
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key in move) select(selected + move[e.key], true);
      else if (e.key === 'Home') select(0, true);
      else if (e.key === 'End') select(stars.length - 1, true);
      else if (e.key === ' ') select(i);
      else return;
      e.preventDefault();
    });
  });
  find('previous').addEventListener('click', () => select(selected - 1));
  find('next').addEventListener('click', () => select(selected + 1));

  /* ---- Mouse and touch: drag the star net or the whole, press a star to open its project ---- */
  let held: number | null = null;
  let moved = false;
  let from = { x: 0, y: 0, t: 0 };
  let aheadBefore = 0; // the time when the net was taken hold of
  let part: 'net' | 'whole' = 'whole'; // what is being turned

  function starUnder(e: PointerEvent, within: number) {
    const named = labels.findIndex((l) => l === e.target);
    if (named >= 0) return named;
    let best = -1;
    spots.forEach((spot, i) => {
      const b = spot.getBoundingClientRect();
      const d = Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2);
      if (d < within) [within, best] = [d, i];
    });
    return best;
  }
  /** The point of the star net under the mouse. */
  function onNet({ x, y }: { x: number; y: number }, z = netAt) {
    const b = frame.getBoundingClientRect();
    return cam.on((x - b.left - b.width / 2) / unit, (y - b.top - b.height / 2) / unit, z);
  }
  /** Whether the centre is under the mouse, and nearer than any star. */
  function coreUnder(e: PointerEvent, within: number) {
    const far = (el: Element) => {
      const b = el.getBoundingClientRect();
      return Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2);
    };
    const d = far(core);
    return d < within && (labels as Element[]).indexOf(e.target as Element) < 0 && spots.every((s) => far(s) > d);
  }
  /** The mark of a prayer under the mouse, on the closed astrolabe. */
  function prayerUnder(e: PointerEvent): Prayer | '' {
    const p = parts.isApart() ? null : onNet(e, 0.6);
    if (!p || Math.hypot(p.x, p.y) < 430 || Math.hypot(p.x, p.y) > 495) return '';
    const a = deg(Math.atan2(p.x, -p.y));
    const off = prayers.angles().map((m) => Math.abs(near(m + ringTurn - a)));
    const best = off.indexOf(Math.min(...off));
    return off[best] * 8 * unit * cam.scale < 20 ? PRAYERS[best] : '';
  }
  /** The part of the opened astrolabe under the mouse, the top one first. */
  function pieceUnder(e: PointerEvent) {
    const p = onNet(e, armAt);
    if (p) {
      const a = rad(armTurn());
      const [across, along] = [p.x * Math.cos(a) + p.y * Math.sin(a), p.y * Math.cos(a) - p.x * Math.sin(a)];
      if (Math.abs(across) < 24 && along > -400 && along < 185) return 'pointer';
    }
    const far = (z: number) => {
      const q = onNet(e, z);
      return q ? Math.hypot(q.x, q.y) : Infinity;
    };
    if (far(netAt) < EDGE) return 'stars';
    if (far(plateAt) < EDGE) return 'sky';
    const now = parts.lift();
    const onRing = (z: number) => far(z) > 385 && far(z) < 475;
    if (onRing(now.hours)) return 'hours';
    if ([0, 12, 24, 36].some((down) => onRing(now.body - down))) return 'brass';
    const onWheel = wheels.some(({ wheel, level }) => {
      const q = onNet(e, gearLevel(level, now.gears));
      return q && Math.hypot(q.x - wheel.x, q.y - wheel.y) < pitch(wheel.teeth || wheel.pinion) + 6;
    });
    return onWheel ? 'gears' : far(BACK) < 475 || far(LEVEL.floor) < 475 ? 'back' : '';
  }
  /** What a drag from here would turn. Stars and their names belong to the net. */
  function partUnder(e: PointerEvent): typeof part {
    const p = onNet(e);
    return (p && Math.hypot(p.x, p.y) < EDGE) || starUnder(e, 22) >= 0 ? 'net' : 'whole';
  }
  function lightUp(lit: typeof part | '') {
    frame.classList.toggle('lit-net', lit === 'net');
    frame.classList.toggle('lit-whole', lit === 'whole');
  }
  /** How far the net turns when the hand moves between two places, in degrees. */
  function sweep(a: { x: number; y: number }, b: { x: number; y: number }) {
    const [p, q] = [onNet(a), onNet(b)];
    if (!p || !q) return 0;
    let sum = 0;
    // In small steps, and with less effect near the centre, where a tiny movement is a large angle.
    const steps = Math.min(Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 6), 200);
    for (let i = 0; i < steps; i++) {
      const [x, y] = [p.x + ((q.x - p.x) * (i + 0.5)) / steps, p.y + ((q.y - p.y) * (i + 0.5)) / steps];
      sum += (x * (q.y - p.y) - y * (q.x - p.x)) / steps / Math.max(x * x + y * y, 90 ** 2);
    }
    return deg(sum);
  }
  const hover = (index: number) => {
    frame.classList.toggle('near', index >= 0);
    spots.forEach((spot, i) => spot.classList.toggle('hover', i === index));
  };

  frame.addEventListener('dragstart', (e) => e.preventDefault());
  frame.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || held !== null) return;
    held = e.pointerId;
    moved = false;
    spin.turn = spin.tilt = spin.net = 0;
    part = partUnder(e);
    lightUp(part);
    from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  });
  frame.addEventListener('pointermove', (e) => {
    if (held === null) {
      if (e.pointerType === 'mouse') {
        const star = coreUnder(e, 22) ? -1 : starUnder(e, 22);
        hover(star);
        if (star < 0 && prayerUnder(e)) frame.classList.add('near');
        lightUp(partUnder(e));
      }
      return;
    }
    if (e.pointerId !== held) return;
    let [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (!moved) {
      if (Math.hypot(dx, dy) < 6) return;
      if (e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx)) {
        // A finger that starts up or down is scrolling the page.
        held = null;
        lightUp('');
        rest();
        return;
      }
      moved = true;
      hover(-1);
      frame.setPointerCapture(e.pointerId);
      frame.classList.add('dragging');
      // Take over from any movement that was still under way.
      if (part === 'net') {
        stopPlaying();
        ahead += (netEase.value * 36e5) / TURN_PER_HOUR;
        netEase.value = netEase.speed = 0;
        aheadBefore = ahead;
        root.classList.add('timing');
      }
      view.turn += turnEase.value;
      view.tilt += tiltEase.value;
      turnEase.value = turnEase.speed = tiltEase.value = tiltEase.speed = 0;
    }
    const dt = Math.max(e.timeStamp - from.t, 1) / 1000;
    const blend = Math.min(dt * 25, 1);
    if (part === 'net') {
      const net = sweep(from, { x: e.clientX, y: e.clientY });
      from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      spin.net += (net / dt - spin.net) * blend;
      ahead += (net * 36e5) / TURN_PER_HOUR;
      showSoon(performance.now());
      return;
    }
    if (e.pointerType === 'touch') dy = 0; // up and down scrolls the page
    from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    const [turn, tilt] = [(-dx / frame.clientWidth) * 170, (-dy / frame.clientWidth) * 130];
    view.turn += turn;
    const more = parts.isOpen() ? lean : 0;
    view.tilt = Math.min(Math.max(view.tilt + tilt, TILT_MIN - more), TILT_MAX - more);
    spin.turn += (turn / dt - spin.turn) * blend;
    spin.tilt += (tilt / dt - spin.tilt) * blend;
    showReset(true);
    draw();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== held) return;
    held = null;
    frame.classList.remove('dragging');
    if (e.pointerType !== 'mouse') lightUp('');
    if (moved && part === 'net' && e.type === 'pointercancel') {
      // The browser took the touch over, so it was not meant as turning.
      spin.net = 0;
      ahead = aheadBefore;
      showTime({ ease: true });
    } else if (moved) {
      spin.net = Math.min(Math.max(spin.net, -120), 120);
      spin.turn = Math.min(Math.max(spin.turn, -90), 90);
      spin.tilt = Math.min(Math.max(spin.tilt, -60), 60);
      if (e.timeStamp - from.t > 80) spin.turn = spin.tilt = spin.net = 0;
      settle();
    } else if (e.type === 'pointerup') {
      const star = starUnder(e, 30);
      if (coreUnder(e, 24)) parts.toggle();
      else if (star >= 0) select(star);
      else if (parts.isOpen()) parts.choose(pieceUnder(e));
      else if (!cities.isOpen()) {
        const prayer = prayerUnder(e);
        if (prayer) {
          prayers.open();
          prayers.pick(prayer);
        }
      }
    }
    if (!spin.net) rest();
  };
  frame.addEventListener('pointerup', release);
  frame.addEventListener('pointercancel', release);
  frame.addEventListener('pointerleave', () => {
    hover(-1);
    if (held === null) lightUp('');
  });

  /** Each hint makes way for the button that undoes it. */
  function showReset(on: boolean) {
    resetButton.hidden = !on;
    hintView.hidden = on;
  }
  resetButton.addEventListener('click', () => {
    turnEase.value += near(view.turn - START.turn);
    tiltEase.value += view.tilt - START.tilt;
    Object.assign(view, START);
    spin.turn = spin.tilt = 0;
    settle();
    spots[selected].focus({ preventScroll: true });
    showReset(false);
  });

  /* ---- Playing the day, and the clock ---- */
  const DAY = 864e5;
  const PLAY_SECONDS = 20;
  let playing = 0;
  let played = 0; // how much of the day has been played
  let playFrom = 0;
  function pause() {
    if (still.matches) clearInterval(playing);
    else cancelAnimationFrame(playing);
    playing = 0;
    for (const b of [playButton, playInside]) b.classList.remove('playing');
  }
  /** Any other change of time ends the played day. */
  function stopPlaying() {
    pause();
    spin.net = 0;
    played = 0;
  }
  function finish() {
    stopPlaying();
    ahead = playFrom;
    showTime({ ease: true });
  }
  function play() {
    spin.net = 0;
    if (!played) playFrom = ahead;
    for (const b of [playButton, playInside]) b.classList.add('playing');
    if (still.matches) {
      playing = window.setInterval(() => {
        played += 1 / 24;
        if (played > 0.999) finish();
        else {
          ahead = playFrom + played * DAY;
          showTime();
        }
      }, (PLAY_SECONDS * 1000) / 24);
      return;
    }
    let before = performance.now();
    const step = (now: number) => {
      played += Math.min(now - before, 100) / 1000 / PLAY_SECONDS;
      before = now;
      if (played >= 1) return finish();
      ahead = playFrom + played * DAY;
      showSoon(now);
      playing = requestAnimationFrame(step);
    };
    playing = requestAnimationFrame(step);
  }
  for (const b of [playButton, playInside]) {
    b.addEventListener('click', () => {
      if (!playing) return play();
      pause();
      showTime();
    });
  }
  // Mouse and touch are handled by the frame; this is for the keyboard and screen readers.
  core.addEventListener('click', (e) => e.detail === 0 && parts.toggle());
  const closeParts = () => {
    parts.close();
    core.focus({ preventScroll: true });
  };
  find('close').addEventListener('click', closeParts);
  ask.addEventListener('click', () => {
    prayers.open();
    find('prayers').querySelector('button')!.focus({ preventScroll: true });
  });
  const closePrayers = () => {
    prayers.close();
    ask.focus({ preventScroll: true });
  };
  find('prayers-done').addEventListener('click', closePrayers);
  nowThere.addEventListener('click', () => {
    stopPlaying();
    ahead = 0;
    showTime({ ease: true });
    find<HTMLButtonElement>('prayers-done').focus({ preventScroll: true });
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && parts.isOpen()) closeParts();
    else if (e.key === 'Escape' && prayers.isOpen()) closePrayers();
  });
  dial.addEventListener('keydown', (e) => {
    const steps: Record<string, number> = { ArrowRight: 10 * way, ArrowUp: 10, ArrowLeft: -10 * way, ArrowDown: -10, PageUp: 60, PageDown: -60 };
    if (!(e.key in steps) || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    stopPlaying();
    ahead += steps[e.key] * 60_000;
    showTime({ ease: true });
  });
  nowButton.addEventListener('click', () => {
    stopPlaying();
    ahead = 0;
    showTime({ ease: true });
    dial.focus({ preventScroll: true });
  });
  placeButton.addEventListener('click', () => {
    placeButton.setAttribute('aria-expanded', 'true');
    cities.open(place);
  });
  find('done').addEventListener('click', () => cities.finish());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) live();
  });

  try { frame.classList.toggle('new', !localStorage.getItem('opened')); } catch { /* private window */ }
  setPlace(place);
  flag.hidden = false;
  show();
  live();
  if (!still.matches) {
    // One gentle turn into place. The net comes round the other way, which shows that the two are separate.
    turnEase.value = 34;
    netEase.value = -70;
    settle();
  }
  const fit = () => {
    unit = frame.clientWidth / SPAN;
    room = frame.clientHeight / unit;
    top = -room / 2 - flag.offsetHeight / unit;
    names.measure(frame);
    dust.measure(frame, unit);
    if (handheld.matches) (drawing ??= picture(find<HTMLCanvasElement>('picture'), frame, stage, still)).measure(unit);
    arc.measure(frame, unit);
    cities.measure();
    parts.measure();
    prayers.measure();
    dayShown = '';
    showTime();
  };
  new ResizeObserver(fit).observe(frame);
  handheld.addEventListener('change', fit);
  document.fonts.ready.then(fit); // words change width when the site's own font arrives
  frame.classList.add('live');
}
