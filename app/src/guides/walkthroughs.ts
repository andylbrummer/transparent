/**
 * The guides that are a feature of their own: the worst the sky can do, told one after another. The layers panel offers
 * them beside its presets and the guide list puts them under their own heading; the rest of the guides stand above.
 */

export interface Walkthrough {
  /** The guide's id: its folder under public/guides. */
  readonly id: string;
  /** A button's name for it, shorter than the guide's own title. */
  readonly label: string;
  readonly description: string;
}

export interface WalkthroughSet {
  readonly heading: string;
  readonly walkthroughs: readonly Walkthrough[];
}

export const DEATH_FROM_THE_SKIES: WalkthroughSet = {
  heading: 'Death from the skies',
  walkthroughs: [
    { id: 'the-day-the-dinosaurs-died', label: 'Dinosaur extinction', description: 'Guide: the asteroid of 66 million years ago, its crater and what followed' },
    { id: 'a-massive-solar-storm', label: 'Massive solar storm', description: 'Guide: a great flare, the cloud behind it, and what they do to the Earth' },
    { id: 'rocks-from-space', label: 'Rocks from space', description: 'Guide: Chelyabinsk, Tunguska, the great craters, and Apophis in 2029' },
    { id: 'when-stars-die', label: 'When stars die', description: 'Guide: supernovae, the brightest flash ever recorded, and the end of the Sun' },
  ],
};
