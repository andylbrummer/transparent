/**
 * The site's own page: the landing page at /, and what the whole site needs at its top (public/: the headers, the page
 * for a path with no file, and what retires the app's old service worker). Built into app/dist before the app, which
 * ../vite.config.ts then builds into app/dist/app without touching this.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { fillWords } from './words';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// The core package from source, not its built dist/, as the app has it (../vite.config.ts).
const coreSrc = here('../../packages/core/src');

export default defineConfig({
  root: here('.'),
  // Relative, so the same build works at the top of a domain and under /transparent/ on GitHub Pages.
  base: './',
  resolve: { alias: [{ find: /^@transparent-earth\/core(.*)$/, replacement: `${coreSrc}$1` }] },
  plugins: [
    {
      name: 'words',
      transformIndexHtml: { order: 'pre', handler: (html) => fillWords(html, JSON.parse(readFileSync(here('copy.json'), 'utf8'))) },
    },
  ],
  // Exposure: loopback, as the app's own dev server.
  server: { host: '127.0.0.1', port: 5174 },
  build: { outDir: here('../dist'), emptyOutDir: true },
});
