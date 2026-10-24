/* global document, innerWidth, window, getComputedStyle */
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
  const touchContext = await browser.newContext({
    viewport: { width: 960, height: 720 },
    hasTouch: true,
  });
  const touchPage = await touchContext.newPage();
  await touchPage.route('http://127.0.0.1:4173/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body class="tv-mode" style="padding:120px 0 1500px">
      <button id="before">Antes del reproductor</button>
      <div id="player-shell" style="position:relative;width:640px;height:360px;margin:20px auto"><div id="player" style="display:block;position:relative;width:100%;height:360px"></div></div>
      <div hidden><button id="player-panel-close"></button><button id="player-settings"></button><div id="player-settings-panel" hidden></div><select id="playback-speed"></select><select id="provider-select"></select><select id="control-provider-select"></select></div>
      </body>`,
    }),
  );
  await touchPage.route(/https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  await touchPage.goto('http://127.0.0.1:4173/');
  await touchPage.evaluate(async () => {
    await import('/styles/index.css');
    const { createControls } = await import('/features/player/controls.js');
    const video = document.createElement('video');
    video.hidden = true;
    document.getElementById('player').append(video);
    const prefs = { speed: 1, volume: 0.6, muted: false };
    createControls({
      preferences: {
        get: (key) => prefs[key],
        set: (key, value) => {
          prefs[key] = value;
        },
      },
    }).mount(video, { title: 'Prueba de desplazamiento', type: 'movie' });
  });
  const session = await touchContext.newCDPSession(touchPage);
  async function swipeSurface(ratio) {
    await touchPage.evaluate(() => {
      window.scrollTo(0, 0);
      document.getElementById('before').focus({ preventScroll: true });
    });
    const rect = await touchPage.locator('.fx-surface').boundingBox();
    const x = rect.x + rect.width * ratio;
    const start = rect.y + rect.height * 0.65;
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y: start }],
    });
    for (let step = 1; step <= 8; step++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: start - step * 20 }],
      });
      await touchPage.waitForTimeout(25);
    }
    // Soltar después de detener el dedo evita arrastrar inercia a la siguiente prueba.
    await touchPage.waitForTimeout(200);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touchPage.waitForTimeout(100);
    return touchPage.evaluate(() => ({
      scroll: window.scrollY,
      volume: document.querySelector('video').volume,
      filter: document.querySelector('video').style.filter,
      focusedVideo: document.activeElement.tagName === 'VIDEO',
      paused: document.querySelector('video').paused,
    }));
  }
  assert.equal(
    await touchPage.locator('.fx-surface').evaluate((node) => getComputedStyle(node).touchAction),
    'pan-y',
  );
  for (const ratio of [0.15, 0.85]) {
    const result = await swipeSurface(ratio);
    assert.ok(result.scroll > 50, 'En TV el arrastre debe desplazar la página');
    assert.equal(result.volume, 0.6);
    assert.equal(result.filter, '');
    assert.equal(result.focusedVideo, false);
    assert.equal(result.paused, true);
  }
  await touchPage.evaluate(() => document.body.classList.remove('tv-mode'));
  assert.equal(
    await touchPage.locator('.fx-surface').evaluate((node) => getComputedStyle(node).touchAction),
    'none',
  );
  const normal = await swipeSurface(0.85);
  assert.equal(normal.scroll, 0);
  assert.ok(normal.volume > 0.6, 'Fuera de TV se conserva el gesto de volumen');
  console.log(
    'OK: desplazamiento táctil real en ambos lados del video TV y gesto normal de volumen',
  );
  await touchContext.close();
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
