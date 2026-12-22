/** The live solar wind for a layer: asked for again every few minutes, and the baked reading if none ever comes. */

import type { LayerContext } from '../types';
import { SOLAR_WIND_PATH, fetchSwpcJson, loadSpaceWeatherSnapshot, parseSolarWind, parseSwpcTime, type SolarWind } from './space-weather';

const REFRESH_MS = 5 * 60 * 1000;

export interface WindFeed {
  /** Settles once the first reading is shown; rejects if there is none, live or baked. */
  readonly first: Promise<void>;
  /** Call each frame: asks again when it is time. */
  tick(wallMs: number): void;
  dispose(): void;
}

export function createWindFeed(context: LayerContext, layer: string, show: (wind: SolarWind, fromNetwork: boolean) => void): WindFeed {
  let lastFetch = performance.now();
  let busy = false;
  let disposed = false;
  let shown = false;

  const give = (wind: SolarWind, fromNetwork: boolean): void => {
    if (disposed) return;
    shown = true;
    show(wind, fromNetwork);
  };

  async function refresh(): Promise<void> {
    if (busy || disposed) return;
    busy = true;
    try {
      const wind = parseSolarWind(await fetchSwpcJson(context, SOLAR_WIND_PATH));
      if (!wind) throw new Error('no complete solar wind reading');
      give(wind, true);
    } catch (error) {
      // A reading already showing stays: an older real one beats the snapshot.
      if (!shown) {
        console.error(`${layer}: live solar wind unavailable, using the baked snapshot`, error);
        const { time, speedKmS, densityCm3, bzNt } = (await loadSpaceWeatherSnapshot(context)).solarWind;
        give({ timeMs: parseSwpcTime(time), speedKmS, densityCm3, bzNt }, false);
      }
    } finally {
      busy = false;
    }
  }

  return {
    first: refresh(),
    tick(wallMs) {
      if (wallMs - lastFetch <= REFRESH_MS) return;
      lastFetch = wallMs;
      void refresh();
    },
    dispose() {
      disposed = true;
    },
  };
}
