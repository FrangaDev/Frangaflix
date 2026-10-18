// @ts-check
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { classicAssets } from './scripts/classic-assets.mjs';

export default defineConfig({
  root: fileURLToPath(new URL('./web/', import.meta.url)),
  publicDir: false,
  plugins: [classicAssets()],
  build: {
    outDir: fileURLToPath(new URL('./dist/', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
