import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fillWords } from './words';
import { parseViewLink } from '../src/view/view-link';
import { LAYER_PRESETS } from '../src/ui/presets';
import { USAGE_DETAIL } from '../src/usage';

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
    expect(views).toHaveLength(6);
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
});
