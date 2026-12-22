// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import worker from './index';
import { APP_FOLDERS, MAX_PREVIEW_CHARS, isViewPath, movedTo, previewFor } from './preview';

describe('isViewPath', () => {
  it('takes the app’s root and one segment under it with no extension, coordinates included', () => {
    for (const path of ['/app/', '/app/kilauea', '/app/far-side', '/app/@19.42,-155.29']) expect(isViewPath(path)).toBe(true);
  });

  it('leaves files and deeper paths to the assets', () => {
    for (const path of ['/', '/app', '/sw.js', '/app/sw.js', '/app/index.html', '/app/geo/labels.json', '/app/a/b', '/kilauea']) {
      expect(isViewPath(path)).toBe(false);
    }
  });
});

describe('movedTo', () => {
  const moved = (path: string): string | null => movedTo(new URL(path, 'https://x.test'));

  it('sends a view’s link, a guide’s and a file’s from before the app moved on to it, search and all', () => {
    expect(moved('/kilauea?eye=-100&look=90,-5,75')).toBe('/app/kilauea?eye=-100&look=90,-5,75');
    expect(moved('/@35.68,139.77?name=Tokyo')).toBe('/app/@35.68,139.77?name=Tokyo');
    expect(moved('/?eye=9000&preset=surface')).toBe('/app/?eye=9000&preset=surface');
    expect(moved('/?guide=down-through-the-earth')).toBe('/app/?guide=down-through-the-earth');
    expect(moved('/?quake=tohoku2011')).toBe('/app/?quake=tohoku2011');
    expect(moved('/icons/screen-wide.jpg')).toBe('/app/icons/screen-wide.jpg');
    expect(moved('/manifest.webmanifest')).toBe('/app/manifest.webmanifest');
    expect(moved('/app')).toBe('/app/');
  });

  it('leaves the landing page, its files and the app where they are', () => {
    for (const path of ['/', '/?utm_source=mail', '/sw.js', '/robots.txt', '/app/', '/app/kilauea', '/app/geo/labels.json']) expect(moved(path), path).toBeNull();
  });

  it('never sends anyone off the site', () => {
    for (const path of ['//evil.test', '//evil.test/geo/x', '/\\evil.test', '/%2F%2Fevil.test']) {
      const to = movedTo({ pathname: path, search: '' });
      if (to !== null) expect(new URL(to, 'https://x.test').origin, path).toBe('https://x.test');
    }
  });

  it('knows every folder the app serves', () => {
    expect(readdirSync('public').filter((entry) => statSync(`public/${entry}`).isDirectory())).toEqual([...APP_FOLDERS]);
  });
});

describe('previewFor', () => {
  it('names a featured place by its title, with the eye height', () => {
    const preview = previewFor(new URL('https://transparent.curvatureofthemind.com/app/kilauea?eye=-100&look=90,-5,75'));
    expect(preview?.title).toBe('Kīlauea · 100 km down · Transparent Earth');
    expect(preview?.description).toContain('from 100 km under Kīlauea');
    expect(preview?.url).toBe('https://transparent.curvatureofthemind.com/app/kilauea?eye=-100&look=90,-5,75');
  });

  it('names any other slug by its words, a coordinate place by its name, the root by the site', () => {
    expect(previewFor(new URL('https://x.test/app/st-helens'))?.title).toBe('St Helens · Transparent Earth');
    expect(previewFor(new URL('https://x.test/app/@35.68,139.77?name=Tokyo&eye=300'))?.title).toBe('Tokyo · 300 km up · Transparent Earth');
    expect(previewFor(new URL('https://x.test/app/'))?.title).toBe('Transparent Earth');
  });

  it('keeps a long name to a preview’s length, and leaves an unreadable link alone', () => {
    const long = previewFor(new URL(`https://x.test/app/@1,2?name=${'a'.repeat(500)}`));
    expect(long?.title.length).toBe(MAX_PREVIEW_CHARS);
    expect(previewFor(new URL('https://x.test/app/@95,0'))).toBeNull();
  });
});

describe('the entry module', () => {
  it('exports its handler and nothing else, as the Workers runtime requires', async () => {
    expect(Object.keys(await import('./index'))).toEqual(['default']);
  });
});

describe('fetch', () => {
  const original = (globalThis as { HTMLRewriter?: unknown }).HTMLRewriter;
  afterEach(() => {
    (globalThis as { HTMLRewriter?: unknown }).HTMLRewriter = original;
  });

  const env = (asked: string[]) => ({
    USAGE: { writeDataPoint: () => undefined },
    COUNT_LIMIT: { limit: async () => ({ success: true }) },
    ASSETS: {
      fetch: async (request: Request) => {
        asked.push(new URL(request.url).pathname);
        return new Response('<title>Transparent Earth</title>', { headers: { 'content-type': 'text/html' } });
      },
    },
  });

  it('hands a file straight to the assets', async () => {
    const asked: string[] = [];
    await worker.fetch(new Request('https://x.test/sw.js'), env(asked));
    expect(asked).toEqual(['/sw.js']);
  });

  it('answers a view path with the app’s page, its tags written for the view', async () => {
    const written: [string, string, string][] = [];
    (globalThis as { HTMLRewriter?: unknown }).HTMLRewriter = class {
      on(selector: string, handlers: { element(element: unknown): void }) {
        handlers.element({
          setInnerContent: (text: string) => written.push([selector, 'text', text]),
          setAttribute: (name: string, value: string) => written.push([selector, name, value]),
        });
        return this;
      }
      transform(response: Response) {
        return response;
      }
    };
    const asked: string[] = [];
    const response = await worker.fetch(new Request('https://x.test/app/japan-trench?eye=1000'), env(asked));
    expect(response.ok).toBe(true);
    expect(asked).toEqual(['/app/']);
    expect(written).toContainEqual(['title', 'text', 'Japan Trench · 1000 km up · Transparent Earth']);
    expect(written).toContainEqual(['meta[property="og:url"]', 'content', 'https://x.test/app/japan-trench?eye=1000']);
  });

  it('sends an old link on without asking the assets', async () => {
    const asked: string[] = [];
    const response = await worker.fetch(new Request('https://x.test/kilauea?eye=60'), env(asked));
    expect([response.status, response.headers.get('location'), asked]).toEqual([301, '/app/kilauea?eye=60', []]);
  });

  it('counts a use posted to the app', async () => {
    const body = '["open","app"]';
    const headers = { origin: 'https://x.test', 'content-length': String(body.length) };
    expect((await worker.fetch(new Request('https://x.test/app/count', { method: 'POST', body, headers }), env([]))).status).toBe(204);
  });

  it('passes any other method but GET and HEAD straight to the assets', async () => {
    const asked: string[] = [];
    await worker.fetch(new Request('https://x.test/kilauea', { method: 'POST' }), env(asked));
    expect(asked).toEqual(['/kilauea']);
  });
});

describe('wrangler.jsonc', () => {
  it('sends every top-level file and folder the site serves straight to the assets, not through the Worker', () => {
    const config = JSON.parse(
      readFileSync('../wrangler.jsonc', 'utf8')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//'))
        .join('\n'),
    ) as { assets: { run_worker_first: string[] } };
    const skipped = config.assets.run_worker_first.filter((pattern) => pattern.startsWith('!'));
    for (const [from, at] of [['public', '/app/'], ['site/public', '/']]) {
      for (const entry of readdirSync(from)) {
        if (entry.startsWith('_')) continue;
        const folder = statSync(`${from}/${entry}`).isDirectory();
        expect(skipped, entry).toContain(folder ? `!${at}${entry}/*` : `!${at}${entry}`);
      }
    }
  });
});
