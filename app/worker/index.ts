/**
 * transparent.curvatureofthemind.com's Worker: every page of the app is the one index.html, and a link to a view previews as
 * that view. A path the app routes (view/view-link.ts) - the root or one segment, /kilauea, /far-side,
 * /@19.42,-155.29 - is answered with index.html, its title, description and preview tags written for the view the
 * link names: "Kīlauea · 100 km down · Transparent Earth". Everything else is the static file, as before.
 *
 * Only paths that could be a view reach this code: wrangler.jsonc sends the asset folders straight to the files.
 * GET and HEAD only, no state, no user data; what the link says is written back into the page escaped, as text.
 */

import { isViewPath, previewFor } from './preview';

interface Env {
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if ((request.method !== 'GET' && request.method !== 'HEAD') || !isViewPath(url.pathname)) return env.ASSETS.fetch(request);
    const page = await env.ASSETS.fetch(new Request(new URL('/', url), { method: request.method, headers: request.headers }));
    const preview = previewFor(url);
    if (!page.ok || preview === null) return page;
    const content = (value: string): HTMLRewriterElementHandler => ({
      element: (element) => {
        element.setAttribute('content', value);
      },
    });
    return new HTMLRewriter()
      .on('title', {
        element: (element) => {
          element.setInnerContent(preview.title);
        },
      })
      .on('meta[name="description"]', content(preview.description))
      .on('meta[property="og:title"]', content(preview.title))
      .on('meta[property="og:description"]', content(preview.description))
      .on('meta[property="og:url"]', content(preview.url))
      .transform(page);
  },
};
