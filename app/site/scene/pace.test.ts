import { describe, expect, it } from 'vitest';
import { Pace } from './pace';

/** Plays a machine whose frames take `fixed` ms and `fill` ms more for each pixel to one of the page's. */
function play(full: number, fixed: number, fill: number, judged = 12): Pace {
  const pace = new Pace(full);
  for (let i = 0; i < judged; i++) if (!pace.judge(fixed + fill * pace.ratio ** 2)) throw new Error('hopeless');
  return pace;
}

describe('the pace of a chapter', () => {
  it('keeps every pixel where frames keep up', () => {
    expect(play(1.5, 10, 2).ratio).toBe(1.5);
  });

  it('gives up only as many pixels as it takes to keep up', () => {
    const { ratio } = play(1.5, 4, 12);
    expect(4 + 12 * ratio ** 2).toBeLessThanOrEqual(20);
    expect(ratio).toBeGreaterThan(0.8);
  });

  it('does not blur the picture for a few frames a second more', () => {
    expect(play(1, 18, 9).ratio).toBe(0.8);
  });

  it('gives the pixels back where a screen shows only 30 frames a second', () => {
    expect(play(1.5, 33.3, 0).ratio).toBe(1.5);
  });

  it('calls a machine hopeless only at the fewest pixels', () => {
    const pace = new Pace(1);
    const judged: boolean[] = [];
    do judged.push(pace.judge(200)); while (judged.at(-1) && judged.length < 10);
    expect(judged).toEqual([true, true, true, false]);
    expect(pace.ratio).toBe(0.6);
  });
});
