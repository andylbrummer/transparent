/** The landing page's two moving parts: the mark on the rail, and the counts (src/usage.ts). The page works without either. */

import { createUsage } from '../src/usage';

/** The rail runs from the first stop's height down to the last one's depth, all to one scale. */
const stops = [...document.querySelectorAll<HTMLElement>('.stop')];
const kms = stops.map((stop) => Number(stop.dataset.km));
const top = kms[0] ?? 0;
const span = top - (kms[kms.length - 1] ?? 0);
const rail = document.querySelector<HTMLElement>('.core');
const still = matchMedia('(prefers-reduced-motion: reduce)');

function placeMark(): void {
  // The stop whose boundary was the last to pass the middle of the screen; on the way to it the mark is on the move.
  const middle = innerHeight / 2;
  let km = top;
  stops.forEach((stop, i) => {
    if (i === 0) return;
    const past = (innerHeight - stop.getBoundingClientRect().top) / innerHeight;
    const share = still.matches ? Number(past * innerHeight >= middle) : Math.min(1, Math.max(0, past));
    km += ((kms[i] ?? 0) - (kms[i - 1] ?? 0)) * share;
  });
  rail?.style.setProperty('--at', String((top - km) / span));
}

let waiting = false;
function onMove(): void {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    placeMark();
  });
}
addEventListener('scroll', onMove, { passive: true });
addEventListener('resize', onMove);
placeMark();

const count = createUsage({ hostname: location.hostname, navigator, url: 'app/count' });
count('landing', 'page');
document.addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-count]') : null;
  if (event.isTrusted && link?.dataset.count) count('landing-link', link.dataset.count);
});
