/**
 * What the view is about, worked out from the switches.
 *
 * Land, coasts, country and star names are there for bearings. While
 * something is drawn on them - earthquakes, cables, pulsars - they are the
 * background to it and step back: the surface darkens, and only a few of
 * the names stay, faint. On their own they are the subject, at full
 * strength.
 */

import type { LayerSwitch, LayerVisibility } from './layers-panel';
import type { LayerSection } from '../layers/types';

export interface Emphasis {
  /** Something is drawn on, in or just above the Earth, beyond the map itself. */
  readonly earthSubject: boolean;
  /** Something is drawn inside the Earth beyond its glass shells. */
  readonly interiorSubject: boolean;
  /** Something is drawn on the sky beyond the sky as the eye sees it. */
  readonly skySubject: boolean;
}

const EARTH_SECTIONS: ReadonlySet<LayerSection> = new Set<LayerSection>([
  'Weather',
  'Surface',
  'Surface lines',
  'Human world',
  'Inside the Earth',
  'Near space',
  'Labels',
]);
const SKY_SECTIONS: ReadonlySet<LayerSection> = new Set<LayerSection>(['Near space', 'Sky', 'Deep sky', 'Sky maps']);

/** The map and the glass shells: context however many are on. */
const EARTH_CONTEXT: ReadonlySet<string> = new Set([
  'globe-surface',
  'countries',
  'terrain',
  'political',
  'rivers-lakes',
  'place-labels',
  'shell-moho',
  'shell-670',
  'shell-core',
  'shell-inner-core',
  'day-night',
  'media-hotspots',
]);
/** The sky the eye sees, and what marks it out. */
const SKY_CONTEXT: ReadonlySet<string> = new Set([
  'sky-below-horizon',
  'sky-whole',
  'stars',
  'sun',
  'moon',
  'planets',
  'milky-way',
  'milky-way-enhanced',
  'constellations',
  'constellation-boundaries',
  'sky-grid',
  'ecliptic',
]);

export function emphasisOf(visibility: LayerVisibility, switches: readonly Pick<LayerSwitch, 'id' | 'section'>[]): Emphasis {
  const on = switches.filter((s) => visibility[s.id]);
  const earthSubjects = on.filter((s) => EARTH_SECTIONS.has(s.section) && !EARTH_CONTEXT.has(s.id));
  return {
    earthSubject: earthSubjects.length > 0,
    interiorSubject: earthSubjects.some((s) => s.section === 'Inside the Earth'),
    skySubject: on.some((s) => SKY_SECTIONS.has(s.section) && !SKY_CONTEXT.has(s.id)),
  };
}
