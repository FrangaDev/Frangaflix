/* global document, innerWidth */
// @ts-check
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const output = '/tmp/frangaflix-tv-smoke';
await mkdir(output, { recursive: true });
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
  { stdio: 'ignore' },
);
const browser = await chromium.launch({ headless: true });
const items = [
  'Horizonte',
  'La última estación',
  'El viaje',
  'Días de verano',
  'Al otro lado',
  'Cielo abierto',
].map((title, index) => ({
  id: String(100 + index),
  type: 'movie',
  title,
  year: '2026',
  rating: 7.5,
  poster: 'https://image.tmdb.org/t/p/w500/fixture.jpg',
  backdrop: 'https://image.tmdb.org/t/p/w1280/fixture.jpg',
  overview: 'Contenido de prueba para comprobar la navegación con control remoto.',
}));
try {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      if ((await fetch('http://127.0.0.1:4173')).ok) break;
    } catch {
      /* Vite todavía está iniciando. */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  for (const [name, width, height, tv] of [
    ['tv-1080', 1920, 1080, true],
    ['tv-720', 1280, 720, true],
    ['tv-webview', 960, 540, true],
    ['celular', 375, 812, false],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== '127.0.0.1') {
        if (url.hostname === 'image.tmdb.org')
          return route.fulfill({
            contentType: 'image/png',
            body: await readFile('public/icon-512.png'),
          });
        return route.abort();
      }
      if (url.pathname === '/api/account/session')
        return route.fulfill({ status: 503, json: { code: 'NOT_CONFIGURED' } });
      if (url.pathname === '/api/frame/api/home')
        return route.fulfill({
          json: {
            rails: { trending_movies: { results: items }, popular_movies: { results: items } },
          },
        });
      if (url.pathname.startsWith('/api/'))
        return route.fulfill({ json: { results: [], total_pages: 1 } });
      return route.continue();
    });
    await page.goto('http://127.0.0.1:4173/' + (tv ? '?tv=1' : ''));
    await page.locator('#tv-mode-toggle').waitFor({ state: 'attached' });
    await page.locator('#hero-actions button').first().waitFor();
    assert.equal(
      await page.locator('body').evaluate((body) => body.classList.contains('tv-mode')),
      tv,
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      name + ': sin desborde horizontal',
    );
    if (tv) {
      await page.locator('nav button[data-view="home"]').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.view), 'movie');
      await page.keyboard.press('Enter');
      assert.equal(
        await page.locator('nav button[data-view="movie"]').getAttribute('aria-current'),
        'page',
      );
      await page.locator('nav button[data-view="home"]').focus();
      await page.keyboard.press('Enter');
      await page.locator('#account-button').focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#account-dialog').evaluate((dialog) => dialog.open), true);
      await page.keyboard.press('ArrowDown');
      assert.equal(
        await page.evaluate(() => document.activeElement.closest('#account-dialog') !== null),
        true,
      );
      await page.screenshot({ path: output + '/' + name + '-cuenta.png' });
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#account-dialog').evaluate((dialog) => dialog.open), false);
    }
    await page.screenshot({ path: output + '/' + name + '.png', fullPage: false });
    if (name === 'tv-webview' || name === 'celular') {
      const capture = await page.screenshot({ type: 'jpeg', quality: 35 });
      console.log('TV_CAPTURE:' + name + ':' + capture.toString('base64'));
    }
    assert.deepEqual(errors, [], name + ': sin errores JavaScript');
    await page.close();
    console.log('OK:', name, 'flechas, OK, Atrás, cuenta y diseño');
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
