import { PRAYERS, prayersOn, sunBelow, type Day, type Prayer } from '../lib/prayers';
import type { Place } from '../lib/sky';
import type { Arc } from './arc';
import { arcRow } from './row';
import type { Words } from '../i18n/ui';

interface Events {
  /** Turns the sky to a moment. */
  go(time: Date): void;
  turn(open: boolean): void;
}

/** The prayer times: marks on the hour ring, and their names on the arc when asked for. */
export function prayersOf(controls: HTMLElement, frame: HTMLElement, arc: Arc, still: MediaQueryList, text: Words, on: Events) {
  const list = controls.querySelector<HTMLElement>('[data-prayers]')!;
  const names = [...list.querySelectorAll<HTMLButtonElement>('button')];
  const words = controls.querySelector<HTMLElement>('[data-prayer-text]')!;
  const marks = frame.querySelector<SVGGElement>('[data-prayer-marks]')!;
  const number = new Intl.NumberFormat(text.locale);
  let open = false;
  let times: Record<Prayer, Date> | null = null;
  let tomorrow: Record<Prayer, Date> | null = null;
  let angles: number[] = []; // of the marks on the ring
  let chosen: Prayer | '' = '';
  let clock = (_: Date) => '';
  let place: Place;

  const row = arcRow(list, arc, still, () => open, (name) => pick(name as Prayer | ''));

  function pick(name: Prayer | '') {
    choose(times ? name : '');
    if (name && times) on.go(times[name]);
    else on.turn(open);
  }
  function choose(name: Prayer | '') {
    chosen = name;
    row.show(name);
    [...marks.children].forEach((el, i) => el.classList.toggle('on', PRAYERS[i] === name));
  }
  function set(next: boolean) {
    if (next === open) return;
    open = next;
    controls.classList.toggle('praying', open);
    frame.classList.toggle('praying', open);
    choose('');
    on.turn(open);
    row.measure();
  }

  return {
    draw: row.draw,
    measure: row.measure,
    pick,
    open: () => set(true),
    close: () => set(false),
    isOpen: () => open,
    angles: () => angles,
    /** A new day or place. `minutes` gives the minutes after midnight there. */
    setDay(day: Day, next: Place, ramadan: boolean, minutes: (d: Date) => number, format: (d: Date) => string) {
      [place, clock] = [next, format];
      times = prayersOn(day, place, ramadan);
      const after = new Date(day.year, day.month - 1, day.day + 1);
      tomorrow = prayersOn({ year: after.getFullYear(), month: after.getMonth() + 1, day: after.getDate() }, place, ramadan);
      angles = times ? PRAYERS.map((p) => minutes(times![p]) / 4 + 180) : [];
      [...marks.children].forEach((el, i) => {
        el.toggleAttribute('hidden', !times);
        if (times) el.setAttribute('transform', `rotate(${angles[i].toFixed(2)})`);
      });
      names.forEach((el, i) => {
        el.disabled = !times;
        el.querySelector('time')!.textContent = times ? format(times[PRAYERS[i]]) : '';
      });
      if (open) row.measure();
    },
    /** The words under the arc, for the shown moment. */
    tell(now: Date) {
      if (!open) return;
      // The sky was turned away from the chosen prayer.
      if (chosen && times && Math.abs(now.getTime() - times[chosen].getTime()) > 6e5) choose('');
      let said: string = text.prayers.none;
      if (chosen && times) {
        const below = sunBelow(times[chosen], place);
        // Some methods wait for maghrib until the redness in the east is gone.
        const late = chosen === 'maghrib' && below > 2.5;
        said = (late ? text.prayers.later : text.prayers[chosen].text).replace('{angle}', number.format(below));
      }
      else if (times) {
        const next = PRAYERS.find((p) => times![p] > now);
        const time = next ? times[next] : tomorrow?.fajr;
        said = time ? text.prayers.next.replace('{name}', text.prayers[next ?? 'fajr'].name).replace('{time}', clock(time)) : text.prayers.hint;
      }
      if (words.textContent !== said) words.textContent = said;
    },
  };
}
