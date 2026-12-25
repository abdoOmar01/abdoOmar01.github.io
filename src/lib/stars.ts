import { rad, type Spot } from './sky';

/**
 * Positions for the year 2000 from the Hipparcos catalogue, checked against the
 * Yale Bright Star Catalogue. Right ascension, then declination, in degrees.
 */
const CATALOGUE = {
  Vega: [279.2347, 38.7837],
  Arcturus: [213.9153, 19.1824],
  Aldebaran: [68.9802, 16.5093],
  Procyon: [114.8255, 5.225],
  Denebola: [177.2649, 14.5721],
  Altair: [297.6958, 8.8683],
  Alpheratz: [2.0969, 29.0904],
  Capella: [79.1723, 45.998],
  Deneb: [310.358, 45.2803],
  Sirius: [101.2872, -16.7161],
  Rigel: [78.6345, -8.2016],
  Spica: [201.2982, -11.1613],
  Alphecca: [233.672, 26.7147],
  Alphard: [141.8968, -8.6586],
  Rasalhague: [263.7336, 12.56],
  Alkaid: [206.8852, 49.3133],
  Diphda: [10.8974, -17.9866],
} as const;

export type StarName = keyof typeof CATALOGUE;
export const STAR_NAMES = Object.keys(CATALOGUE) as [StarName, ...StarName[]];

/** The sky's slow drift since 2000. A star net is cut for one year; this one is for 2027. */
const YEARS = 27;
export const STARS = Object.fromEntries(
  STAR_NAMES.map((name) => {
    const [ra, dec] = CATALOGUE[name];
    return [name, {
      ra: ra + YEARS * (0.012812 + 0.005567 * Math.sin(rad(ra)) * Math.tan(rad(dec))),
      dec: dec + YEARS * 0.005567 * Math.cos(rad(ra)),
    }];
  }),
) as Record<StarName, Spot>;
