// @ts-check
import assert from 'node:assert/strict';
import { readFile, stat, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
const html = await readFile(new URL('index.html', output), 'utf8');

async function resource(path) {
  const url = new URL(path, 'https://frangaflix.test/');
  if (url.origin !== 'https://frangaflix.test') return;
  assert.ok((await stat(new URL('.' + url.pathname, output))).size > 0, path);
}

for (const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)) await resource(match[1]);
for (const match of html.matchAll(/<link[^>]+href="([^"]+)"/g)) await resource(match[1]);
for (const file of await readdir(new URL('web/', root))) {
  if (!file.endsWith('.js')) continue;
  const result = spawnSync(process.execPath, [
    '--check',
    fileURLToPath(new URL('web/' + file, root)),
  ]);
  assert.equal(result.status, 0, result.stderr?.toString());
}

const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', output), 'utf8'));
assert.equal(manifest.name, 'Frangaflix');
for (const icon of manifest.icons) await resource(icon.src);
await resource('/icon-192.png');

for (const api of ['frame', 'subtitlecat', 'opensubtitles', 'account', 'cast']) {
  const adapter = await import(new URL('functions/api/' + api + '/[[path]].js', root));
  assert.equal(typeof adapter.onRequest, 'function', api);
}
const middleware = await import(new URL('functions/api/_middleware.js', root));
assert.equal(typeof middleware.onRequest, 'function');

const headers = await readFile(new URL('_headers', output), 'utf8');
assert.match(headers, /X-Content-Type-Options: nosniff/);
assert.match(headers, /Referrer-Policy: strict-origin-when-cross-origin/);
assert.match(headers, /\/sw\.js\s+Cache-Control: no-cache\s+Service-Worker-Allowed: \//);
console.log(
  'Validados: scripts, recursos, manifest, iconos, headers y adaptadores de Cloudflare Pages.',
);
