// @ts-check
/* global document, window */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { Readable } from 'node:stream';
import { chromium } from '/tmp/fgx072-tools/node_modules/playwright/index.mjs';
import { frameRoute } from '../src/server/routes/frame.js';
import { SESSION_COOKIE } from '../src/server/lib/auth.js';

const root = process.cwd();
const realFetch = globalThis.fetch;
const env = {
  MOVY_BROWSER_ENABLED: 'true',
  MOVY_BROWSER_ACCOUNT: 'a'.repeat(32),
  MOVY_BROWSER_TOKEN: 'fixture-secret',
};
let browser, server;
try {
  browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  await page.goto('https://www.movy.sx/movie/1083381?play=true', {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  await page.waitForFunction(
    () =>
      performance
        .getEntriesByType('resource')
        .some((e) => e.name.includes('api.wecollege.net/miami/sources')),
    null,
    { timeout: 25000 },
  );
  const packet = await page.evaluate(async () => {
    const entry = performance
      .getEntriesByType('resource')
      .find((e) => e.name.includes('api.wecollege.net/miami/sources'));
    const url = new URL(entry.name);
    const response = await fetch(url);
    if (!response.ok) return { http: response.status };
    return {
      id: url.searchParams.get('tmdbId'),
      seed: url.searchParams.get('seed'),
      body: await response.text(),
    };
  });
  if (!packet.body) throw new Error('MOVY_PACKET_UNAVAILABLE');
  const html =
    '<meta name="fgx-movy-source" content="' + encodeURIComponent(JSON.stringify(packet)) + '">';
  // Sólo se sustituye la respuesta del servicio de navegador. El paquete procede de Movy real;
  // normalización, firma, proxy, Player y HLS se ejecutan con el código de la aplicación.
  globalThis.fetch = async (value, options) => {
    if (String(value).startsWith('https://api.cloudflare.com/client/v4/accounts/'))
      return Response.json({ success: true, result: html });
    return realFetch(value, options);
  };
  await page.close();
  const fixtureHTML = (await readFile(resolve(root, 'src/client/index.html'), 'utf8')).replace(
    '<script type="module" src="./main.js"></script>',
    '',
  );
  const types = {
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
  };
  server = createServer(async (req, res) => {
    try {
      const incoming = new URL(req.url, 'http://127.0.0.1:' + server.address().port);
      if (incoming.pathname === '/api/frame/api/providers') {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            providers: [{ id: 'movy', name: 'Movy', category: 'movie_tv', status: 'available' }],
          }),
        );
        return;
      }
      if (incoming.pathname.startsWith('/api/frame/')) {
        const headers = new Headers();
        headers.set('Cookie', SESSION_COOKIE + '=' + 'b'.repeat(64));
        if (req.headers.range) headers.set('Range', req.headers.range);
        const output = await frameRoute(new Request(incoming, { headers }), env);
        res.writeHead(output.status, Object.fromEntries(output.headers));
        if (output.body) {
          const stream = Readable.fromWeb(output.body);
          stream.on('error', () => res.destroy());
          stream.pipe(res);
        } else res.end();
        return;
      }
      if (incoming.pathname === '/') {
        res.setHeader('Content-Type', 'text/html');
        res.end(fixtureHTML);
        return;
      }
      const path = incoming.pathname.startsWith('/src/')
        ? incoming.pathname.slice(1)
        : 'public/' + incoming.pathname.slice(1);
      const file = resolve(root, path);
      if (!file.startsWith(root + '/')) {
        res.writeHead(403);
        res.end();
        return;
      }
      const body = await readFile(file);
      res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
      res.end(body);
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const native = await browser.newPage();
  await native.goto('http://127.0.0.1:' + server.address().port + '/');
  await native.addScriptTag({ url: '/vendor/hls.min.js' });
  await native.evaluate(async () => {
    const { createPlayer, createSources } = await import('/src/client/features/player/index.js');
    const { createTiming } = await import('/src/client/features/subtitles/index.js');
    const prefs = {
      provider: 'movy',
      autoSubtitles: false,
      autoNext: false,
      subtitle: 'off',
      quality: 'auto',
      playbackProfile: 'stable',
      audio: 'en',
    };
    const player = createPlayer({
      sources: createSources({ extractors: null }),
      preferences: {
        get: (name) => prefs[name],
        set: (name, value) => {
          prefs[name] = value;
        },
      },
      captions: { getOffset: () => 0, describeOffset() {}, rememberOffset() {} },
      timing: createTiming(),
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    document.querySelectorAll('[hidden]').forEach((el) => {
      el.hidden = false;
    });
    document.getElementById('provider-select').value = 'movy';
    window.fgxQA = player;
    await player.play(
      { id: '1083381', type: 'movie', title: 'Backrooms' },
      { season: 1, episode: 1 },
      0,
      () => {},
    );
    const video = document.querySelector('#player video');
    if (video) video.muted = true;
  });
  await native.waitForFunction(
    () => {
      const v = document.querySelector('#player video');
      return v && v.videoWidth > 0 && v.currentTime >= 3;
    },
    null,
    { timeout: 50000 },
  );
  const result = await native.evaluate(() => {
    const v = document.querySelector('#player video');
    return {
      ancho: v.videoWidth,
      alto: v.videoHeight,
      segundos: v.currentTime,
      cuadros: v.getVideoPlaybackQuality().totalVideoFrames,
      conexion: window.fgxQA.sourceChoices().connection,
    };
  });
  if (result.conexion !== 'signed' || result.cuadros < 1)
    throw new Error('NATIVE_VIDEO_NOT_CONFIRMED');
  console.log(JSON.stringify({ prueba: 'player-frangaflix', ...result }));
  await native.evaluate(() => window.fgxQA.stop());
} catch (error) {
  console.log(
    JSON.stringify({
      prueba: 'player-frangaflix',
      fallo: error.name,
      detalle: ['MOVY_PACKET_UNAVAILABLE', 'NATIVE_VIDEO_NOT_CONFIRMED'].includes(error.message)
        ? error.message
        : 'prueba incompleta',
    }),
  );
  process.exitCode = 1;
} finally {
  globalThis.fetch = realFetch;
  if (browser) await browser.close();
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
