/**
 * What a view path previews as, worked out from its URL alone (view/view-link.ts). Apart from the Worker's entry
 * module, which may export nothing but its handler: the runtime takes every export there for an entry point.
 */

import { linkPreview, parseViewLink } from '../src/view/view-link';

/** The longest title or description written into a page: a link's own name could otherwise be any length. */
export const MAX_PREVIEW_CHARS = 200;

/** A path the app routes: the root, or one segment with no file extension (a coordinate pair's dots are not one). */
export function isViewPath(pathname: string): boolean {
  if (pathname === '/') return true;
  const segment = pathname.slice(1);
  if (segment === '' || segment.includes('/')) return false;
  return segment.startsWith('@') || !segment.includes('.');
}

const clip = (text: string): string => (text.length > MAX_PREVIEW_CHARS ? `${text.slice(0, MAX_PREVIEW_CHARS - 1)}…` : text);

/** The title, description and address a page for `url` previews as; null where the link cannot be read. */
export function previewFor(url: URL): { readonly title: string; readonly description: string; readonly url: string } | null {
  const link = parseViewLink(url.pathname, url.search, '/');
  if ('problem' in link) return null;
  const { title, description } = linkPreview(link);
  return { title: clip(title), description: clip(description), url: url.href };
}
