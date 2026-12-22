/**
 * transparent.curvatureofthemind.com's Worker. The landing page is at / and the app under /app/ (since 2026-12-22;
 * before, the app was at /). Here:
 *
 *   /app/ and /app/kilauea   the app's one index.html, its title, description and preview tags written for the view
 *                            the link names (view/view-link.ts): "Kīlauea · 100 km down · Transparent Earth"
 *   /kilauea, /?eye=-100     a link from before the move: sent on to the same view under /app/
 *   /geo/..., /icons/...     a file from before the move: sent on too, for a page left open and previews already shared
 *   POST /app/count          one use of one part of the site, counted (count.ts)
 *
 * Everything else is the static file. wrangler.jsonc sends the asset folders straight to the files. Otherwise GET and
 * HEAD only, no state, no user data; what a link says is written back into the page escaped, as text.
 */

import { COUNT_PATH, countUse, type CountEnv } from './count';
import { APP_ROOT, isViewPath, movedTo, previewFor } from './preview';

interface Env extends CountEnv {
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === COUNT_PATH) return countUse(request, env);
    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request);
    const moved = movedTo(url);
    // An hour, not for ever: a browser keeps a permanent redirect with no date until its cache is cleared.
    if (moved !== null) return new Response(null, { status: 301, headers: { location: moved, 'cache-control': 'max-age=3600' } });
    if (!isViewPath(url.pathname)) return env.ASSETS.fetch(request);
    const page = await env.ASSETS.fetch(new Request(new URL(APP_ROOT, url), { method: request.method, headers: request.headers }));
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
