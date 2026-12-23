/** Traces the planets' field lines in a worker: lines.ts sends what to trace, and gets back what to draw. */

import { linePairs, tracedLines } from './field';
import type { Trace } from './lines';

addEventListener('message', ({ data }: MessageEvent<readonly Trace[]>) => {
  for (const { id, arches, around } of data) {
    const pairs = linePairs(tracedLines(id, arches, around));
    postMessage({ id, pairs }, { transfer: [pairs.positions.buffer, pairs.colours.buffer, pairs.runs.buffer] });
  }
});
