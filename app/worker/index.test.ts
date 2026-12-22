// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import worker from './index';
import { MAX_PREVIEW_CHARS, isViewPath, previewFor } from './preview';

describe('isViewPath', () => {
  it('takes the root and one segment with no extension, coordinates included', () => {
    for (const path of ['/', '/kilauea', '/far-side', '/@19.42,-155.29']) expect(isViewPath(path)).toBe(true);
  });

  it('leaves files and deeper paths to the assets', () => {
    for (const path of ['/sw.js', '/manifest.webmanifest', '/index.html', '/geo/labels.json', '/assets/index-abc.js', '/a/b']) {
      expect(isViewPath(path)).toBe(false);
    }
  });
});

describe('previewFor', () => {
  it('names a featured place by its title, with the eye height', () => {
    const preview = previewFor(new URL('https://transparent.curvatureofthemind.com/kilauea?eye=-100&look=90,-5,75'));
    expect(preview?.title).toBe('Kīlauea · 100 km down · Transparent Earth');
    expect(preview?.description).toContain('from 100 km under Kīlauea');
    expect(preview?.url).toBe('https://transparent.curvatureofthemind.com/kilauea?eye=-100&look=90,-5,75');
  });

  it('names any other slug by its words, a coordinate place by its name, the root by the site', () => {
    expect(previewFor(new URL('https://x.test/st-helens'))?.title).toBe('St Helens · Transparent Earth');
    expect(previewFor(new URL('https://x.test/@35.68,139.77?name=Tokyo&eye=300'))?.title).toBe('Tokyo · 300 km up · Transparent Earth');
    expect(previewFor(new URL('https://x.test/'))?.title).toBe('Transparent Earth');
  });

  it('keeps a long name to a preview’s length, and leaves an unreadable link alone', () => {
    const long = previewFor(new URL(`https://x.test/@1,2?name=${'a'.repeat(500)}`));
    expect(long?.title.length).toBe(MAX_PREVIEW_CHARS);
    expect(previewFor(new URL('https://x.test/@95,0'))).toBeNull();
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

  const assets = (asked: string[]) => ({
    fetch: async (request: Request) => {
      asked.push(new URL(request.url).pathname);
      return new Response('<title>Transparent Earth</title>', { headers: { 'content-type': 'text/html' } });
    },
  });

  it('hands a file straight to the assets', async () => {
    const asked: string[] = [];
    await worker.fetch(new Request('https://x.test/sw.js'), { ASSETS: assets(asked) });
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
    const response = await worker.fetch(new Request('https://x.test/japan-trench?eye=1000'), { ASSETS: assets(asked) });
    expect(response.ok).toBe(true);
    expect(asked).toEqual(['/']);
    expect(written).toContainEqual(['title', 'text', 'Japan Trench · 1000 km up · Transparent Earth']);
    expect(written).toContainEqual(['meta[property="og:url"]', 'content', 'https://x.test/japan-trench?eye=1000']);
  });

  it('passes any method but GET and HEAD straight to the assets', async () => {
    const asked: string[] = [];
    await worker.fetch(new Request('https://x.test/kilauea', { method: 'POST' }), { ASSETS: assets(asked) });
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
    for (const entry of readdirSync('public')) {
      if (entry.startsWith('_')) continue;
      const folder = statSync(`public/${entry}`).isDirectory();
      expect(skipped, entry).toContain(folder ? `!/${entry}/*` : `!/${entry}`);
    }
  });
});
