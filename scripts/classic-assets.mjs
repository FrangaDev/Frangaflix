// @ts-check
import { cp } from 'node:fs/promises';
import { resolve } from 'node:path';

/**
 * Mantiene los scripts clásicos fuera del bundle hasta la migración a módulos.
 * @returns {import('vite').Plugin}
 */
export function classicAssets() {
  let source = '';
  let output = '';
  return {
    name: 'frangaflix-classic-assets',
    apply: 'build',
    configResolved(config) {
      source = config.root;
      output = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // Vite retira este atributo del HTML final y deja intactos los scripts clásicos.
        return html.replace(/<script\b[^>]*>/gi, (tag) =>
          /\btype\s*=\s*["']module["']/i.test(tag)
            ? tag
            : tag.replace(/<script\b/i, '<script vite-ignore'),
        );
      },
    },
    async writeBundle() {
      // index.html lo genera Vite; todo lo demás conserva su URL y contenido anteriores.
      await cp(source, output, {
        recursive: true,
        filter: (path) => path !== resolve(source, 'index.html'),
      });
    },
  };
}
