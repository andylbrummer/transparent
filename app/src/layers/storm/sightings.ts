/**
 * Where people saw the aurora on 10 and 11 May 2024, each report from the time it was made as the clock runs through
 * the storm; at any other time, all of them.
 */

import { GeoMarkers } from '../../render/geo-markers';
import type { LayerContext, LayerInstance } from '../types';
import { STORM_FOLDER, sightingAlpha, sightingColor, type StormData } from './data';

const REBUILD_MS = 5 * 60_000;

export async function createStormSightingsLayer(context: LayerContext): Promise<LayerInstance> {
  const data = await context.fetchJson<StormData>(context.assetUrl(`${STORM_FOLDER}storm.json`));
  const markers = new GeoMarkers('storm-sightings', context.skyUniforms.uPixelRatio);
  context.earthRoot.add(markers.object);
  let builtFor = NaN;

  function build(ms: number): void {
    const shown = data.sightings
      .map((sighting) => ({ sighting, alpha: sightingAlpha(data, sighting, ms) }))
      .filter(({ alpha }) => alpha > 0);
    markers.setMarkers(
      shown.map(({ sighting, alpha }) => ({ lon: sighting[1], lat: sighting[2], shape: 'disc', color: sightingColor(sighting[3]), sizePx: 8, alpha })),
    );
    context.setStatus(`${shown.length} of ${data.sightings.length} reports`, 'info');
  }

  return {
    setVisible(visible) {
      markers.object.visible = visible;
    },
    update(frame) {
      const slot = Math.floor(frame.date.getTime() / REBUILD_MS);
      if (slot === builtFor) return;
      builtFor = slot;
      build(slot * REBUILD_MS);
    },
    dispose() {
      markers.dispose();
    },
  };
}
