# Transparent Earth

## Exposure

| listener | posture | notes |
|---|---|---|
| Vite dev server (`npm run dev`) | `loopback` | `127.0.0.1:5173`; pass `--host` only for a one-off phone session |
| `transparent.curvatureofthemind.com` (Cloudflare Worker `transparent`) | `public` | static assets, plus `app/worker/index.ts` for view paths (`wrangler.jsonc`) |

The public site is a static build with no authentication, by decision: it
serves the same files as the GitHub Pages deploy and holds no user data.
Headers live in `app/public/_headers`.

The address moved from sbdev.io on 2026-12-22 (decided with the user: nothing
public on sbdev.io). The guide video's storage moved with it, to
media.transparent.curvatureofthemind.com.

Since 2026-12-21 (decided with the user, for shareable views) a Worker
answers the paths the app routes - the root and one path segment such as
`/kilauea` - with `index.html`, its title, description and link-preview tags
written for the view the link names (`app/src/view/view-link.ts`). It keeps
no state, reads nothing but the URL, writes what the URL says back into the
page only as escaped text, cut to 200 characters, and hands anything but GET
and HEAD straight to the assets. `run_worker_first` keeps every asset folder
and top-level file away from it; a test holds that list to `app/public`.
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
