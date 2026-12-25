import { CalculationMethod, Coordinates, HighLatitudeRule, PrayerTimes, Qibla } from 'adhan';
import { heightOf, siderealAngle, sunAt, type Place } from './sky';

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type Prayer = (typeof PRAYERS)[number];

/** The method most used in each city's country, as in the Prayer Times app. Anywhere else: Muslim World League. */
const METHODS: Partial<Record<keyof typeof CalculationMethod, string[]>> = {
  Egyptian: ['Alexandria', 'Algiers', 'Amman', 'Baghdad', 'Beirut', 'Cairo', 'Damascus', 'Jerusalem', 'Khartoum', 'Tripoli'],
  UmmAlQura: ['Madinah', 'Makkah', 'Muscat', 'Riyadh'],
  Dubai: ['Dubai'],
  Kuwait: ['Kuwait City'],
  Qatar: ['Doha'],
  Karachi: ['Delhi', 'Dhaka', 'Karachi'],
  NorthAmerica: ['Chicago', 'Denver', 'Los Angeles', 'New York', 'Toronto'],
  MoonsightingCommittee: ['London'],
  Turkey: ['Istanbul'],
  Singapore: ['Jakarta', 'Kuala Lumpur', 'Singapore'],
  Tehran: ['Tehran'],
};
const methodOf = (place: Place) =>
  (Object.keys(METHODS) as (keyof typeof METHODS)[]).find((m) => METHODS[m]!.includes(place.name)) ?? 'MuslimWorldLeague';

export type Day = { year: number; month: number; day: number };

/** The five prayers of a calendar day, or null where the sun does not rise or set. */
export function prayersOn({ year, month, day }: Day, place: Place, ramadan = false): Record<Prayer, Date> | null {
  const method = methodOf(place);
  const params = CalculationMethod[method]();
  const at = new Coordinates(place.lat, place.lon);
  params.highLatitudeRule = HighLatitudeRule.recommended(at);
  if (method === 'UmmAlQura' && ramadan) params.ishaInterval = 120;
  const times = new PrayerTimes(at, new Date(year, month - 1, day), params);
  const five = Object.fromEntries(PRAYERS.map((p) => [p, times[p]])) as Record<Prayer, Date>;
  return PRAYERS.every((p) => Number.isFinite(five[p]?.getTime())) ? five : null;
}

/** How far the sun is below the horizon, to half a degree. */
export const sunBelow = (date: Date, place: Place) =>
  Math.round(-heightOf(sunAt(date), place.lat, siderealAngle(date, place.lon)) * 2) / 2;

/** Direction of the Kaaba in degrees from north, or null in Makkah itself. */
export const qiblaFrom = (place: Place) => (place.name === 'Makkah' ? null : Qibla(new Coordinates(place.lat, place.lon)));
