// @ts-check
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { build } from 'vite';
import { mkdtemp, mkdir, writeFile, rm, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateFrontend } from '../../scripts/build-contract.mjs';

let directory, source, output, publicSource;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'frangaflix-vite-'));
  source = pathToFileURL(join(directory, 'client') + '/');
  publicSource = pathToFileURL(join(directory, 'public') + '/');
  output = pathToFileURL(join(directory, 'dist') + '/');
  await mkdir(source);
  await mkdir(publicSource);
  const modules = {
    'index.html':
      '<!doctype html><html><head><link rel="manifest" href="/manifest.webmanifest"><script type="module" src="./main.js"></script></head><body></body></html>',
    'first.js': 'export const sharedValue = 1;',
    'main.js':
      'import { sharedValue } from "./first.js"; import "./style.css"; window.result = sharedValue;',
    'style.css': 'body { color: red; }',
  };
  const assets = {
    'manifest.webmanifest': JSON.stringify({ name: 'Frangaflix', icons: [{ src: '/icon.png' }] }),
    'icon.png': new Uint8Array([137, 80, 78, 71]),
    'sw.js': 'self.addEventListener("fetch", () => {});',
    'runtime.js': 'window.runtimeReady = true;',
    'catalog.json': '{}',
    _headers: '/*\n  X-Content-Type-Options: nosniff\n',
  };
  for (const [path, content] of Object.entries(modules))
    await writeFile(new URL(path, source), content);
  for (const [path, content] of Object.entries(assets))
    await writeFile(new URL(path, publicSource), content);
  await build({
    configFile: false,
    root: fileURLToPath(source),
    publicDir: fileURLToPath(publicSource),
    logLevel: 'silent',
    build: {
      outDir: fileURLToPath(output),
      emptyOutDir: true,
      assetsInlineLimit: 0,
      manifest: true,
    },
  });
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
const validate = () => validateFrontend(source, output, publicSource);

describe('Salida modular de Vite y recursos públicos', () => {
  it('valida las dos páginas declaradas y rechaza una entrada del laboratorio perdida', async () => {
    await mkdir(new URL('laboratorio/', source));
    await writeFile(
      new URL('laboratorio/index.html', source),
      '<html><head><script type="module" src="./main.js"></script></head><body></body></html>',
    );
    await writeFile(
      new URL('laboratorio/main.js', source),
      'document.body.textContent = "Laboratorio";',
    );
    await build({
      configFile: false,
      root: fileURLToPath(source),
      publicDir: fileURLToPath(publicSource),
      logLevel: 'silent',
      build: {
        outDir: fileURLToPath(output),
        emptyOutDir: true,
        manifest: true,
        rollupOptions: {
          input: {
            app: fileURLToPath(new URL('index.html', source)),
            laboratorio: fileURLToPath(new URL('laboratorio/index.html', source)),
          },
        },
      },
    });
    const entries = ['index.html', 'laboratorio/index.html'];
    expect((await validateFrontend(source, output, publicSource, entries)).scripts).toBe(2);
    await unlink(new URL('laboratorio/index.html', output));
    await expect(validateFrontend(source, output, publicSource, entries)).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });
  it('VITE-H01 compila CSS y módulos dependientes conservando recursos y URLs', async () => {
    const result = await validate();
    expect(result.scripts).toBe(1);
    const html = await readFile(new URL('index.html', output), 'utf8');
    expect(html).toMatch(/href="\/assets\/[^\"]+\.css"/);
    expect(html).toContain('type="module"');
    expect(await readFile(new URL('sw.js', output), 'utf8')).toBe(
      'self.addEventListener("fetch", () => {});',
    );
  });
  it('VITE-N01 rechaza un chunk omitido', async () => {
    const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', output), 'utf8'));
    await unlink(new URL(manifest['index.html'].file, output));
    await expect(validate()).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it.each(['duplicate', 'classic'])('VITE-N02 rechaza cambios de carga: %s', async (change) => {
    const html = await readFile(new URL('index.html', output), 'utf8');
    await writeFile(
      new URL('index.html', output),
      change === 'duplicate'
        ? html.replace('</head>', '<script type="module" src="/other.js"></script></head>')
        : html.replace('type="module"', 'defer'),
    );
    await expect(validate()).rejects.toThrow(/entrada modular|modo de carga/);
  });
  it('VITE-N03 rechaza scripts públicos modificados', async () => {
    await writeFile(new URL('runtime.js', output), 'window.runtimeReady = false;');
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
