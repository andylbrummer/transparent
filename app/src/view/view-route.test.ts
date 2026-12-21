import { describe, it, expect } from 'vitest';
import type { ViewLink } from './view-link';
import { REWRITE_MS, SAMPLE_MS, SETTLE_MS, ViewRoute } from './view-route';

const here: ViewLink = { place: { kind: 'here' }, eyeM: null, look: { azDeg: 0, altDeg: 0, fovDeg: 60 }, timeMs: null, layers: { preset: 'default' } };

/** A page: a location the history writes, and a view that is whatever the test says it is. */
function page(path = '/', search = '') {
  const location = { pathname: path, search };
  const steps: string[] = [`${path}${search}`];
  const calls: string[] = [];
  const set = (href: string) => {
    const [p, s = ''] = href.split('?');
    location.pathname = p;
    location.search = s ? `?${s}` : '';
  };
  const history = {
    pushState: (_: unknown, __: string, href: string) => {
      steps.push(href);
      calls.push(`push ${href}`);
      set(href);
    },
    replaceState: (_: unknown, __: string, href: string) => {
      steps[steps.length - 1] = href;
      calls.push(`replace ${href}`);
      set(href);
    },
  };
  let current: ViewLink | null = here;
  const applied: { link: ViewLink; first: boolean }[] = [];
  const problems: string[] = [];
  const route = new ViewRoute({
    location: location as Location,
    history: history as unknown as History,
    root: '/',
    current: () => current,
    slugFor: () => null,
    apply: async (link, first) => {
      applied.push({ link, first });
      current = { ...here, ...link, look: link.look ?? here.look, layers: link.layers ?? here.layers };
    },
    onProblem: (message) => problems.push(message),
  });
  return {
    route,
    location,
    steps,
    calls,
    applied,
    problems,
    setView: (view: ViewLink | null) => (current = view),
    back: (href: string) => set(href),
  };
}

/** Run frames from `fromMs` to `toMs`, one each SAMPLE_MS. */
function run(route: ViewRoute, fromMs: number, toMs: number): void {
  for (let t = fromMs; t <= toMs; t += SAMPLE_MS) route.update(t);
}

describe('ViewRoute', () => {
  it('leaves the address bar alone until it starts, then writes the view into the step it is on', async () => {
    const p = page();
    run(p.route, 0, 2000);
    expect(p.calls).toEqual([]);
    await p.route.start();
    expect(p.applied).toEqual([]);
    run(p.route, 0, 0);
    expect(p.calls).toEqual(['replace /?look=0,0,60&preset=default']);
  });

  it('makes a move a step in the history once it has held for a while, and only then', async () => {
    const p = page();
    await p.route.start();
    run(p.route, 0, 0);
    p.setView({ ...here, eyeM: 300_000 });
    run(p.route, 1000, 1000 + SETTLE_MS - SAMPLE_MS);
    expect(p.calls.filter((call) => call.startsWith('push'))).toEqual([]);
    run(p.route, 1000 + SETTLE_MS, 1000 + SETTLE_MS);
    expect(p.calls.at(-1)).toBe('push /?eye=300&look=0,0,60&preset=default');
    expect(p.steps).toHaveLength(2);
  });

  it('counts a run of height steps as one move: the last', async () => {
    const p = page();
    await p.route.start();
    run(p.route, 0, 0);
    for (const [i, km] of [1, 10, 30, 100].entries()) {
      p.setView({ ...here, eyeM: km * 1000 });
      run(p.route, 1000 + i * SAMPLE_MS * 2, 1000 + i * SAMPLE_MS * 2 + SAMPLE_MS);
    }
    run(p.route, 3000, 3000 + SETTLE_MS);
    expect(p.calls.filter((call) => call.startsWith('push'))).toEqual(['push /?eye=100&look=0,0,60&preset=default']);
  });

  it('rewrites the step for an aim, at most once a REWRITE_MS', async () => {
    const p = page();
    await p.route.start();
    run(p.route, 0, 0);
    for (let t = 1000; t < 1000 + REWRITE_MS; t += SAMPLE_MS) {
      p.setView({ ...here, look: { azDeg: t / 10, altDeg: 0, fovDeg: 60 } });
      p.route.update(t);
    }
    expect(p.calls.filter((call) => call.startsWith('replace'))).toHaveLength(2);
    expect(p.steps).toHaveLength(1);
  });

  it('leaves the address bar alone while the view is not the viewer’s', async () => {
    const p = page();
    await p.route.start();
    p.setView(null);
    run(p.route, 0, 5000);
    expect(p.calls).toEqual([]);
  });

  it('follows the link the page opened with, then writes it as the app does', async () => {
    const p = page('/kilauea', '?eye=-100.0');
    await p.route.start();
    expect(p.applied).toEqual([{ first: true, link: { place: { kind: 'slug', slug: 'kilauea' }, eyeM: -100_000, look: null, timeMs: null, layers: null } }]);
    expect(p.calls).toEqual(['replace /kilauea?eye=-100&look=0,0,60&preset=default']);
  });

  it('follows Back to the step it goes to, without making it a new step', async () => {
    const p = page();
    await p.route.start();
    run(p.route, 0, 0);
    p.setView({ ...here, eyeM: 300_000 });
    run(p.route, 1000, 1000 + SETTLE_MS + SAMPLE_MS);
    expect(p.steps).toHaveLength(2);
    p.back('/?look=0,0,60&preset=default');
    await p.route.onPopState();
    expect(p.applied.at(-1)).toEqual({ first: false, link: { ...here, eyeM: null } });
    run(p.route, 5000, 5000 + SETTLE_MS * 2);
    expect(p.calls.filter((call) => call.startsWith('push'))).toHaveLength(1);
  });

  it('says what it cannot read in a link, and stands nowhere for it', async () => {
    const p = page('/@95,0');
    await p.route.start();
    expect(p.problems).toHaveLength(1);
    expect(p.applied).toEqual([]);
  });
});
