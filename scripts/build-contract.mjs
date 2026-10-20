// @ts-check
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';

function attribute(tag, name) {
  const match = tag.match(
    new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'),
  );
  return match ? (match[1] ?? match[2] ?? match[3]) : '';
}

function scripts(html) {
  return Array.from(
    html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi),
    ([, tag, body]) => ({
      src: attribute(tag, 'src'),
      type: attribute(tag, 'type'),
      defer: /\bdefer\b/i.test(tag),
      async: /\basync\b/i.test(tag),
      nomodule: /\bnomodule\b/i.test(tag),
      body: body.trim(),
    }),
  );
}

async function files(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(new URL(prefix, directory), { withFileTypes: true })) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) result.push(...(await files(directory, path + '/')));
    else result.push(path);
  }
  return result;
}

/**
 * Impide publicar una salida que pierda la entrada modular, sus chunks o recursos estáticos.
 * @param {URL} source Directorio src/client con barra final.
 * @param {URL} output Directorio dist con barra final.
 * @param {URL} publicSource Recursos estáticos con barra final.
 * @param {string[]} entryPaths Páginas explícitas; cada una tiene una entrada modular.
 * @returns {Promise<{scripts: number, staticAssets: number}>}
 */
export async function validateFrontend(
  source,
  output,
  publicSource = new URL('../../public/', source),
  entryPaths = ['index.html'],
) {
  const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', output), 'utf8'));
  const entries = Object.values(manifest).filter((chunk) => chunk.isEntry);
  assert.equal(
    entries.length,
    entryPaths.length,
    'El manifest debe conservar las entradas declaradas.',
  );
  const pages = [];
  for (const path of entryPaths) {
    const original = await readFile(new URL(path, source), 'utf8');
    const compiled = await readFile(new URL(path, output), 'utf8');
    pages.push(compiled);
    for (const html of [original, compiled]) {
      const scriptsInPage = scripts(html);
      assert.equal(scriptsInPage.length, 1, 'Debe haber una única entrada modular por página.');
      assert.equal(scriptsInPage[0].type, 'module', 'Cambió el modo de carga modular.');
      assert.ok(
        scriptsInPage[0].src && !scriptsInPage[0].body && !scriptsInPage[0].nomodule,
        'Entrada modular inválida.',
      );
    }
    assert.ok(manifest[path]?.isEntry, 'Entrada ausente del manifest: ' + path);
    assert.equal(
      scripts(compiled)[0].src,
      '/' + manifest[path].file,
      'La entrada HTML no coincide con el manifest.',
    );
  }
  for (const chunk of Object.values(manifest)) {
    for (const path of [chunk.file, ...(chunk.css || []), ...(chunk.assets || [])]) {
      const info = await stat(new URL(path, output));
      assert.ok(info.isFile() && info.size > 0, 'Chunk perdido o vacío: ' + path);
    }
    for (const key of [...(chunk.imports || []), ...(chunk.dynamicImports || [])])
      assert.ok(manifest[key], 'Import perdido del manifest: ' + key);
  }
  const sourceFiles = await files(publicSource);
  for (const path of sourceFiles) {
    assert.deepEqual(
      await readFile(new URL(path, output)),
      await readFile(new URL(path, publicSource)),
      'Recurso estático perdido o modificado: ' + path,
    );
  }

  const origin = 'https://frangaflix.test';
  async function resource(value, base = origin + '/') {
    if (!value || value.startsWith('#')) return;
    const url = new URL(value, base);
    if (url.origin !== origin) return;
    const info = await stat(new URL('.' + url.pathname, output));
    assert.ok(info.isFile() && info.size > 0, 'Recurso vacío o inválido: ' + value);
    return url;
  }

  for (const [tag] of pages
    .join('\n')
    .matchAll(/<(?:script|link|img|source|video|audio|track|iframe|input|object)\b[^>]*>/gi)) {
    for (const name of ['src', 'href', 'poster', 'data']) await resource(attribute(tag, name));
    const srcset = attribute(tag, 'srcset');
    if (srcset && !srcset.startsWith('data:'))
      for (const candidate of srcset.split(',')) await resource(candidate.trim().split(/\s+/)[0]);
    if (/^<link\b/i.test(tag) && attribute(tag, 'rel') === 'manifest') {
      const url = await resource(attribute(tag, 'href'));
      assert.ok(url, 'El manifest debe estar alojado en el sitio.');
      const manifest = JSON.parse(await readFile(new URL('.' + url.pathname, output), 'utf8'));
      assert.equal(manifest.name, 'Frangaflix');
      for (const icon of manifest.icons) await resource(icon.src, url.href);
    }
  }
  for (const path of await files(output)) {
    if (!path.endsWith('.css')) continue;
    const css = await readFile(new URL(path, output), 'utf8');
    for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/gi))
      await resource(match[1] ?? match[2] ?? match[3], new URL(path, origin + '/').href);
  }
  return { scripts: pages.length, staticAssets: sourceFiles.length };
}
