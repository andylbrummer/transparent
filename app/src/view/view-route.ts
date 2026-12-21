/**
 * The address bar follows the view, and the view follows the address bar (spec/guides.md, decided 2026-12-21):
 * whatever the viewer sees is a link they can copy, Back goes back to where they last stood, and a link someone
 * sends opens the view they sent.
 *
 * A move - another place, another eye height - is a step in the history, once the view has settled there; the rest
 * - the aim, the time, the layers - rewrites the step the viewer is on, at most once a second, as browsers limit how
 * often a page may. While a guide holds the view, or AR, the address bar is left as it is: the view is not the
 * viewer's to share then.
 */

import type { Place } from './actions';
import { formatViewLink, namesAView, parseViewLink, type ViewLink } from './view-link';

/** How often the view is read for the link. */
export const SAMPLE_MS = 250;
/** How long a move must hold before it is a step in the history: a run of height steps is one step. */
export const SETTLE_MS = 800;
/** The fewest milliseconds between rewrites of the step the viewer is on. */
export const REWRITE_MS = 1000;

export interface ViewRouteDeps {
  readonly location: Pick<Location, 'pathname' | 'search'>;
  readonly history: Pick<History, 'pushState' | 'replaceState'>;
  /** The app's own path, ending in /: links are made below it. */
  readonly root: string;
  /** The view now as a link; null while it is not the viewer's to share (a guide, AR, no place yet). */
  current(): ViewLink | null;
  slugFor(place: Place): string | null;
  /** Put the view where `link` says, resolving when it is there. `first`: the page is opening, nothing to ease from. */
  apply(link: ViewLink, first: boolean): Promise<void>;
  /** A link that cannot be read, in words for the viewer. */
  onProblem(message: string): void;
  /** The address bar now holds `view`: for the page's title, which names the step in the history. */
  written?(view: ViewLink): void;
}

/** The part of a link that makes it a move: the path and the eye height. */
function moveOf(href: string): string {
  const [path, search = ''] = href.split('?');
  const params = new URLSearchParams(search);
  return `${path}?${Number(params.get('eye') ?? params.get('eyeKm') ?? 0)}`;
}

export class ViewRoute {
  /** The link the history step the viewer is on holds. */
  private shown: string;
  /** A move seen but not yet settled, and since when. */
  private pending: { move: string; sinceMs: number } | null = null;
  private lastSampleMs = Number.NEGATIVE_INFINITY;
  private lastRewriteMs = Number.NEGATIVE_INFINITY;
  /** Following a link: the view is on its way there, and what it shows meanwhile is not a link. */
  private following = false;
  private started = false;

  constructor(private readonly deps: ViewRouteDeps) {
    this.shown = deps.location.pathname + deps.location.search;
  }

  /** The link to the view now: what Share hands on. The page's own address until the view can be read. */
  href(): string {
    const view = this.deps.current();
    return view === null ? this.deps.location.pathname + this.deps.location.search : this.format(view);
  }

  /**
   * Start: follow the address the page opened with, if it names a view, then keep the address bar on the view. Call
   * once the place names are loaded, as a slug needs them.
   */
  async start(): Promise<void> {
    this.started = true;
    await this.follow(true);
  }

  /** The browser went back or forward: stand where that step says. */
  async onPopState(): Promise<void> {
    if (!this.started) return;
    this.pending = null;
    await this.follow(false);
  }

  /** Call every frame: reads the view a few times a second and writes the address bar when it has moved. */
  update(nowMs: number): void {
    if (!this.started || this.following || nowMs - this.lastSampleMs < SAMPLE_MS) return;
    this.lastSampleMs = nowMs;
    const view = this.deps.current();
    if (view === null) {
      this.pending = null;
      return;
    }
    const href = this.format(view);
    if (href === this.shown) {
      this.pending = null;
      return;
    }
    const move = moveOf(href);
    if (move !== moveOf(this.shown)) {
      if (this.pending?.move !== move) this.pending = { move, sinceMs: nowMs };
      else if (nowMs - this.pending.sinceMs >= SETTLE_MS) {
        this.deps.history.pushState(null, '', href);
        this.shown = href;
        this.deps.written?.(view);
        this.pending = null;
        this.lastRewriteMs = nowMs;
      }
      return;
    }
    this.pending = null;
    if (nowMs - this.lastRewriteMs < REWRITE_MS) return;
    this.deps.history.replaceState(null, '', href);
    this.shown = href;
    this.lastRewriteMs = nowMs;
    this.deps.written?.(view);
  }

  private format(view: ViewLink): string {
    return formatViewLink(view, this.deps.root, this.deps.location.search, (place) => this.deps.slugFor(place));
  }

  private async follow(first: boolean): Promise<void> {
    const { pathname, search } = this.deps.location;
    this.shown = pathname + search;
    const link = parseViewLink(pathname, search, this.deps.root);
    if ('problem' in link) {
      this.deps.onProblem(link.problem);
      return;
    }
    // A bare root on opening is the app as it always opened; going back to one is going back to here.
    if (first && !namesAView(link)) return;
    this.following = true;
    try {
      await this.deps.apply(link, first);
    } finally {
      this.following = false;
    }
    // The link as this app writes it: the same step, in the words the view will keep it in from here on.
    const view = this.deps.current();
    if (view === null) return;
    this.shown = this.format(view);
    this.deps.history.replaceState(null, '', this.shown);
    this.deps.written?.(view);
    this.lastRewriteMs = Number.NEGATIVE_INFINITY;
  }
}
