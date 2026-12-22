/** The film's chapters, each its own download: only what is on the screen, and the one after it, are fetched. */

import type { Chapter } from './chapter';

export const CHAPTERS: Readonly<Record<string, () => Promise<{ readonly chapter: Chapter }>>> = {
  'los-angeles': () => import('./los-angeles'),
  platform: () => import('./platform'),
  'mount-fuji': () => import('./mount-fuji'),
  everest: () => import('./everest'),
  sun: () => import('./sun'),
  sky: () => import('./sky'),
};
