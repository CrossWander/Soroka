// The app's own pages (web/), built to dist/ui/<page>/index.html: loaded over file://, so every path is relative.
// Every web/<page>/index.html is a page.
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';

const at = (...p: string[]) => resolve(import.meta.dirname, 'web', ...p);
const pages = readdirSync(at()).filter(page => existsSync(at(page, 'index.html')));

export default defineConfig({
  root: 'web',
  base: './',
  plugins: [vue()],
  build: {
    outDir: '../dist/ui',
    emptyOutDir: true,
    rollupOptions: { input: Object.fromEntries(pages.map(page => [page, at(page, 'index.html')])) },
  },
});
