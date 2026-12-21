// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { LabelData } from '../render/labels';
import type { Place } from '../view/actions';
import { indexLabels } from '../view/targets';
import { FEATURED_PLACES, foldName } from '../view/places';
import { MAX_RESULTS, PlacePicker, featuredChoices, searchPlaces } from './place-picker';

const baked = (name: string): LabelData => JSON.parse(new TextDecoder().decode(readFileSync(`public/geo/${name}`))) as LabelData;
const index = indexLabels([baked('labels.json'), baked('geology.json'), baked('quakes.json')]);

describe('foldName', () => {
  it('drops accents, the okina and apostrophes, and reads dashes as spaces', () => {
    expect(foldName('Kīlauea')).toBe('kilauea');
    expect(foldName('Hawaiʻi')).toBe('hawaii');
    expect(foldName('Tonga–Pacific  subduction')).toBe('tonga pacific subduction');
    expect(foldName("  Côte d'Ivoire ")).toBe('cote divoire');
  });
});

describe('featuredChoices', () => {
  it('finds every featured place in the baked names, at the data’s own position', () => {
    const choices = featuredChoices(index);
    expect(choices.map((choice) => choice.title)).toEqual(FEATURED_PLACES.map((featured) => featured.title));
    const kilauea = choices[0].place;
    expect(kilauea).toEqual({ kind: 'at', lat: 19.42, lon: -155.29, name: 'Kīlauea' });
  });

  it('leaves out a featured place the names lack rather than guess where it is', () => {
    expect(featuredChoices(new Map())).toEqual([]);
  });
});

describe('searchPlaces', () => {
  it('puts the whole name first, then names starting with it, then a word starting with it', () => {
    const titles = searchPlaces(index, 'texas').map((choice) => choice.title);
    expect(titles[0]).toBe('Texas');
    const japan = searchPlaces(index, 'japan').map((choice) => choice.title);
    expect(japan[0]).toBe('Japan');
    expect(japan).toContain('Japan Trench');
  });

  it('finds a name typed without its accents, and one typed with accents the data lacks', () => {
    expect(searchPlaces(index, 'kilauea')[0].title).toBe('Kīlauea');
    expect(searchPlaces(index, 'Kīlauea')[0].title).toBe('Kīlauea');
  });

  it('tells apart places that share a name by their kind', () => {
    const iceland = searchPlaces(index, 'iceland').filter((choice) => choice.title.startsWith('Iceland'));
    expect(iceland.map((choice) => [choice.title, choice.detail])).toEqual([
      ['Iceland', 'Country'],
      ['Iceland hotspot', 'A hotspot under a spreading ridge'],
      ['Iceland ULVZ', 'Deep in the mantle'],
    ]);
  });

  it('lists a featured place once, under its title, and not again under its label', () => {
    const japan = searchPlaces(index, 'japan');
    expect(japan.filter((choice) => choice.place.kind === 'at' && choice.place.lat === 38.3 && choice.place.lon === 142.37)).toHaveLength(1);
  });

  it('stands at the label’s position, named as the label is', () => {
    const [vesuvius] = searchPlaces(index, 'vesuvius');
    expect(vesuvius.place).toEqual({ kind: 'at', lat: 40.82, lon: 14.43, name: 'Vesuvius' });
    expect(vesuvius.detail).toBe('Volcano');
  });

  it('gives at most MAX_RESULTS, and nothing for nothing typed', () => {
    expect(searchPlaces(index, 'a').length).toBe(MAX_RESULTS);
    expect(searchPlaces(index, '  ')).toEqual([]);
    expect(searchPlaces(index, 'zzzqqq')).toEqual([]);
  });
});

describe('PlacePicker', () => {
  const make = (labels: typeof index | null = index, refuse = false) => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const stood: Place[] = [];
    let opened = 0;
    const picker = new PlacePicker({
      parent,
      labels: () => labels,
      stand: async (place) => {
        stood.push(place);
        return refuse ? { ok: false, message: 'no place there' } : { ok: true };
      },
      onOpen: () => opened++,
    });
    // By class: jsdom answers a scoped '#id' with the document's first element of that id, an earlier test's.
    const panel = parent.querySelector<HTMLElement>('.place-list')!;
    const titles = (): string[] => [...panel.querySelectorAll('.place-list__place strong')].map((title) => title.textContent ?? '');
    const type = (text: string): void => {
      const input = panel.querySelector<HTMLInputElement>('input')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };
    return { picker, panel, stood, titles, type, opened: () => opened };
  };

  it('opens on its button with here, the far side and the featured places, and closes what shares its corner', () => {
    const { picker, panel, titles, opened } = make();
    expect(panel.hidden).toBe(true);
    picker.button.click();
    expect(panel.hidden).toBe(false);
    expect(picker.button.getAttribute('aria-expanded')).toBe('true');
    expect(opened()).toBe(1);
    expect(titles().slice(0, 3)).toEqual(['Where you are', 'The far side', 'Kīlauea']);
  });

  it('lists what matches as it is typed, and says when nothing does', () => {
    const { picker, panel, titles, type } = make();
    picker.setOpen(true);
    type('yellowst');
    expect(titles()[0]).toBe('Yellowstone');
    type('zzzqqq');
    expect(titles()).toEqual([]);
    expect(panel.querySelector('.place-list__status')!.textContent).toContain('zzzqqq');
  });

  it('stands at the place chosen and closes', async () => {
    const { picker, panel, stood, type } = make();
    picker.setOpen(true);
    type('vesuvius');
    panel.querySelector<HTMLButtonElement>('.place-list__place')!.click();
    await Promise.resolve();
    expect(stood).toEqual([{ kind: 'at', lat: 40.82, lon: 14.43, name: 'Vesuvius' }]);
    expect(picker.isOpen()).toBe(false);
  });

  it('takes the first place on Enter, and goes back to here from the list', async () => {
    const { picker, panel, stood, type } = make();
    picker.setOpen(true);
    type('texas');
    panel.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await Promise.resolve();
    expect(stood[0]).toMatchObject({ kind: 'at', name: 'Texas' });
    picker.setOpen(true);
    panel.querySelector<HTMLButtonElement>('.place-list__place')!.click();
    await Promise.resolve();
    expect(stood[1]).toEqual({ kind: 'here' });
  });

  it('stays open and says why when the view refuses the place', async () => {
    const { picker, panel, type } = make(index, true);
    picker.setOpen(true);
    type('texas');
    panel.querySelector<HTMLButtonElement>('.place-list__place')!.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(picker.isOpen()).toBe(true);
    expect(panel.querySelector('.place-list__status')!.textContent).toBe('Could not stand at Texas: no place there');
  });

  it('offers here and the far side while the names load, and says they are loading', () => {
    const { picker, panel, titles, type } = make(null);
    picker.setOpen(true);
    expect(titles()).toEqual(['Where you are', 'The far side']);
    type('texas');
    expect(panel.querySelector('.place-list__status')!.textContent).toBe('The place names are still loading…');
  });

  it('closes on Escape and gives the focus back to its button', () => {
    const { picker, panel } = make();
    picker.setOpen(true);
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(picker.isOpen()).toBe(false);
    expect(document.activeElement).toBe(picker.button);
  });
});
