import { describe, it, expect } from 'vitest';
import type { Place } from './actions';
import { formatViewLink, linkPreview, namesAView, parseViewLink, type ViewLink } from './view-link';

const noSlugs = (): string | null => null;
const kilaueaSlug = (place: Place): string | null => (place.kind === 'at' && place.name === 'Kīlauea' ? 'kilauea' : null);
const view = (over: Partial<ViewLink>): ViewLink => ({ place: { kind: 'here' }, eyeM: null, look: null, timeMs: null, layers: null, ...over });

describe('formatViewLink', () => {
  it('writes the place as the path and the rest as short keys', () => {
    const href = formatViewLink(
      view({
        place: { kind: 'at', lat: 19.42, lon: -155.29, name: 'Kīlauea' },
        eyeM: -100_000,
        look: { azDeg: 90.04, altDeg: -5, fovDeg: 75 },
        timeMs: Date.parse('2026-12-20T18:00:20Z'),
        layers: { preset: 'sinking-plates' },
      }),
      '/',
      '',
      kilaueaSlug,
    );
    expect(href).toBe('/kilauea?eye=-100&look=90,-5,75&time=2026-12-20T18:00Z&preset=sinking-plates');
  });

  it('writes here as the root, the far side by name, and a place without a slug by its coordinates', () => {
    expect(formatViewLink(view({}), '/', '', noSlugs)).toBe('/');
    expect(formatViewLink(view({ place: { kind: 'antipode' } }), '/', '', noSlugs)).toBe('/far-side');
    expect(formatViewLink(view({ place: { kind: 'at', lat: 35.6812, lon: 139.7671, name: 'Tokyo Station' } }), '/app/', '', noSlugs)).toBe(
      '/app/@35.6812,139.7671?name=Tokyo+Station',
    );
  });

  it('leaves out the ground, keeps whole numbers whole, and lists the switches on', () => {
    expect(formatViewLink(view({ eyeM: 1.5 }), '/', '', noSlugs)).toBe('/');
    expect(formatViewLink(view({ eyeM: 1_000_000 }), '/', '', noSlugs)).toBe('/?eye=1000');
    expect(formatViewLink(view({ layers: { on: ['quakes', 'slabs'] } }), '/', '', noSlugs)).toBe('/?layers=quakes,slabs');
  });

  it('keeps keys it does not own, and drops its own old ones', () => {
    const href = formatViewLink(view({ eyeM: -10_000 }), '/', '?guide=down-through-the-earth&eyeKm=300&ma=200', noSlugs);
    expect(href).toBe('/?guide=down-through-the-earth&ma=200&eye=-10');
  });
});

describe('parseViewLink', () => {
  it('reads back what formatViewLink writes', () => {
    const link = parseViewLink('/kilauea', '?eye=-100&look=90,-5,75&time=2026-12-20T18:00Z&preset=sinking-plates', '/');
    expect(link).toEqual({
      place: { kind: 'slug', slug: 'kilauea' },
      eyeM: -100_000,
      look: { azDeg: 90, altDeg: -5, fovDeg: 75 },
      timeMs: Date.parse('2026-12-20T18:00:00Z'),
      layers: { preset: 'sinking-plates' },
    });
  });

  it('reads the root, the far side, coordinates with a name, and the older eyeKm', () => {
    expect(parseViewLink('/', '', '/')).toMatchObject({ place: { kind: 'here' } });
    expect(parseViewLink('/app/far-side', '', '/app/')).toMatchObject({ place: { kind: 'antipode' } });
    expect(parseViewLink('/@35.68,139.77', '?name=Tokyo', '/')).toMatchObject({ place: { kind: 'at', lat: 35.68, lon: 139.77, name: 'Tokyo' } });
    expect(parseViewLink('/@35.68,139.77', '', '/')).toMatchObject({ place: { name: '35.68, 139.77' } });
    expect(parseViewLink('/', '?eyeKm=300', '/')).toMatchObject({ eyeM: 300_000 });
    expect(parseViewLink('/', '?layers=', '/')).toMatchObject({ layers: { on: [] } });
  });

  it('says what it cannot read', () => {
    expect(parseViewLink('/@95,0', '', '/')).toHaveProperty('problem');
    expect(parseViewLink('/Kīlauea!', '', '/')).toHaveProperty('problem');
    expect(parseViewLink('/', '?eye=high', '/')).toHaveProperty('problem');
    expect(parseViewLink('/', '?look=90,-5', '/')).toHaveProperty('problem');
    expect(parseViewLink('/', '?time=soon', '/')).toHaveProperty('problem');
    expect(parseViewLink('/', '?layers=Quakes;drop', '/')).toHaveProperty('problem');
  });

  it('round-trips a coordinate place through its own format', () => {
    const original = view({ place: { kind: 'at', lat: -18.15, lon: -172.59, name: 'Tonga' }, eyeM: -300_000 });
    const href = formatViewLink(original, '/', '', noSlugs);
    const [path, search] = href.split('?');
    expect(parseViewLink(path, `?${search}`, '/')).toEqual(original);
  });
});

describe('namesAView', () => {
  it('is false for a bare root, true once anything is named', () => {
    expect(namesAView(view({}))).toBe(false);
    expect(namesAView(view({ eyeM: 1000 }))).toBe(true);
    expect(namesAView(view({ place: { kind: 'antipode' } }))).toBe(true);
  });
});

describe('linkPreview', () => {
  it('names the place, the height and the day', () => {
    const preview = linkPreview(view({ place: { kind: 'slug', slug: 'kilauea' }, eyeM: -100_000, timeMs: Date.parse('2011-03-11T05:46Z') }));
    expect(preview.title).toBe('Kīlauea · 100 km down · Transparent Earth');
    expect(preview.description).toBe(
      'See through the planet from 100 km under Kīlauea on 2011-03-11: the mantle and core, earthquakes and plates, and the sky below.',
    );
    expect(linkPreview(view({ eyeM: 300_000 })).description).toContain('from 300 km above where you stand');
  });
});
