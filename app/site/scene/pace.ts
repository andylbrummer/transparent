/**
 * How many pixels a chapter is drawn with, for how fast this machine draws it. Each chapter has its own: one that is dear to draw
 * does not blur the others.
 */

/** A frame every 16.7 ms is what most screens show; up to here only the odd one is missed. */
const SMOOTH_MS = 20;
const SLOW_MS = 30;
const HOPELESS_MS = 80;
/** The fewest pixels, to one of the page's, for the sake of smoothness, and to be watchable at all. */
const SHARP_RATIO = 0.8;
const LEAST_RATIO = 0.6;

export class Pace {
  ratio: number;
  /** What a frame took before any pixels were given up. */
  private first: number | undefined;
  private settled = false;

  constructor(private readonly full: number) {
    this.ratio = full;
  }

  /** Takes in how long frames have been taking, ms. False if this machine cannot draw the chapter at all. */
  judge(median: number): boolean {
    if (this.settled || median <= SMOOTH_MS) return true;
    this.first ??= median;
    const least = Math.min(this.full, median > SLOW_MS ? LEAST_RATIO : SHARP_RATIO);
    if (this.ratio > least) {
      this.ratio = Math.max(least, this.ratio * 0.8);
      return true;
    }
    if (median > HOPELESS_MS) return false;
    this.settled = true;
    // Fewer pixels did not help: something else holds the frames back, a screen or a battery saver that shows 30 a second. Back to all of them.
    if (median > this.first * 0.9) this.ratio = this.full;
    return true;
  }
}
