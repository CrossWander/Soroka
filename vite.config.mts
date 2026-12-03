// The app's own pages (web/), built to dist/ui/<page>/index.html: loaded over file://, so every path is relative.
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'node:path';

export default defineConfig({
  root: 'web',
  base: './',
  plugins: [vue()],
  build: {
    outDir: '../dist/ui',
    emptyOutDir: true,
    rollupOptions: { input: Object.fromEntries(['settings', 'drafts', 'summary'].map(page => [page, resolve(import.meta.dirname, `web/${page}/index.html`)])) },
  },
});
