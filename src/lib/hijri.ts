import type { Month } from './astrolabe';
import { sunAt } from './sky';

/** Based on prayer-app/src/lib/hijri.ts, so both agree on the date. */
export interface HijriDate {
  day: number;
  /** 1 = Muharram … 9 = Ramadan … 12 = Dhu al-Hijjah */
  month: number;
  year: number;
}

let umalquraFormatter: Intl.DateTimeFormat | null | undefined;

/**
 * Returns an Umm al-Qura formatter if this JS engine supports that calendar,
 * otherwise null. Hermes on some devices ignores the calendar extension and
 * silently formats Gregorian dates, so we check what it resolved to.
 */
function getUmalquraFormatter(): Intl.DateTimeFormat | null {
  if (umalquraFormatter !== undefined) return umalquraFormatter;
  try {
    const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    });
    const ok =
      f.resolvedOptions().calendar === 'islamic-umalqura' &&
      readParts(f, new Date(2026, 1, 18, 12))?.year === 1447;
    umalquraFormatter = ok ? f : null;
  } catch {
    umalquraFormatter = null;
  }
  return umalquraFormatter;
}

function readParts(f: Intl.DateTimeFormat, date: Date): HijriDate | null {
  const parts = f.formatToParts(date);
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? '', 10);
  const h = { day: get('day'), month: get('month'), year: get('year') };
  if ([h.day, h.month, h.year].some(Number.isNaN)) return null;
  return h;
}

/** Arithmetic (tabular) Islamic calendar. Within ±1 day of Umm al-Qura. */
export function tabularHijri(date: Date): HijriDate {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const t = Math.trunc;
  const a = t((m - 14) / 12);
  const jd =
    t((1461 * (y + 4800 + a)) / 4) +
    t((367 * (m - 2 - 12 * a)) / 12) -
    t((3 * t((y + 4900 + a) / 100)) / 4) +
    d -
    32075;
  let l = jd - 1948440 + 10632;
  const n = t((l - 1) / 10631);
  l = l - 10631 * n + 354;
  const j =
    t((10985 - l) / 5316) * t((50 * l) / 17719) + t(l / 5670) * t((43 * l) / 15238);
  l = l - t((30 - j) / 15) * t((17719 * j) / 50) - t(j / 16) * t((15238 * j) / 43) + 29;
  const month = t((24 * l) / 709);
  const day = l - t((709 * month) / 24);
  const year = 30 * n + j - 30;
  return { day, month, year };
}

/**
 * Hijri date for the local calendar day of `date`, shifted by `offsetDays`
 * (the user's moon-sighting adjustment, usually -2..2).
 */
export function toHijri(date: Date, offsetDays = 0, forceTabular = false): HijriDate {
  const noon = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offsetDays, 12);
  const f = forceTabular ? null : getUmalquraFormatter();
  return (f && readParts(f, noon)) || tabularHijri(noon);
}

/**
 * Hijri date at this moment. The Hijri day starts at sunset, so between
 * sunset and midnight it is already the next one.
 */
export const hijriNow = (date: Date, sunUp: boolean, offsetDays = 0) =>
  toHijri(date, offsetDays + (!sunUp && date.getHours() >= 12 ? 1 : 0));

/**
 * Twelve Hijri months on the sun's path, with the shown one in the middle.
 * They are about 11 days shorter than the sun's year, so they leave a small
 * gap on the far side, and lie further back every year.
 */
export function hijriMonths(date: Date, now: HijriDate, names: readonly string[], offsetDays = 0): Month[] {
  const day = (d: Date, by: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + by, 12);
  const read = (d: Date) => toHijri(d, offsetDays);
  let start = day(date, 1 - read(date).day);
  // After sunset on the last day, the next month has begun.
  if (read(date).month !== now.month) start = day(date, 1);
  for (let i = 0; i < 5; i++) start = day(start, -read(day(start, -1)).day);
  return Array.from({ length: 12 }, () => {
    const next = day(start, 31 - read(day(start, 30)).day);
    const [name, from] = [names[read(start).month - 1], start.getTime() - 18 * 36e5]; // it starts at sunset the evening before
    const month = { name, from: sunAt(new Date(from)).lon, middle: sunAt(new Date((from + next.getTime() - 18 * 36e5) / 2)).lon };
    start = next;
    return month;
  });
}

/** Outline of the moon's lit part for a Hijri day, as seen from the northern hemisphere. */
export function moonPath(day: number, r: number) {
  const turn = Math.min(day * 12.19, 360);
  const waxing = turn <= 180;
  // Day 1 is drawn a little wider than life, or the crescent would be too thin to see.
  const angle = waxing ? Math.max(turn, 28) : 360 - turn;
  const c = Math.cos((angle * Math.PI) / 180);
  const side = waxing ? 1 : 0;
  const rx = Math.abs(c * r).toFixed(2);
  return `M0 ${-r}A${r} ${r} 0 0 ${side} 0 ${r}A${rx} ${r} 0 0 ${c > 0 ? 1 - side : side} 0 ${-r}Z`;
}
