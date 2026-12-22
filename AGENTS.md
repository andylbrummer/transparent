# Transparent Earth

## Exposure

| listener | posture | notes |
|---|---|---|
| Vite dev server (`npm run dev`) | `loopback` | `127.0.0.1:5173`; pass `--host` only for a one-off phone session |
| `transparent.curvatureofthemind.com` (Cloudflare Worker `transparent`) | `public` | the landing page at `/` and the app at `/app/`, static; plus `app/worker/index.ts` for view paths and `POST /app/count` (`wrangler.jsonc`) |

The public site is a static build with no authentication, by decision: it
serves the same files as the GitHub Pages deploy and holds no user data.
Headers live in `app/site/public/_headers`.

Since 2026-12-22 (decided with the user) the landing page (`app/site`) is at
`/` and the app at `/app/`. The Worker sends view links, guide links and files
from before that on with a 301 (`movedTo` in `app/worker/preview.ts`), and
`app/site/public/sw.js` retires the service worker the app had at the root.
Installed apps keep their identity: the manifest's `id` is still the root.

## Usage counts

Since 2026-12-22 (decided with the user) the site counts which of its parts
are used: a layer or preset turned on by hand, a guide or place opened, a link
of the landing page followed. `app/src/usage.ts` sends an event name and one of
the site's own ids to `POST /app/count`, on transparent.curvatureofthemind.com
only and never for a browser that sends Do Not Track or Global Privacy Control.
The Worker (`app/worker/count.ts`) writes those two words to the Analytics
Engine dataset `transparent_usage`: no cookie, identifier, address or position,
and nothing shaped like one is accepted. The endpoint is public and
unauthenticated by nature; its caps are same-origin only, 120 bytes a body and
60 posts a minute per address (the address is only the rate limiter's key and
is not stored). Read the counts with
`beaglectl secret run CLOUDFLARE_API_TOKEN -- npm run usage`.
The landing page's privacy line says this to visitors: change both together.

The address moved from sbdev.io on 2026-12-22 (decided with the user: nothing
public on sbdev.io). The guide video's storage moved with it, to
media.transparent.curvatureofthemind.com.

Since 2026-12-21 (decided with the user, for shareable views) a Worker
answers the paths the app routes - `/app/` and one path segment under it such as
`/app/kilauea` - with `index.html`, its title, description and link-preview tags
written for the view the link names (`app/src/view/view-link.ts`). It keeps
no state, reads nothing but the URL, writes what the URL says back into the
page only as escaped text, cut to 200 characters, and hands anything but GET
and HEAD, and the count above, straight to the assets. `run_worker_first` keeps every asset folder
and top-level file away from it; a test holds that list to `app/public`
and `app/site/public`.
GitHub Pages cannot run code: its `404.html` sends a view path on to
transparent.curvatureofthemind.com.

## Deploy

A push to `main` deploys both sites. GitHub Pages builds in Actions
(`.github/workflows/deploy.yml`). transparent.curvatureofthemind.com is a Cloudflare Worker
serving `app/dist` as static assets, deployed by Cloudflare Workers Builds
from this repository with the build command
`npm ci && npm run lint && npm run typecheck && npm test && npm run build`
and the deploy command `npx wrangler deploy`. No Cloudflare token is stored
in GitHub.

Manual deploy, from a workstation holding the `CLOUDFLARE_API_TOKEN` secret:
`npm run build && beaglectl secret run CLOUDFLARE_API_TOKEN -- npx wrangler deploy`. The token
needs Workers Scripts edit. The custom domain is attached to the Worker
once, outside `wrangler.jsonc` (`PUT /accounts/{account}/workers/domains`):
that token lacks Workers Routes, which a `routes` entry would need on
every deploy.

The site moved off beagle-ab on 2026-11-11: its auto-deploy timer is
disabled and its containers are down.
