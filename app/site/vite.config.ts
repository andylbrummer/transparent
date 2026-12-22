/**
 * The site's own page: the landing page at /, and what the whole site needs at its top (public/: the headers, the page
 * for a path with no file, and what retires the app's old service worker). Built into app/dist before the app, which
 * ../vite.config.ts then builds into app/dist/app without touching this.
 */

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('.'),
  // Relative, so the same build works at the top of a domain and under /transparent/ on GitHub Pages.
  base: './',
  build: { outDir: here('../dist'), emptyOutDir: true },
});
