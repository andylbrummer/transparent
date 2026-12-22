/**
 * What the site counts: which parts of it are used, as an event and one short word about it ("layer slabs"), and
 * nothing about who used them. No cookie, no identifier, no address, no position: a place is counted only when it is
 * one the picker offers first, and any other is "other". Each thing is counted once a page load.
 *
 * Counted only at the site's own address, by its Worker (worker/count.ts), which keeps the counts in Workers Analytics
 * Engine; `npm run usage` reads them. GitHub Pages and a local build count nothing, and neither does a browser that
 * asks not to be tracked. The landing page (site/), the app and the Worker share this file.
 */

export const USAGE_EVENTS = ['landing', 'landing-link', 'open', 'preset', 'layer', 'place', 'guide', 'share', 'height', 'mode'] as const;
export type UsageEvent = (typeof USAGE_EVENTS)[number];

/** A detail is one of the site's own ids: a layer's, a preset's, a guide's. */
export const USAGE_DETAIL = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_USAGE_DETAIL = 60;

/** The one host that counts. */
export const COUNTING_HOST = 'transparent.curvatureofthemind.com';

export interface UsageDeps {
  readonly hostname: string;
  readonly navigator: Pick<Navigator, 'sendBeacon'> & { readonly doNotTrack?: string | null; readonly globalPrivacyControl?: boolean };
  /** Where counts are posted: `count` under the app's root. */
  readonly url: string;
}

export type Count = (event: UsageEvent, detail: string) => void;

/** A counter for this page load; one that does nothing where nothing is to be counted. */
export function createUsage({ hostname, navigator, url }: UsageDeps): Count {
  if (hostname !== COUNTING_HOST || navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true) return () => undefined;
  const counted = new Set<string>();
  return (event, detail) => {
    const body = JSON.stringify([event, detail]);
    if (counted.has(body)) return;
    counted.add(body);
    navigator.sendBeacon(url, body);
  };
}

/**
 * Count what is done with the app's own controls, read from the page as it happens: only a person's click or change,
 * never a switch a preset, a guide or a link flipped. Returns what stops it.
 */
export function countControls(root: HTMLElement, count: Count): () => void {
  const onChange = (event: Event): void => {
    const box = event.target;
    if (event.isTrusted && box instanceof HTMLInputElement && box.checked && box.dataset.layer) count('layer', box.dataset.layer);
  };
  const onClick = (event: Event): void => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const preset = event.target.closest<HTMLElement>('[data-preset]')?.dataset.preset;
    if (preset) count('preset', preset);
    else if (event.target.closest('#share-view')) count('share', 'view');
    else if (event.target.closest('#eye-height')) count('height', 'moved');
    else if (event.target.closest('#cardboard-toggle')) count('mode', 'cardboard');
    else if (event.target.closest('#ar-toggle')) count('mode', 'ar');
  };
  // Capturing, so a control that stops its own click is still counted.
  root.addEventListener('change', onChange, true);
  root.addEventListener('click', onClick, true);
  return () => {
    root.removeEventListener('change', onChange, true);
    root.removeEventListener('click', onClick, true);
  };
}
