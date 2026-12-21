/**
 * The places a view can stand at by name, and the short names links give them. Pure: the app's place picker and
 * router use it with the label index loaded at startup, and the site's Worker uses the featured list alone to name
 * a link's place in its preview, with no data loaded.
 *
 * Every baked label (geo/labels.json, geology.json, quakes.json) gets a slug, its name folded: "St. Helens" is
 * st-helens. Names that fold alike are told apart by kind for all but the one people mean most often: iceland is the
 * country, iceland-hotspot the hotspot. The featured places have slugs of their own, written here, so the links the
 * picker offers first never move. Slugs are worked out from the data: a later bake that adds a namesake of a lower
 * rank leaves every slug in use as it was.
 */

import type { LabelKind, PlaceLabel } from '../render/labels';
import type { Place } from './actions';
import type { LabelIndex } from './targets';

/**
 * The places offered before anything is typed: where what lies under the ground is the point. Each is a baked
 * label, found by its name and kind, so its position is the data's, never typed in twice. `title` is what the panel
 * and the place chip say, when the label's own name would say less; `slug` is its path in a link.
 */
export const FEATURED_PLACES: readonly {
  readonly name: string;
  readonly kind: LabelKind;
  readonly title: string;
  readonly detail: string;
  readonly slug: string;
}[] = [
  { name: 'Kilauea', kind: 'volcano', title: 'Kīlauea', detail: 'Hawaiʻi’s active volcano, over the hotspot', slug: 'kilauea' },
  { name: 'M9.1 Japan 2011', kind: 'quake', title: 'Japan Trench', detail: 'Where the 2011 Tōhoku rupture began', slug: 'japan-trench' },
  { name: 'Yellowstone', kind: 'volcano', title: 'Yellowstone', detail: 'A caldera over a hotspot, under a continent', slug: 'yellowstone' },
  { name: 'Iceland', kind: 'hotspot', title: 'Iceland hotspot', detail: 'A hotspot under a spreading ridge', slug: 'iceland-hotspot' },
  { name: 'Mariana–Pacific subduction', kind: 'subduction', title: 'Mariana Trench', detail: 'The deepest trench, over a steep slab', slug: 'mariana-trench' },
  { name: 'Nazca–South America subduction', kind: 'subduction', title: 'Andes', detail: 'The Nazca plate sinking under South America', slug: 'andes' },
  { name: 'Tonga–Pacific subduction', kind: 'subduction', title: 'Tonga Trench', detail: 'Over the deepest earthquakes', slug: 'tonga-trench' },
  { name: 'Afar', kind: 'hotspot', title: 'Afar', detail: 'Where Africa is splitting apart', slug: 'afar' },
];

/** The far side's slug. Taken before any label's, as the featured slugs are. */
export const FAR_SIDE_SLUG = 'far-side';

/** Which kinds come first among names alike: the ones people mean most often. */
export const KIND_RANK: Readonly<Record<LabelKind, number>> = {
  country: 0,
  state: 1,
  city: 1,
  hotspot: 2,
  subduction: 2,
  plate: 2,
  volcano: 3,
  quake: 3,
  deep: 3,
};

/** Folded for matching: no accents, okina or apostrophes, dashes as spaces, lower case. "Kīlauea" finds "Kilauea". */
export function foldName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u02bb\u02bc'’`]/g, '')
    .replace(/[-–—_.,()/]+/g, ' ')
    .replace(/[^a-zA-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** A name as a path segment: folded, words joined by hyphens. */
export function slugOf(text: string): string {
  return foldName(text).replace(/ /g, '-');
}

/** A slug as it may appear in a link: lower-case letters and digits in hyphen-joined words. */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A featured place as the picker shows it and the router stands at it. */
export interface FeaturedPlace {
  readonly title: string;
  readonly detail: string;
  readonly slug: string;
  readonly place: Place;
}

type AtPlace = Extract<Place, { kind: 'at' }>;

const atLabel = (label: PlaceLabel, title = label.name): AtPlace => ({ kind: 'at', lat: label.lat, lon: label.lon, name: title });

/** The featured places, each found in `index`; one the index lacks is left out rather than guessed. */
export function featuredPlaces(index: LabelIndex): FeaturedPlace[] {
  const found: FeaturedPlace[] = [];
  for (const featured of FEATURED_PLACES) {
    const label = index.get(featured.name)?.find((candidate) => candidate.kind === featured.kind);
    if (label) found.push({ title: featured.title, detail: featured.detail, slug: featured.slug, place: atLabel(label, featured.title) });
  }
  return found;
}

const placeKey = (place: AtPlace): string => `${place.lat},${place.lon},${place.name}`;

/** Every named place's slug, both ways. */
export interface PlaceSlugs {
  /** Where `slug` stands the view; null for a slug no place has. */
  place(slug: string): Place | null;
  /** The slug of a place at a label or a featured place exactly as they stand the view; null for any other. */
  slugFor(place: Place): string | null;
}

/** The slugs of the featured places and of every label in `index`. */
export function placeSlugs(index: LabelIndex): PlaceSlugs {
  const bySlug = new Map<string, Place>();
  const byPlace = new Map<string, string>();
  const take = (slug: string, place: AtPlace): void => {
    bySlug.set(slug, place);
    if (!byPlace.has(placeKey(place))) byPlace.set(placeKey(place), slug);
  };
  const featuredAt = new Set<string>();
  for (const featured of featuredPlaces(index)) {
    if (featured.place.kind !== 'at') continue;
    take(featured.slug, featured.place);
    featuredAt.add(`${featured.place.lat},${featured.place.lon}`);
  }
  // Labels grouped by the slug their name folds to; the featured labels have theirs already.
  const groups = new Map<string, PlaceLabel[]>();
  for (const labels of index.values()) {
    for (const label of labels) {
      if (featuredAt.has(`${label.lat},${label.lon}`)) continue;
      const base = slugOf(label.name);
      if (base === '') continue;
      const group = groups.get(base);
      if (group) group.push(label);
      else groups.set(base, [label]);
    }
  }
  for (const [base, group] of groups) {
    group.sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.priority - b.priority || a.lat - b.lat || a.lon - b.lon);
    group.forEach((label, i) => {
      let slug = i === 0 && !bySlug.has(base) && base !== FAR_SIDE_SLUG ? base : `${base}-${label.kind}`;
      for (let n = 2; bySlug.has(slug) || slug === FAR_SIDE_SLUG; n++) slug = `${base}-${label.kind}-${n}`;
      take(slug, atLabel(label));
    });
  }
  return {
    place: (slug) => bySlug.get(slug) ?? null,
    slugFor: (place) => (place.kind === 'at' ? (byPlace.get(placeKey(place)) ?? null) : null),
  };
}

/** A slug in words, for a link's preview where the names are not loaded: the featured title, else its words capitalised. */
export function slugTitle(slug: string): string {
  const featured = FEATURED_PLACES.find((place) => place.slug === slug);
  if (featured) return featured.title;
  return slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
