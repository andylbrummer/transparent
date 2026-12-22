/**
 * A view as a link, and a link as a view: what the address bar holds while the view moves, what Share copies, and
 * what the site's Worker reads to name a link in its preview. Pure, no DOM: the app (view-route.ts) and the Worker
 * (worker/index.ts) share it.
 *
 * Under the app's root (/app/ on the site):
 *
 *   /                          where the viewer is
 *   /far-side                  the far side from the viewer
 *   /kilauea                   a named place, by its slug (places.ts)
 *   /@19.42,-155.29?name=…     any other place on the ground
 *
 * and after it, every key optional:
 *
 *   eye=-100                   eye height in km, negative under the ground (eyeKm= is read too, as older links have it)
 *   look=90,-5,75              azimuth clockwise from north, altitude, field of view, in degrees
 *   time=2026-12-20T18:00Z     the clock stands at this minute and runs on in real time; without it, live time
 *   preset=sinking-plates      the layers as a preset sets them; or
 *   layers=quakes,slabs        exactly these switches on
 *
 * Any other key (guide=, step=, a layer's own such as ma=) is left as it is: this file owns only its own.
 *
 * The place is the one path segment after the app's root: the build's asset paths are relative (vite.config.ts), and
 * from one segment down they still resolve to the root.
 */

import type { Place } from './actions';
import { FAR_SIDE_SLUG, SLUG_PATTERN, slugTitle } from './places';

/** Where a link stands the view: as a Place, or a slug still to be looked up in the names. */
export type LinkPlace = Place | { readonly kind: 'slug'; readonly slug: string };

export interface ViewLink {
  readonly place: LinkPlace;
  /** Eye height in metres, negative under the ground; null where the link names none, which is the ground. */
  readonly eyeM: number | null;
  readonly look: { readonly azDeg: number; readonly altDeg: number; readonly fovDeg: number } | null;
  /** The instant the clock stands at; null for live time. */
  readonly timeMs: number | null;
  /** The layers: a preset by id, or exactly the switches on; null where the link names none. */
  readonly layers: { readonly preset: string } | { readonly on: readonly string[] } | null;
}

/** The keys this file reads and writes; every other is left to its owner. */
export const LINK_KEYS = ['eye', 'eyeKm', 'look', 'time', 'preset', 'layers', 'name'] as const;

/** Every key the app reads: these, a guide's, and the layers' own (wave playback, continents, ice sheets, core field). */
export const APP_KEYS: readonly string[] = [...LINK_KEYS, 'guide', 'step', 'quake', 'shadows', 'cutaway', 'ma', 'ice', 'core'];

/**
 * Whether a search is the app's. The app was at the site's root until 2026-12-22, so a link to / with one of its keys
 * is a link to a view, and one without - tracking keys a mail or a social site adds included - is to the landing page.
 */
export function isAppSearch(search: string): boolean {
  const params = new URLSearchParams(search);
  return APP_KEYS.some((key) => params.has(key));
}

const LAYER_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A number written short: at most `digits` decimals, no trailing zeros, no "-0". */
function short(value: number, digits: number): string {
  const fixed = value.toFixed(digits);
  const text = fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
  return text === '-0' ? '0' : text;
}

/** The path segment of a place, or null for here, which is the root. */
function placeSegment(place: LinkPlace, slugFor: (place: Place) => string | null): { segment: string; name: string | null } | null {
  switch (place.kind) {
    case 'here':
      return null;
    case 'antipode':
      return { segment: FAR_SIDE_SLUG, name: null };
    case 'slug':
      return { segment: place.slug, name: null };
    case 'at': {
      const slug = slugFor(place);
      if (slug !== null) return { segment: slug, name: null };
      return { segment: `@${short(place.lat, 4)},${short(place.lon, 4)}`, name: place.name };
    }
  }
}

/**
 * The link to `view`, under `root` (the app's own path, ending in /). `keep` is the search the page has now: keys
 * this file does not own stay as they are. `slugFor` names a place by its slug where it has one.
 */
export function formatViewLink(view: ViewLink, root: string, keep: string, slugFor: (place: Place) => string | null): string {
  const params = new URLSearchParams(keep);
  for (const key of LINK_KEYS) params.delete(key);
  const at = placeSegment(view.place, slugFor);
  if (at?.name) params.set('name', at.name);
  if (view.eyeM !== null && Math.abs(view.eyeM) >= 10) params.set('eye', short(view.eyeM / 1000, 3));
  if (view.look) {
    const azDeg = ((view.look.azDeg % 360) + 360) % 360;
    params.set('look', `${short(azDeg, 1)},${short(view.look.altDeg, 1)},${short(view.look.fovDeg, 1)}`);
  }
  // To the minute: a clock standing at a link's time runs on, and a link to the second would change every second.
  if (view.timeMs !== null) params.set('time', `${new Date(Math.round(view.timeMs / 60_000) * 60_000).toISOString().slice(0, 16)}Z`);
  if (view.layers && 'preset' in view.layers) params.set('preset', view.layers.preset);
  else if (view.layers) params.set('layers', view.layers.on.join(','));
  // Commas, colons and the @ read as they are: they are allowed in a query and a path, and a link is read by people.
  const search = params.toString().replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%40/g, '@');
  return `${root}${at ? encodeURI(at.segment) : ''}${search ? `?${search}` : ''}`;
}

/** What went wrong reading a link: said to the viewer, who otherwise sees a view that ignores what they followed. */
export interface LinkProblem {
  readonly problem: string;
}

/** The view a link names, read from its path below `root` and its search. A part that cannot be read is a problem. */
export function parseViewLink(pathname: string, search: string, root: string): ViewLink | LinkProblem {
  const params = new URLSearchParams(search);
  const segment = decodeURIComponent(pathname.startsWith(root) ? pathname.slice(root.length) : pathname.replace(/^\//, ''));
  let place: LinkPlace;
  if (segment === '' || segment === 'index.html') place = { kind: 'here' };
  else if (segment === FAR_SIDE_SLUG) place = { kind: 'antipode' };
  else if (segment.startsWith('@')) {
    const [lat, lon, extra] = segment.slice(1).split(',').map(Number);
    if (extra !== undefined || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return { problem: `The link’s place ${segment} is not a latitude and longitude.` };
    const name = params.get('name')?.trim() || `${short(lat, 2)}, ${short(lon, 2)}`;
    place = { kind: 'at', lat, lon, name };
  } else if (SLUG_PATTERN.test(segment)) place = { kind: 'slug', slug: segment };
  else return { problem: `The link names no place called “${segment}”.` };

  const eyeText = params.get('eye') ?? params.get('eyeKm');
  let eyeM: number | null = null;
  if (eyeText !== null && eyeText.trim() !== '') {
    const km = Number(eyeText);
    if (!Number.isFinite(km)) return { problem: `The link’s eye height ${eyeText} is not a number of kilometres.` };
    eyeM = km * 1000;
  }

  let look: ViewLink['look'] = null;
  const lookText = params.get('look');
  if (lookText !== null) {
    const parts = lookText.split(',').map(Number);
    const [azDeg, altDeg, fovDeg] = parts;
    if (parts.length !== 3 || !parts.every(Number.isFinite) || Math.abs(altDeg) > 90 || !(fovDeg > 0)) {
      return { problem: `The link’s look ${lookText} should be azimuth,altitude,field of view in degrees.` };
    }
    look = { azDeg: ((azDeg % 360) + 360) % 360, altDeg, fovDeg };
  }

  let timeMs: number | null = null;
  const timeText = params.get('time');
  if (timeText !== null) {
    timeMs = Date.parse(timeText);
    if (Number.isNaN(timeMs)) return { problem: `The link’s time ${timeText} is not an instant.` };
  }

  let layers: ViewLink['layers'] = null;
  const preset = params.get('preset');
  const on = params.get('layers');
  if (preset !== null) {
    if (!LAYER_ID.test(preset)) return { problem: `The link’s preset ${preset} is not a preset’s name.` };
    layers = { preset };
  } else if (on !== null) {
    const ids = on === '' ? [] : on.split(',');
    if (!ids.every((id) => LAYER_ID.test(id))) return { problem: `The link’s layers ${on} are not layer names.` };
    layers = { on: ids };
  }

  return { place, eyeM, look, timeMs, layers };
}

/** Whether a link names anything at all: a bare root is the app as it opens, and the router leaves it be. */
export function namesAView(link: ViewLink): boolean {
  return link.place.kind !== 'here' || link.eyeM !== null || link.look !== null || link.timeMs !== null || link.layers !== null;
}

/** A height's size in words for a preview, "100 km", "460 m"; null on the ground. */
function heightWords(eyeM: number | null): string | null {
  if (eyeM === null || Math.abs(eyeM) < 10) return null;
  const size = Math.abs(eyeM);
  return size < 1000 ? `${Math.round(size)} m` : `${short(size / 1000, size < 10_000 ? 1 : 0)} km`;
}

/** A place in words for a preview, where the names are not loaded: the slug's words, the link's name. */
function placeWords(place: LinkPlace): string | null {
  switch (place.kind) {
    case 'here':
      return null;
    case 'antipode':
      return 'The far side of the Earth';
    case 'slug':
      return slugTitle(place.slug);
    case 'at':
      return place.name;
  }
}

export const SITE_TITLE = 'Transparent Earth';

/** A link's title and description for its preview: "Kīlauea · 100 km down · Transparent Earth". */
export function linkPreview(link: ViewLink): { readonly title: string; readonly description: string } {
  const place = placeWords(link.place);
  const height = heightWords(link.eyeM);
  const below = link.eyeM !== null && link.eyeM < 0;
  const eye = height === null ? null : `${height} ${below ? 'down' : 'up'}`;
  const title = [place, eye, SITE_TITLE].filter((part): part is string => part !== null).join(' · ');
  const where = place ?? 'where you stand';
  const how = height === null ? `from ${where}` : `from ${height} ${below ? 'under' : 'above'} ${where}`;
  const when = link.timeMs !== null ? ` on ${new Date(link.timeMs).toISOString().slice(0, 10)}` : '';
  return { title, description: `See through the planet ${how}${when}: the mantle and core, earthquakes and plates, and the sky below.` };
}
