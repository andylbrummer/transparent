/**
 * The solar storm of May 2024 as it was measured: which pictures of the Sun there are, the solar wind at the Earth
 * every five minutes, and who saw the aurora where. Baked by tools/pipeline/generate_storm_2024.py.
 */

import type { ProductGeometry } from '../sun/products';

interface Picture {
  readonly file: string;
  /** ISO 8601, UTC. */
  readonly time: string;
}

/** [minutes from `start`, Bz nT, speed km/s, protons a cm³, pressure nPa, SYM/H nT] */
export type WindRow = readonly [number, number, number, number, number, number];
/** [minutes from `start`, longitude, latitude, colours seen: r, g, b, p for pink or violet] */
export type Sighting = readonly [number, number, number, string];

export interface StormData {
  readonly lights: Readonly<Record<string, Picture>>;
  readonly flare: readonly (Picture & { readonly key: string })[];
  readonly cloud: readonly (Picture & { readonly key: string })[];
  readonly start: string;
  readonly wind: readonly WindRow[];
  readonly sightings: readonly Sighting[];
}

export const STORM_FOLDER = 'space/storm-2024/';

/** The Sun's pictures by what a guide or a link calls them, with what the control says of each. */
export const SUN_PICTURES = {
  white: 'White light: sunspots',
  magnetic: 'Magnetism: poles out and in',
  '1700': '1700 Å: the visible surface',
  '1600': '1600 Å: just above it',
  '304': '304 Å: 50,000 °C',
  '171': '171 Å: 600,000 °C',
  '193': '193 Å: over 1 million °C',
  '211': '211 Å: 2 million °C',
  '335': '335 Å: 2.5 million °C',
  '094': '94 Å: 6 million °C',
  'flare-0845': '131 Å, 08:45: before the flare',
  'flare-0905': '131 Å, 09:05: it starts',
  'flare-0916': '131 Å, 09:16: just past its peak',
  'flare-0925': '131 Å, 09:25',
  'flare-0946': '131 Å, 09:46',
  'flare-1005': '131 Å, 10:05: fading',
} as const;
export type SunPicture = keyof typeof SUN_PICTURES;
/** In the order of the list: written out, because an object puts keys that look like numbers first. */
export const SUN_PICTURE_KEYS: readonly SunPicture[] = [
  'white', 'magnetic', '1700', '1600', '304', '171', '193', '211', '335', '094',
  'flare-0845', 'flare-0905', 'flare-0916', 'flare-0925', 'flare-0946', 'flare-1005',
];

export const CLOUD_KEYS = ['0942', '1006', '1030', '1054', '1118', '1142', '1230', '1330'] as const;

export const SHIELD_KEYS = ['quiet', 'may-2024', 'september-1859'] as const;
export type ShieldKey = (typeof SHIELD_KEYS)[number];

export function sunPictureFile(data: StormData, key: SunPicture): Picture {
  const picture = key.startsWith('flare-') ? data.flare.find((frame) => frame.key === key.slice(6)) : data.lights[key];
  if (!picture) throw new Error(`The storm of 2024 has no picture "${key}"`);
  return picture;
}

/**
 * SDO's browse pictures, 1024 px wide. The scales are the instruments' own (0.6″ and 0.504″ pixels, four to one),
 * and limb fits to these files agree within 1%: 396 px at 1700 Å and 471 px for the magnetogram, the Sun at 950″.
 */
const SDO_1024: Omit<ProductGeometry, 'arcsecPerPx' | 'outerRadii' | 'tone'> = {
  centre: [0.5, 0.5],
  widthPx: 1024,
  distanceFactor: 1,
  up: 'solar-north',
  innerRadii: 0,
};
/** Out to where the caption in the corner begins. */
export const AIA_GEOMETRY: ProductGeometry = { ...SDO_1024, arcsecPerPx: 2.4, outerRadii: 1.21, tone: 'emission' };
export const HMI_GEOMETRY: ProductGeometry = { ...SDO_1024, arcsecPerPx: 2.016, outerRadii: 1, tone: 'disc' };

export function sunGeometry(key: SunPicture): ProductGeometry {
  return key === 'white' || key === 'magnetic' ? HMI_GEOMETRY : AIA_GEOMETRY;
}

const minutesSince = (data: StormData, ms: number): number => (ms - Date.parse(data.start)) / 60_000;

export const windTimeMs = (data: StormData, row: WindRow): number => Date.parse(data.start) + row[0] * 60_000;

/** A reading stands until the next, but not over a gap longer than this. */
const WIND_HOLDS_MINUTES = 60;

/** The wind at `ms`: the newest reading by then, or null when the storm's record has none for that time. */
export function windAt(data: StormData, ms: number): WindRow | null {
  const minutes = minutesSince(data, ms);
  let found: WindRow | null = null;
  for (const row of data.wind) {
    if (row[0] > minutes) break;
    found = row;
  }
  return found && minutes - found[0] <= WIND_HOLDS_MINUTES ? found : null;
}

/** How long a sighting stays bright once made, minutes. */
export const SIGHTING_BRIGHT_MINUTES = 60;
const SIGHTING_DIM = 0.45;

/** How strongly a sighting shows at `ms`: 0 before it was made, 1 in its first hour, then dim. Away from the storm all show. */
export function sightingAlpha(data: StormData, sighting: Sighting, ms: number): number {
  const now = minutesSince(data, ms);
  const last = data.sightings[data.sightings.length - 1][0];
  if (now < 0 || now > last + SIGHTING_BRIGHT_MINUTES) return 1;
  if (now < sighting[0]) return 0;
  return now - sighting[0] <= SIGHTING_BRIGHT_MINUTES ? 1 : SIGHTING_DIM;
}

/** The rarest colour of those seen: red stands highest in the sky, and is the hardest to see. */
export function sightingColor(colours: string): number {
  if (colours.includes('r')) return 0xff5a50;
  if (colours.includes('p')) return 0xff8ae0;
  if (colours.includes('b')) return 0x7a9cff;
  if (colours.includes('g')) return 0x66ff8c;
  return 0xd8dcee;
}
