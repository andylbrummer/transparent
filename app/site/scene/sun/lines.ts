/** Has field lines traced off the page's own thread, where the seconds it takes would hold up every frame. */

import type { BodyId } from './course';
import type { LinePairs } from './field';

export interface Trace {
  readonly id: BodyId;
  readonly arches: readonly number[];
  readonly around: number;
}

/** The lines of each planet asked for, in the order asked: each can be waited for by itself. */
export function traced(asked: readonly Trace[]): ReadonlyMap<BodyId, Promise<LinePairs>> {
  const worker = new Worker(new URL('./tracer.ts', import.meta.url), { type: 'module' });
  let left = asked.length;
  const lines = new Map(asked.map(({ id }) => [id, new Promise<LinePairs>((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<{ readonly id: BodyId; readonly pairs: LinePairs }>) => {
      if (data.id !== id) return;
      resolve(data.pairs);
      if (--left === 0) worker.terminate();
    });
    worker.addEventListener('error', (problem) => {
      worker.terminate();
      reject(new Error(`field lines of ${id}: ${problem.message}`));
    });
  })]));
  // Whoever waits for one hears that it failed; until someone does, that is not a second problem.
  for (const each of lines.values()) each.catch(() => undefined);
  worker.postMessage(asked);
  return lines;
}
