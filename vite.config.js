// @ts-check
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('./src/client/', import.meta.url)),
  publicDir: fileURLToPath(new URL('./public/', import.meta.url)),
  build: {
    outDir: fileURLToPath(new URL('./dist/', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    target: 'es2022',
    manifest: true,
    rollupOptions: {
      input: {
        app: fileURLToPath(new URL('./src/client/index.html', import.meta.url)),
        tv: fileURLToPath(new URL('./src/client/tv/index.html', import.meta.url)),
        admin: fileURLToPath(new URL('./src/client/admin/index.html', import.meta.url)),
        laboratorio: fileURLToPath(new URL('./src/client/laboratorio/index.html', import.meta.url)),
      },
    },
  },
});
