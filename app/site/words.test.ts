import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fillWords } from './words';
import { parseViewLink } from '../src/view/view-link';
import { LAYER_PRESETS } from '../src/ui/presets';
import { USAGE_DETAIL } from '../src/usage';
import { CHAPTERS } from './scene/chapters';
import { CUES, counted, distance } from './scene/film';

const page = readFileSync('site/index.html', 'utf8');
const copy: unknown = JSON.parse(readFileSync('site/copy.json', 'utf8'));
const attributes = (name: string): string[] => [...page.matchAll(new RegExp(` ${name}="([^"]*)"`, 'g'))].map((found) => (found[1] ?? '').replace(/&amp;/g, '&'));

/** Every path to words in copy.json. */
function paths(value: unknown, at = ''): string[] {
  if (typeof value === 'string') return [at];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) => paths(inner, at ? `${at}.${key}` : key));
}

describe('the landing page', () => {
  it('is filled from copy.json, and uses all of it', () => {
    expect(fillWords(page, copy)).not.toContain('{{');
    expect(paths(copy).filter((path) => !page.includes(`{{${path}}}`))).toEqual([]);
  });

  it('escapes the words, and refuses a name with none', () => {
    expect(fillWords('<p>{{a.b}}</p>', { a: { b: 'x < "y" & z' } })).toBe('<p>x &lt; &quot;y&quot; &amp; z</p>');
    expect(() => fillWords('{{a.c}}', { a: {} })).toThrow('a.c');
  });

  it('links each stop to a view the app can open', () => {
    const views = attributes('href').filter((href) => href.startsWith('app/') && href.includes('preset='));
    expect(views).toHaveLength(5);
    for (const href of views) {
      const [path = '', search = ''] = `/${href}`.split('?');
      const link = parseViewLink(path, `?${search}`, '/app/');
      expect(link, href).not.toHaveProperty('problem');
      expect(LAYER_PRESETS.map((preset) => preset.id)).toContain(new URLSearchParams(search).get('preset'));
    }
    for (const href of attributes('href').filter((at) => at.includes('guide='))) {
      expect(existsSync(`public/guides/${href.split('guide=')[1] ?? ''}/guide.json`), href).toBe(true);
    }
  });

  it('has its pictures, and counts only words the counter takes', () => {
    for (const file of [...attributes('src'), ...attributes('srcset')]) expect(existsSync(`site/${file}`), file).toBe(true);
    for (const word of attributes('data-count')) expect(word).toMatch(USAGE_DETAIL);
  });

  it('has a chapter, and a recording to stand in for it, for each reel of the film', async () => {
    const reels = attributes('data-chapter');
    expect(reels).toEqual(Object.keys(CHAPTERS));
    for (const id of reels) {
      expect(existsSync(`site/public/reels/${id}.mp4`), id).toBe(true);
      const chapter = (await CHAPTERS[id]?.())?.chapter;
      expect(chapter?.id).toBe(id);
      expect(chapter?.poster, id).toBeLessThan(chapter?.seconds ?? 0);
      const captions = Object.keys((copy as { reels: Record<string, { captions: object }> }).reels[id]?.captions ?? {});
      expect(CUES[id]?.map((cue) => cue.caption), id).toEqual(captions);
    }
  });

  it('counts a height, a depth, a width of sky and a raised contrast', () => {
    expect([distance(-0.412), distance(3.776), distance(-6371)]).toEqual(['−412 m', '3.8 km', '−6,371 km']);
    expect([counted({ degrees: 0.27 }), counted({ degrees: 49, contrast: 8000 }), counted({ km: 0, degrees: 4 }), counted({})]).toEqual(['0.3°', '×8,000', '0 m', '']);
  });
});
