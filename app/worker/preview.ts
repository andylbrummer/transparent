/**
 * What a view path previews as, worked out from its URL alone (view/view-link.ts). Apart from the Worker's entry
 * module, which may export nothing but its handler: the runtime takes every export there for an entry point.
 */

import { isAppSearch, linkPreview, parseViewLink } from '../src/view/view-link';

/** Where the app is served. */
export const APP_ROOT = '/app/';

/** The app's folders of files, each served from / before the app moved under APP_ROOT. */
export const APP_FOLDERS = ['geo', 'guides', 'icons', 'media', 'sky', 'space', 'weather'] as const;

/** The longest title or description written into a page: a link's own name could otherwise be any length. */
export const MAX_PREVIEW_CHARS = 200;

/** One segment that names a view: no file extension (a coordinate pair's dots are not one). */
const isViewSegment = (segment: string): boolean => segment !== '' && !segment.includes('/') && (segment.startsWith('@') || !segment.includes('.'));

/** A path the app routes: its root, or one segment under it. */
export function isViewPath(pathname: string): boolean {
  return pathname.startsWith(APP_ROOT) && (pathname === APP_ROOT || isViewSegment(pathname.slice(APP_ROOT.length)));
}

/**
 * Where an address from before the app moved now is, on this site; null for one that has not moved. / itself is the
 * landing page, unless its search is one of the app's.
 */
export function movedTo({ pathname, search }: Pick<URL, 'pathname' | 'search'>): string | null {
  if (pathname === '/') return isAppSearch(search) ? `${APP_ROOT}${search}` : null;
  const rest = pathname.slice(1);
  if (rest === 'app') return `${APP_ROOT}${search}`;
  const moved = isViewSegment(rest) || rest === 'manifest.webmanifest' || APP_FOLDERS.some((folder) => rest.startsWith(`${folder}/`));
  return moved ? `${APP_ROOT}${rest}${search}` : null;
}

const clip = (text: string): string => (text.length > MAX_PREVIEW_CHARS ? `${text.slice(0, MAX_PREVIEW_CHARS - 1)}…` : text);

/** The title, description and address a page for `url` previews as; null where the link cannot be read. */
export function previewFor(url: URL): { readonly title: string; readonly description: string; readonly url: string } | null {
  const link = parseViewLink(url.pathname, url.search, APP_ROOT);
  if ('problem' in link) return null;
  const { title, description } = linkPreview(link);
  return { title: clip(title), description: clip(description), url: url.href };
}
