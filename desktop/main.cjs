const { app, BrowserWindow, clipboard, ipcMain, shell } = require('electron');
const { randomUUID } = require('node:crypto');
const { readdir, readFile } = require('node:fs/promises');
const { dirname, extname, join } = require('node:path');
const { APP_ORIGIN, createMediaRelay, signedMedia, torboxMedia } = require('./media.cjs');
const { startPlayer } = require('./player.cjs');
const { applyCommand, subtitleFiles } = require('./settings.cjs');
const { startSurface } = require('./surface.cjs');

const bundle = __dirname;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};
const profile = app.isPackaged
  ? join(dirname(process.execPath), 'Perfil')
  : join(app.getPath('userData'), 'portable');
app.setPath('userData', profile);
let mainWindow;
let playback;
let generation = 0;

async function installedFiles(root, directory = '') {
  const files = new Map();
  for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    const relative = directory + entry.name;
    if (entry.isDirectory()) {
      for (const [key, value] of await installedFiles(root, relative + '/')) files.set(key, value);
    } else if (entry.isFile()) {
      files.set('/' + relative, join(root, relative));
      if (entry.name === 'index.html') files.set('/' + directory, join(root, relative));
    }
  }
  return files;
}

async function useInstalledSite(session) {
  const files = await installedFiles(join(bundle, 'dist'));
  session.protocol.handle('https', async (request) => {
    const url = new URL(request.url);
    if (url.origin === APP_ORIGIN && ['GET', 'HEAD'].includes(request.method)) {
      if (url.pathname === '/sw.js') return new Response('', { status: 404 });
      const file = files.get(url.pathname);
      if (file)
        return new Response(request.method === 'HEAD' ? null : await readFile(file), {
          headers: {
            'Content-Type': types[extname(file)] || 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'no-store',
          },
        });
    }
    return session.fetch(request, { bypassCustomProtocolHandlers: true });
  });
}

function trusted(event) {
  const frame = event.senderFrame;
  return Boolean(
    mainWindow &&
      !mainWindow.isDestroyed() &&
      frame &&
      event.sender === mainWindow.webContents &&
      frame === event.sender.mainFrame &&
      frame.url.startsWith(APP_ORIGIN + '/'),
  );
}

function stop() {
  generation++;
  playback?.player.dispose();
  playback?.relay.close();
  playback?.surface.close();
  playback?.subtitles.close();
  playback = null;
}

ipcMain.handle('portable:open', async (event, values) => {
  if (process.platform !== 'win32' || !trusted(event)) throw Error('Origen no autorizado');
  const direct = values.cdnAddress ? torboxMedia(values.cdnAddress) : null;
  let media = direct || signedMedia(values.address);
  stop();
  const ticket = generation;
  const session = event.sender.session;
  if (!direct && values.aiostreams) {
    const prefix = new URL(media);
    prefix.searchParams.set('inspect', 'prefix');
    const info = await session
      .fetch(prefix.href, {
        credentials: 'include',
        bypassCustomProtocolHandlers: true,
        redirect: 'error',
        signal: AbortSignal.timeout(22000),
      })
      .then(async (response) => (response.ok ? response.json() : null))
      .catch(() => null);
    if (info?.signedUrl) media = signedMedia(info.signedUrl);
  }
  if (generation !== ticket || !trusted(event)) throw Error('La reproducción cambió');
  const lectura = {
    solicitudes: 0,
    erroresHttp: 0,
    erroresRed: 0,
    archivoBytes: null,
    ultimoError: null,
  };
  const relay = await createMediaRelay(
    async (mode, range, signal) => {
      const url = new URL(media);
      if (mode) url.searchParams.set('inspect', mode);
      lectura.solicitudes++;
      let response;
      try {
        response = await session.fetch(url.href, {
          headers: { [mode === 'binary' ? 'X-Nuve-Range' : 'Range']: range },
          credentials: direct ? 'omit' : 'include',
          bypassCustomProtocolHandlers: true,
          redirect: 'error',
          signal,
        });
      } catch (error) {
        if (!signal.aborted) lectura.erroresRed++;
        throw error;
      }
      if (!response.ok) {
        lectura.erroresHttp++;
        const failure = { http: response.status, rango: range };
        if (
          !direct &&
          [502, 503].includes(response.status) &&
          response.headers.get('Content-Type')?.includes('application/json')
        ) {
          const data = await response
            .clone()
            .json()
            .catch(() => null);
          if (Number.isInteger(data?.upstreamStatus)) failure.httpOrigen = data.upstreamStatus;
          if (['aiostreams', 'torrentio', 'torbox_api', 'torbox_cdn'].includes(data?.upstreamHop))
            failure.tramo = data.upstreamHop;
          if (data?.code === 'MEDIA_SESSION_UNAVAILABLE') failure.fallo = 'sesion';
        }
        lectura.ultimoError = failure;
      }
      const bounds = response.headers.get('Content-Range') || response.headers.get('X-Nuve-Range');
      const fileSize = /^bytes \d{1,15}-\d{1,15}\/(\d{1,15})$/.exec(bounds || '');
      if (fileSize) lectura.archivoBytes = Number(fileSize[1]);
      return response;
    },
    { directOnly: Boolean(direct), allowJson: values.aiostreams === true },
  );
  if (generation !== ticket || !trusted(event)) {
    relay.close();
    throw Error('La reproducción cambió');
  }
  const surface = startSurface(join(bundle, 'surface.exe'), mainWindow);
  let wid;
  try {
    wid = await surface.handle;
    if (generation !== ticket || !trusted(event)) throw Error('La reproducción cambió');
  } catch (error) {
    surface.close();
    relay.close();
    throw error;
  }
  const id = randomUUID();
  const file = process.platform === 'win32' ? 'mpv.exe' : 'mpv';
  const executable = join(bundle, 'mpv', file);
  const start = Number(values.start);
  const player = startPlayer(executable, relay.address, {
    start: Number.isFinite(start) ? Math.max(0, Math.min(start, 24 * 3600)) : 0,
    audio: values.audio,
    captions: values.captions,
    wid,
  });
  const subtitles = subtitleFiles(player);
  playback = { id, relay, player, surface, subtitles, lectura };
  const closeResources = () => {
    relay.close();
    surface.close();
    subtitles.close();
  };
  player.child.once('exit', closeResources);
  player.child.once('error', closeResources);
  return id;
});
ipcMain.handle('portable:status', (event, id) => {
  if (trusted(event) && playback?.id === id)
    return { ...playback.player.state, lectura: playback.lectura };
  return { phase: 'closed' };
});
ipcMain.handle('portable:copy-diagnostic', (event, report) => {
  if (!trusted(event) || typeof report !== 'string' || report.length > 16384) return false;
  clipboard.writeText(report);
  return true;
});
ipcMain.handle('portable:close', (event, id) => {
  if (trusted(event) && playback?.id === id) stop();
});
ipcMain.handle('portable:geometry', (event, id, geometry) => {
  if (trusted(event) && playback?.id === id) playback.surface.place(geometry);
});
ipcMain.handle('portable:command', (event, id, name, value) => {
  if (trusted(event) && playback?.id === id) applyCommand(playback.player, name, value);
});
ipcMain.handle('portable:subtitles', (event, id, cues) => {
  if (trusted(event) && playback?.id === id) return playback.subtitles.open(cues);
});

app
  .whenReady()
  .then(async () => {
    mainWindow = new BrowserWindow({
      width: 1280,
      height: 850,
      minWidth: 780,
      minHeight: 550,
      autoHideMenuBar: true,
      title: 'Frangaflix Portable',
      webPreferences: {
        preload: join(bundle, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
      },
    });
    mainWindow.removeMenu();
    const contents = mainWindow.webContents;
    await useInstalledSite(contents.session);
    contents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false),
    );
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (!url.startsWith(APP_ORIGIN + '/')) event.preventDefault();
    });
    await mainWindow.loadURL(APP_ORIGIN + '/');
  })
  .catch(() => app.quit());
app.on('window-all-closed', () => app.quit());
app.on('before-quit', stop);
