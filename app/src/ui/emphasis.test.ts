import { describe, it, expect } from 'vitest';
import { LAYER_DEFINITIONS } from '../layers/registry';
import { emphasisOf } from './emphasis';
import { switchesWithLazyLayers } from './layers-panel';

const switches = switchesWithLazyLayers(LAYER_DEFINITIONS);
const emphasis = (...on: string[]) => emphasisOf(Object.fromEntries(switches.map((s) => [s.id, on.includes(s.id)])), switches);

describe('emphasisOf', () => {
  it('keeps the map and the naked-eye sky at full strength on their own', () => {
    const own = emphasis('globe-surface', 'political', 'place-labels', 'shell-core', 'stars', 'sun', 'planets', 'milky-way', 'sky-below-horizon');
    expect(own).toEqual({ earthSubject: false, interiorSubject: false, skySubject: false });
  });

  it('steps the map back for data on it, and the stars back for data on the sky', () => {
    expect(emphasis('globe-surface', 'stars', 'quakes')).toEqual({ earthSubject: true, interiorSubject: true, skySubject: false });
    expect(emphasis('globe-surface', 'stars', 'pulsars')).toEqual({ earthSubject: false, interiorSubject: false, skySubject: true });
    expect(emphasis('stars', 'sat-gnss')).toEqual({ earthSubject: true, interiorSubject: false, skySubject: true });
  });

  it('takes another picture of the surface for a subject: borders step back from it', () => {
    // The globe itself never dims a picture chosen in the base map's place (render/globe setSurfaceReceding).
    const pictures = switches.filter((s) => s.id.startsWith('surface-'));
    expect(pictures.length).toBeGreaterThan(0);
    for (const { id } of pictures) expect(emphasis(id).earthSubject, id).toBe(true);
  });
});
