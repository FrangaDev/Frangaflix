const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { _electron } = require('playwright');
const { APP_ORIGIN } = require('./media.cjs');

async function nativeVideo(desktop, window, fixture, direct = false) {
  const hwnd = await desktop.evaluate(({ BrowserWindow }, path) => {
    const main = BrowserWindow.getAllWindows()[0];
    const session = main.webContents.session;
    const original = session.fetch;
    const bytes = process.getBuiltinModule('fs').readFileSync(path);
    session.fetch = (input, options) => {
      if (typeof input !== 'string') return original.call(session, input, options);
      const url = new URL(input);
      if (url.pathname !== '/api/frame/direct' && url.hostname !== 'fixture.tb-cdn.cx')
        return original.call(session, input, options);
      if (url.searchParams.get('inspect') === 'prefix')
        return Promise.resolve(Response.json({ format: 'mkv' }));
      if (url.hostname === 'fixture.tb-cdn.cx' && options.credentials !== 'omit')
        return Promise.reject(Error('La lectura directa no admite la sesión de Pages'));
      const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(options.headers.Range);
      const start = Number(from);
      const end = Math.min(bytes.length - 1, to ? Number(to) : Infinity);
      return Promise.resolve(
        new Response(bytes.subarray(start, end + 1), {
          status: 206,
          headers: { 'Content-Range': `bytes ${start}-${end}/${bytes.length}` },
        }),
      );
    };
    return main.getNativeWindowHandle().readBigUInt64LE().toString();
  }, fixture);

  const id = await window.evaluate(
    (direct) =>
      globalThis.frangaflixDesktop.open({
        address: '/api/frame/direct?n=' + 'a'.repeat(16) + '.' + 'b'.repeat(40),
        aiostreams: true,
        cdnAddress: direct ? 'https://fixture.tb-cdn.cx/video' : null,
        start: 1,
        audio: 'en',
        captions: 'off',
      }),
    direct,
  );
  const bridge = (method, ...args) =>
    window.evaluate(({ id, method, args }) => globalThis.frangaflixDesktop[method](id, ...args), {
      id,
      method,
      args,
    });
  async function until(predicate, label) {
    let state;
    for (let i = 0; i < 160; i++) {
      state = await bridge('status');
      if (predicate(state)) return state;
      if (['error', 'closed'].includes(state.phase))
        throw Error('Falló la reproducción: ' + JSON.stringify(state));
      await delay(100);
    }
    throw Error(
      `Tiempo agotado en ${direct ? 'TorBox directo' : 'AIOStreams'} al ${label}: ${JSON.stringify(state)}`,
    );
  }
  await bridge('geometry', { area: [48, 75, 888, 548], clip: [0, 0, 840, 473], cuts: [] });
  await bridge('command', 'pause', true);
  const state = await until(
    (state) =>
      state.phase === 'ready' &&
      state.videoReady &&
      state.paused &&
      state.width === 1920 &&
      state.duration > 0 &&
      state.tracks?.length === 3,
    'cargar el video integrado',
  );
  assert.equal(state.height, 1080);
  assert.ok(state.lectura.solicitudes > 0);
  assert.ok(state.lectura.archivoBytes > 0);

  const parentCheck = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Native {
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string type, string title);
    [DllImport("user32.dll")]
    public static extern IntPtr GetWindow(IntPtr window, uint relation);
}
"@
$surface = [Native]::FindWindowEx([IntPtr]${hwnd}, [IntPtr]::Zero, "FrangaflixVideoSurface", $null)
if ($surface -eq [IntPtr]::Zero) { exit 1 }
$video = [Native]::GetWindow($surface, 5)
if ($video -eq [IntPtr]::Zero) { throw "La superficie de Frangaflix no tiene una ventana hija de video" }
`;
  const encoded = Buffer.from(parentCheck, 'utf16le').toString('base64');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded]);
  const latin = state.tracks.find((track) => track.type === 'audio' && track.lang === 'spa');
  const subtitle = state.tracks.find((track) => track.type === 'sub');
  await bridge('command', 'audio', latin.id);
  await until((state) => state.audio === latin.id, 'cambiar la pista de audio');
  await bridge('command', 'subtitle', subtitle.id);
  await until((state) => state.subtitle === subtitle.id, 'cambiar el subtítulo');
  await bridge('command', 'seek', 17.37);
  await until(
    (state) =>
      Math.abs(state.position - 17.37) < 0.15 &&
      !state.seeking &&
      state.audio === latin.id &&
      state.subtitle === subtitle.id,
    'buscar el segundo indicado',
  );
  await bridge('close');
  assert.equal((await bridge('status')).phase, 'closed');
  console.log(
    `${direct ? 'TorBox directo' : 'AIOStreams'} reprodujo HEVC, cambió las pistas y saltó a 17,37 s.`,
  );
}

async function main() {
  const [executablePath, fixture] = process.argv.slice(2);
  const desktop = await _electron.launch({ executablePath, timeout: 30000 });
  try {
    const window = await desktop.firstWindow({ timeout: 25000 });
    await window.waitForURL(APP_ORIGIN + '/', { timeout: 25000 });
    await window.waitForSelector('#player-shell', { state: 'attached' });
    assert.equal(await window.evaluate(() => typeof globalThis.frangaflixDesktop.open), 'function');
    assert.equal(await window.evaluate(() => typeof globalThis.require), 'undefined');
    assert.equal(
      await window.evaluate(() => globalThis.frangaflixDesktop.copyDiagnostic('FGX-110')),
      true,
    );
    assert.equal(await desktop.evaluate(({ clipboard }) => clipboard.readText()), 'FGX-110');
    if (fixture) {
      await nativeVideo(desktop, window, fixture);
      await nativeVideo(desktop, window, fixture, true);
    }
    console.log('Frangaflix abrió sus recursos locales con el puente nativo disponible.');
  } finally {
    await desktop.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
