import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { LabelData } from '../render/labels';
import { FAR_SIDE_SLUG, FEATURED_PLACES, SLUG_PATTERN, foldName, placeSlugs, slugOf, slugTitle } from './places';
import { indexLabels } from './targets';

const baked = (name: string): LabelData => JSON.parse(new TextDecoder().decode(readFileSync(`public/geo/${name}`))) as LabelData;
const index = indexLabels([baked('labels.json'), baked('geology.json'), baked('quakes.json')]);
const slugs = placeSlugs(index);

describe('foldName and slugOf', () => {
  it('fold accents, the okina, apostrophes and punctuation away', () => {
    expect(foldName('Kīlauea')).toBe('kilauea');
    expect(foldName('Hawaiʻi')).toBe('hawaii');
    expect(slugOf('St. Helens')).toBe('st-helens');
    expect(slugOf('Tonga–Pacific subduction')).toBe('tonga-pacific-subduction');
    expect(slugOf('Jason (Pacific LLSVP)')).toBe('jason-pacific-llsvp');
  });
});

describe('placeSlugs', () => {
  it('gives the featured places the slugs written for them, at the data’s positions', () => {
    expect(slugs.place('kilauea')).toEqual({ kind: 'at', lat: 19.42, lon: -155.29, name: 'Kīlauea' });
    expect(slugs.place('japan-trench')).toMatchObject({ lat: 38.3, lon: 142.37, name: 'Japan Trench' });
    for (const featured of FEATURED_PLACES) expect(slugs.place(featured.slug), featured.slug).not.toBeNull();
  });

  it('gives a name’s first kind the bare slug and the others their kind', () => {
    expect(slugs.place('iceland')).toMatchObject({ name: 'Iceland', lat: 64.78 });
    expect(slugs.place('yellowstone-hotspot')).toMatchObject({ name: 'Yellowstone', lat: 44 });
    expect(slugs.place('vesuvius')).toEqual({ kind: 'at', lat: 40.82, lon: 14.43, name: 'Vesuvius' });
  });

  it('names every place it stands at by one slug, and every slug reads back to its place', () => {
    for (const labels of index.values()) {
      for (const label of labels) {
        const place = { kind: 'at' as const, lat: label.lat, lon: label.lon, name: label.name };
        const slug = slugs.slugFor(place);
        // A featured label is reached under its title, by its own slug.
        if (slug === null) continue;
        expect(slug).toMatch(SLUG_PATTERN);
        expect(slug).not.toBe(FAR_SIDE_SLUG);
        expect(slugs.place(slug)).toMatchObject({ lat: label.lat, lon: label.lon });
      }
    }
    expect(slugs.slugFor({ kind: 'at', lat: 19.42, lon: -155.29, name: 'Kīlauea' })).toBe('kilauea');
  });

  it('has no slug for here, the far side, or a place no label has', () => {
    expect(slugs.slugFor({ kind: 'here' })).toBeNull();
    expect(slugs.slugFor({ kind: 'at', lat: 1, lon: 2, name: 'Nowhere' })).toBeNull();
    expect(slugs.place('no-such-place')).toBeNull();
  });
});

describe('slugTitle', () => {
  it('is the featured title, else the slug’s words capitalised', () => {
    expect(slugTitle('kilauea')).toBe('Kīlauea');
    expect(slugTitle('st-helens')).toBe('St Helens');
  });
});
