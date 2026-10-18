// @ts-check
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { build } from 'vite';
import { mkdtemp, mkdir, writeFile, cp, rm, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { classicAssets } from '../../scripts/classic-assets.mjs';
import { validateFrontend } from '../../scripts/build-contract.mjs';

let directory, source, output;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'frangaflix-vite-'));
  source = pathToFileURL(join(directory, 'web') + '/');
  output = pathToFileURL(join(directory, 'dist') + '/');
  await mkdir(source);
  const entries = {
    'index.html':
      '<!doctype html><html><head><link rel="stylesheet" href="/style.css"><link rel="manifest" href="/manifest.webmanifest"><script>window.castHook = true;</script><script src="/first.js" defer></script><script src="/second.js" defer></script></head><body></body></html>',
    'first.js': 'const sharedValue = 1;',
    'second.js': 'window.result = sharedValue;',
    'style.css': 'body { color: red; }',
    'manifest.webmanifest': JSON.stringify({ name: 'Frangaflix', icons: [{ src: '/icon.png' }] }),
    'icon.png': new Uint8Array([137, 80, 78, 71]),
    'sw.js': 'self.addEventListener("fetch", () => {});',
    'catalog.json': '{}',
    _headers: '/*\n  X-Content-Type-Options: nosniff\n',
  };
  for (const [path, content] of Object.entries(entries))
    await writeFile(new URL(path, source), content);
  await cp(source, output, { recursive: true });
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
const validate = () => validateFrontend(source, output);

describe('Salida de Vite sin migrar los scripts clásicos', () => {
  it('VITE-H01 compila CSS y conserva scripts dependientes, recursos y URLs', async () => {
    await build({
      configFile: false,
      root: source.pathname,
      publicDir: false,
      plugins: [classicAssets()],
      logLevel: 'silent',
      build: { outDir: output.pathname, emptyOutDir: true, assetsInlineLimit: 0 },
    });
    const result = await validate();
    expect(result.scripts).toBe(3);
    const html = await readFile(new URL('index.html', output), 'utf8');
    expect(html).toMatch(/href="\/assets\/[^\"]+\.css"/);
    expect(html).not.toContain('type="module"');
    expect(await readFile(new URL('sw.js', output), 'utf8')).toBe(
      'self.addEventListener("fetch", () => {});',
    );
  });
  it('VITE-N01 rechaza un script omitido', async () => {
    await unlink(new URL('second.js', output));
    await expect(validate()).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it.each(['order', 'module'])('VITE-N02 rechaza cambios de carga: %s', async (change) => {
    const html = await readFile(new URL('index.html', output), 'utf8');
    await writeFile(
      new URL('index.html', output),
      change === 'order'
        ? html
            .replace('first.js', 'placeholder.js')
            .replace('second.js', 'first.js')
            .replace('placeholder.js', 'second.js')
        : html.replace('src="/first.js"', 'type="module" src="/first.js"'),
    );
    await expect(validate()).rejects.toThrow(/orden o modo/);
  });
  it('VITE-N03 rechaza scripts modificados', async () => {
    await writeFile(new URL('second.js', output), 'window.result = 0;');
    await expect(validate()).rejects.toThrow(/perdido o modificado/);
  });
  it('VITE-N04 rechaza recursos nuevos faltantes del HTML', async () => {
    const html = await readFile(new URL('index.html', output), 'utf8');
    await writeFile(
      new URL('index.html', output),
      html.replace('</body>', '<img src="/missing.png"></body>'),
    );
    await expect(validate()).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('VITE-N05 rechaza referencias rotas del CSS compilado', async () => {
    await writeFile(new URL('compiled.css', output), 'body { background: url("./missing.png"); }');
    await expect(validate()).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
