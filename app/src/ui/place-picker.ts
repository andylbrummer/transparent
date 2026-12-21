/**
 * Stand somewhere else: a Places button under Guides, and a panel with a search over every name the app has baked
 * (geo/labels.json, geology.json, quakes.json: countries, states, cities, volcanoes, hotspots, subduction zones,
 * deep structures, great earthquakes), a few places where the ground under the viewer is worth seeing, and the way
 * back to where the viewer is. Choosing one asks the view to stand there; the eye keeps its height, and the place
 * chip says where the view stands (view-chips.ts).
 *
 * The names are the ones already loaded for the labels: nothing more is fetched. Until they arrive the panel offers
 * only here and the far side.
 */

import type { LabelKind, PlaceLabel } from '../render/labels';
import type { Place } from '../view/actions';
import type { LabelIndex } from '../view/targets';

/** One place the panel offers: what it says, and where choosing it stands the view. */
export interface PlaceChoice {
  readonly title: string;
  /** What kind of place, or why it is worth standing at. */
  readonly detail: string;
  readonly place: Place;
}

/**
 * The places offered before anything is typed: where what lies under the ground is the point. Each is a baked
 * label, found by its name and kind, so its position is the data's, never typed in twice. `title` is what the panel
 * and the place chip say, when the label's own name would say less.
 */
export const FEATURED_PLACES: readonly { readonly name: string; readonly kind: LabelKind; readonly title: string; readonly detail: string }[] = [
  { name: 'Kilauea', kind: 'volcano', title: 'Kīlauea', detail: 'Hawaiʻi’s active volcano, over the hotspot' },
  { name: 'M9.1 Japan 2011', kind: 'quake', title: 'Japan Trench', detail: 'Where the 2011 Tōhoku rupture began' },
  { name: 'Yellowstone', kind: 'volcano', title: 'Yellowstone', detail: 'A caldera over a hotspot, under a continent' },
  { name: 'Iceland', kind: 'hotspot', title: 'Iceland', detail: 'A hotspot under a spreading ridge' },
  { name: 'Mariana–Pacific subduction', kind: 'subduction', title: 'Mariana Trench', detail: 'The deepest trench, over a steep slab' },
  { name: 'Nazca–South America subduction', kind: 'subduction', title: 'Chile', detail: 'The Nazca plate sinking under the Andes' },
  { name: 'Tonga–Pacific subduction', kind: 'subduction', title: 'Tonga', detail: 'Over the deepest earthquakes' },
  { name: 'Afar', kind: 'hotspot', title: 'Afar', detail: 'Where Africa is splitting apart' },
];

/** What each kind of label is called in the panel. */
const KIND_WORDS: Readonly<Record<LabelKind, string>> = {
  country: 'Country',
  state: 'State or province',
  city: 'City',
  plate: 'Tectonic plate',
  deep: 'Deep in the mantle',
  hotspot: 'Hotspot',
  quake: 'Great earthquake',
  subduction: 'Subduction zone',
  volcano: 'Volcano',
};

/** Which kinds come first among names that match as well: the ones people mean most often. */
const KIND_RANK: Readonly<Record<LabelKind, number>> = {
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

/** At most this many results: past it, typing more narrows faster than scrolling. */
export const MAX_RESULTS = 12;

export const HERE_CHOICE: PlaceChoice = { title: 'Where you are', detail: 'Back to your own place', place: { kind: 'here' } };
export const FAR_SIDE_CHOICE: PlaceChoice = { title: 'The far side', detail: 'Straight through the Earth from you', place: { kind: 'antipode' } };

/** Folded for matching: no accents, okina or apostrophes, dashes as spaces, lower case. "Kīlauea" finds "Kilauea". */
export function foldName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u02bb\u02bc'’`]/g, '')
    .replace(/[-–—_.,()/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** How well a folded name matches a folded query: 0 the whole name, 1 its start, 2 a word's start, 3 inside; null none. */
function matchRank(name: string, query: string): number | null {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(` ${query}`)) return 2;
  return name.includes(query) ? 3 : null;
}

const atLabel = (label: PlaceLabel, title = label.name): Place => ({ kind: 'at', lat: label.lat, lon: label.lon, name: title });

/** The featured places as choices, each found in `index`; one the index lacks is left out rather than guessed. */
export function featuredChoices(index: LabelIndex): PlaceChoice[] {
  const choices: PlaceChoice[] = [];
  for (const featured of FEATURED_PLACES) {
    const label = index.get(featured.name)?.find((candidate) => candidate.kind === featured.kind);
    if (label) choices.push({ title: featured.title, detail: featured.detail, place: atLabel(label, featured.title) });
  }
  return choices;
}

/**
 * The places whose names match `query`, best first: the whole name, then its start, then a word's start, then
 * anywhere; among equals the kinds people mean most often, then the pipeline's own rank, then the shorter name.
 * Featured places match by their title, in place of their label. At most MAX_RESULTS.
 */
export function searchPlaces(index: LabelIndex, query: string): PlaceChoice[] {
  const folded = foldName(query);
  if (folded === '') return [];
  const found: { choice: PlaceChoice; rank: number; kindRank: number; priority: number }[] = [];
  // A featured place is its label under a better title: listed once, as featured.
  const featuredAt = new Set<string>();
  for (const featured of featuredChoices(index)) {
    if (featured.place.kind === 'at') featuredAt.add(`${featured.place.lat},${featured.place.lon}`);
    const rank = matchRank(foldName(featured.title), folded);
    if (rank !== null) found.push({ choice: featured, rank, kindRank: -1, priority: 0 });
  }
  for (const [name, labels] of index) {
    const rank = matchRank(foldName(name), folded);
    if (rank === null) continue;
    for (const label of labels) {
      if (featuredAt.has(`${label.lat},${label.lon}`)) continue;
      found.push({
        choice: { title: label.name, detail: KIND_WORDS[label.kind], place: atLabel(label) },
        rank,
        kindRank: KIND_RANK[label.kind],
        priority: label.priority,
      });
    }
  }
  found.sort((a, b) => a.rank - b.rank || a.kindRank - b.kindRank || a.priority - b.priority || a.choice.title.length - b.choice.title.length);
  return found.slice(0, MAX_RESULTS).map((entry) => entry.choice);
}

export interface PlacePickerDeps {
  readonly parent: HTMLElement;
  /** The baked names, or null while they load. Read at each search. */
  readonly labels: () => LabelIndex | null;
  /** Stand the view at `place`; a refusal comes back as its message, shown in the panel. */
  stand(place: Place): Promise<{ readonly ok: true } | { readonly ok: false; readonly message: string }>;
  /** The panel has opened: whatever else shares its corner closes. */
  onOpen(): void;
}

export class PlacePicker {
  readonly button: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly status: HTMLParagraphElement;
  private readonly items: HTMLUListElement;
  private shown: readonly PlaceChoice[] = [];
  /** Why the last choice was refused, shown until the search changes. */
  private refusal: string | null = null;

  constructor(private readonly deps: PlacePickerDeps) {
    const doc = deps.parent.ownerDocument;
    this.button = doc.createElement('button');
    this.button.type = 'button';
    this.button.id = 'places-toggle';
    this.button.textContent = 'Places';
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', 'place-list');
    this.button.addEventListener('click', () => this.setOpen(this.panel.hidden));

    this.panel = doc.createElement('section');
    this.panel.id = 'place-list';
    this.panel.className = 'place-list';
    this.panel.hidden = true;
    this.panel.setAttribute('aria-label', 'Places');
    const heading = doc.createElement('h2');
    heading.className = 'place-list__heading';
    heading.textContent = 'Stand somewhere else';
    this.input = doc.createElement('input');
    this.input.type = 'search';
    this.input.className = 'place-list__search';
    this.input.placeholder = 'Search a country, city or volcano';
    this.input.setAttribute('aria-label', 'Search places');
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    this.input.addEventListener('input', () => {
      this.refusal = null;
      this.render();
    });
    // Enter takes the first place listed, as a search box does.
    this.input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || this.shown.length === 0) return;
      e.preventDefault();
      void this.choose(this.shown[0]);
    });
    this.status = doc.createElement('p');
    this.status.className = 'place-list__status';
    this.status.setAttribute('role', 'status');
    this.status.hidden = true;
    this.items = doc.createElement('ul');
    this.items.className = 'place-list__items';
    this.panel.append(heading, this.input, this.status, this.items);
    // Escape closes the panel and gives the focus back to its button, as a menu does.
    this.panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      this.setOpen(false);
      this.button.focus();
    });
    deps.parent.append(this.button, this.panel);
  }

  isOpen(): boolean {
    return !this.panel.hidden;
  }

  setOpen(open: boolean): void {
    if (open === this.isOpen()) return;
    this.panel.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    this.deps.onOpen();
    this.refusal = null;
    this.render();
    // With a mouse, typing can start at once; on a touch screen the keyboard would cover the places listed.
    if (this.panel.ownerDocument.defaultView?.matchMedia?.('(pointer: fine)').matches) this.input.focus();
  }

  dispose(): void {
    this.button.remove();
    this.panel.remove();
  }

  /** The list for what is typed now: matches; or with nothing typed, here, the far side and the featured places. */
  private render(): void {
    const index = this.deps.labels();
    const query = this.input.value;
    const doc = this.panel.ownerDocument;
    if (foldName(query) === '') {
      this.shown = [HERE_CHOICE, FAR_SIDE_CHOICE, ...(index ? featuredChoices(index) : [])];
    } else {
      this.shown = index ? searchPlaces(index, query) : [];
    }
    this.items.replaceChildren(
      ...this.shown.map((choice) => {
        const item = doc.createElement('li');
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'place-list__place';
        const title = doc.createElement('strong');
        title.textContent = choice.title;
        const detail = doc.createElement('span');
        detail.textContent = choice.detail;
        button.append(title, detail);
        button.addEventListener('click', () => void this.choose(choice));
        item.appendChild(button);
        return item;
      }),
    );
    const typed = foldName(query) !== '';
    const message =
      this.refusal ??
      (typed && !index ? 'The place names are still loading…' : typed && this.shown.length === 0 ? `No place called “${query.trim()}”.` : null);
    this.status.textContent = message ?? '';
    this.status.hidden = message === null;
  }

  private async choose(choice: PlaceChoice): Promise<void> {
    const outcome = await this.deps.stand(choice.place);
    if (outcome.ok) {
      this.input.value = '';
      this.setOpen(false);
      return;
    }
    this.refusal = `Could not stand at ${choice.title}: ${outcome.message}`;
    this.render();
  }
}
