import type { Lang } from './figures';
import type { Place } from './sky';

/** Cities in the place menu: name, latitude, longitude, time zone, Arabic name. */
export const PLACES: Place[] = ([
  ['Accra', 5.55, -0.22, 'Africa/Accra', 'أكرا'],
  ['Alexandria', 31.2, 29.92, 'Africa/Cairo', 'الإسكندرية'],
  ['Algiers', 36.78, 3.05, 'Africa/Algiers', 'الجزائر'],
  ['Amman', 31.95, 35.93, 'Asia/Amman', 'عمّان'],
  ['Baghdad', 33.35, 44.42, 'Asia/Baghdad', 'بغداد'],
  ['Beirut', 33.88, 35.5, 'Asia/Beirut', 'بيروت'],
  ['Berlin', 52.5, 13.37, 'Europe/Berlin', 'برلين'],
  ['Bogotá', 4.6, -74.08, 'America/Bogota', 'بوغوتا'],
  ['Buenos Aires', -34.6, -58.45, 'America/Argentina/Buenos_Aires', 'بوينس آيرس'],
  ['Cairo', 30.05, 31.25, 'Africa/Cairo', 'القاهرة'],
  ['Cape Town', -33.93, 18.42, 'Africa/Johannesburg', 'كيب تاون'],
  ['Casablanca', 33.65, -7.58, 'Africa/Casablanca', 'الدار البيضاء'],
  ['Chicago', 41.85, -87.65, 'America/Chicago', 'شيكاغو'],
  ['Damascus', 33.5, 36.3, 'Asia/Damascus', 'دمشق'],
  ['Delhi', 28.65, 77.22, 'Asia/Kolkata', 'دلهي'],
  ['Denver', 39.74, -104.98, 'America/Denver', 'دنفر'],
  ['Dhaka', 23.72, 90.42, 'Asia/Dhaka', 'دكا'],
  ['Doha', 25.28, 51.53, 'Asia/Qatar', 'الدوحة'],
  ['Dubai', 25.3, 55.3, 'Asia/Dubai', 'دبي'],
  ['Hong Kong', 22.28, 114.15, 'Asia/Hong_Kong', 'هونغ كونغ'],
  ['Istanbul', 41.02, 28.97, 'Europe/Istanbul', 'إسطنبول'],
  ['Jakarta', -6.17, 106.8, 'Asia/Jakarta', 'جاكرتا'],
  ['Jerusalem', 31.78, 35.22, 'Asia/Jerusalem', 'القدس'],
  ['Karachi', 24.87, 67.05, 'Asia/Karachi', 'كراتشي'],
  ['Khartoum', 15.6, 32.53, 'Africa/Khartoum', 'الخرطوم'],
  ['Kuala Lumpur', 3.17, 101.7, 'Asia/Kuala_Lumpur', 'كوالالمبور'],
  ['Kuwait City', 29.33, 47.98, 'Asia/Kuwait', 'مدينة الكويت'],
  ['Lagos', 6.45, 3.4, 'Africa/Lagos', 'لاغوس'],
  ['London', 51.51, -0.13, 'Europe/London', 'لندن'],
  ['Los Angeles', 34.05, -118.24, 'America/Los_Angeles', 'لوس أنجلوس'],
  ['Madinah', 24.47, 39.61, 'Asia/Riyadh', 'المدينة المنورة'],
  ['Madrid', 40.4, -3.68, 'Europe/Madrid', 'مدريد'],
  ['Makkah', 21.42, 39.83, 'Asia/Riyadh', 'مكة المكرمة'],
  ['Mexico City', 19.4, -99.15, 'America/Mexico_City', 'مكسيكو سيتي'],
  ['Moscow', 55.76, 37.62, 'Europe/Moscow', 'موسكو'],
  ['Muscat', 23.6, 58.58, 'Asia/Muscat', 'مسقط'],
  ['Nairobi', -1.28, 36.82, 'Africa/Nairobi', 'نيروبي'],
  ['New York', 40.71, -74.01, 'America/New_York', 'نيويورك'],
  ['Oslo', 59.92, 10.75, 'Europe/Oslo', 'أوسلو'],
  ['Paris', 48.87, 2.33, 'Europe/Paris', 'باريس'],
  ['Riyadh', 24.63, 46.72, 'Asia/Riyadh', 'الرياض'],
  ['São Paulo', -23.53, -46.62, 'America/Sao_Paulo', 'ساو باولو'],
  ['Seoul', 37.55, 126.97, 'Asia/Seoul', 'سيول'],
  ['Shanghai', 31.23, 121.47, 'Asia/Shanghai', 'شنغهاي'],
  ['Singapore', 1.28, 103.85, 'Asia/Singapore', 'سنغافورة'],
  ['Stockholm', 59.33, 18.05, 'Europe/Stockholm', 'ستوكهولم'],
  ['Sydney', -33.87, 151.22, 'Australia/Sydney', 'سيدني'],
  ['Tashkent', 41.33, 69.3, 'Asia/Tashkent', 'طشقند'],
  ['Tehran', 35.67, 51.43, 'Asia/Tehran', 'طهران'],
  ['Tokyo', 35.65, 139.74, 'Asia/Tokyo', 'طوكيو'],
  ['Toronto', 43.65, -79.38, 'America/Toronto', 'تورونتو'],
  ['Tripoli', 32.9, 13.18, 'Africa/Tripoli', 'طرابلس'],
  ['Tromsø', 69.65, 18.96, 'Europe/Oslo', 'ترومسو'],
  ['Tunis', 36.8, 10.18, 'Africa/Tunis', 'تونس'],
] as const).map(([name, lat, lon, zone, ar]) => ({ name, lat, lon, zone, ar }));

/** The same cities in the order the Earth turns them past the sun, west to east. */
export const EASTWARD = [...PLACES].sort((a, b) => a.lon - b.lon);

export const placeNamed = (name: string) => PLACES.find((p) => p.name === name) ?? PLACES[0];

export const nameIn = (place: Place, lang: Lang) => (lang === 'ar' ? place.ar : place.name);

/** Hours ahead of UTC. */
export function offsetOf(zone: string, date: Date) {
  const part = (timeZone: string) => new Date(date.toLocaleString('en-US', { timeZone })).getTime();
  return (part(zone) - part('UTC')) / 36e5;
}

/** Best guess from the time zone alone, so no one is asked for their location. */
export function guessPlace(zone: string, fallback: string, date = new Date()): Place {
  const usual = placeNamed(fallback);
  if (zone === usual.zone) return usual;
  const main: Record<string, string> = { 'Asia/Riyadh': 'Riyadh', 'Asia/Calcutta': 'Delhi', 'Africa/Cairo': 'Cairo' };
  if (main[zone]) return placeNamed(main[zone]);
  const same = PLACES.find((p) => p.zone === zone);
  if (same) return same;
  try {
    const hours = offsetOf(zone, date);
    return offsetOf(usual.zone, date) === hours ? usual : PLACES.find((p) => offsetOf(p.zone, date) === hours) ?? usual;
  } catch {
    return usual;
  }
}
