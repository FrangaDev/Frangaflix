const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { createConnection } = require('node:net');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createInterface } = require('node:readline');

function subtitles(language) {
  return language === 'off'
    ? ['--sid=no']
    : ['--slang=' + (language === 'en' ? 'eng,en,spa,es' : 'spa,es-419,es,eng,en')];
}

const properties = {
  'time-pos': 'position',
  duration: 'duration',
  pause: 'paused',
  volume: 'volume',
  mute: 'muted',
  speed: 'speed',
  seeking: 'seeking',
  'paused-for-cache': 'waiting',
  'demuxer-cache-time': 'bufferEnd',
  width: 'width',
  height: 'height',
  'vo-configured': 'videoReady',
  aid: 'audio',
  'current-ao': 'audioOutput',
  sid: 'subtitle',
  'track-list': 'tracks',
};

function tracks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((track) => ['audio', 'sub'].includes(track.type) && !track.external)
    .slice(0, 64)
    .map(({ id, type, lang, title }) => ({
      id,
      type,
      lang: String(lang || '').slice(0, 36),
      title: String(title || '').slice(0, 120),
    }));
}

function startPlayer(
  executable,
  address,
  { start = 0, audio, captions, wid, headless = false } = {},
) {
  const name = 'frangaflix-' + randomUUID();
  const ipc =
    process.platform === 'win32' ? '\\\\.\\pipe\\' + name : join(tmpdir(), name + '.sock');
  const state = { phase: 'loading', position: start, duration: null, volume: 100 };
  const child = spawn(
    executable,
    [
      '--no-config',
      '--load-scripts=no',
      '--ytdl=no',
      '--no-terminal',
      '--force-window=no',
      '--title=Frangaflix · Nuve+',
      '--force-media-title=Nuve+',
      '--osc=no',
      '--input-default-bindings=no',
      '--autoload-files=no',
      '--keep-open=no',
      '--hwdec=auto-safe',
      '--audio-fallback-to-null=yes',
      '--cache=yes',
      '--cache-secs=35',
      '--demuxer-max-bytes=96MiB',
      '--demuxer-max-back-bytes=32MiB',
      '--network-timeout=20',
      '--input-ipc-server=' + ipc,
      ...(wid ? ['--wid=' + wid] : []),
      '--alang=' + (!audio || audio === 'en' ? 'eng,en,spa,es' : 'spa,es-419,es,eng,en'),
      ...subtitles(captions),
      ...(start > 0 ? ['--start=' + start] : []),
      ...(headless ? ['--vo=null', '--ao=null', '--pause'] : []),
      '--',
      address,
    ],
    { stdio: 'ignore' },
  );
  let socket, connectionTimer;
  let connected = false;
  let closed = false;
  const pending = new Map();
  const started = Date.now();
  const timeout = setTimeout(() => {
    if (state.phase !== 'loading') return;
    state.phase = 'error';
    child.kill();
  }, 45000);

  function markReady() {
    if (state.phase !== 'loading') return;
    clearTimeout(timeout);
    state.phase = 'ready';
  }

  function connect() {
    socket = createConnection(ipc);
    socket.once('error', () => {
      if (!connected && !child.killed && Date.now() - started < 4000)
        connectionTimer = setTimeout(connect, 125);
    });
    socket.once('connect', () => {
      connected = true;
      Object.keys(properties).forEach((name, id) => write(['observe_property', id + 1, name]));
      for (const command of pending.values()) write(command);
      pending.clear();
      createInterface({ input: socket }).on('line', (line) => {
        let data;
        try {
          data = JSON.parse(line);
        } catch {
          return;
        }
        if (data.event === 'file-loaded') markReady();
        if (data.event === 'end-file') {
          if (data.reason === 'eof') state.phase = 'ended';
          if (data.reason === 'error') state.phase = 'error';
        }
        if (data.name === 'track-list') {
          state.tracks = tracks(data.data);
          state.external = Array.isArray(data.data)
            ? data.data.filter((track) => track.type === 'sub' && track.external).at(-1)?.id
            : null;
        } else if (Object.hasOwn(properties, data.name) && data.data != null)
          state[properties[data.name]] = data.data;
        // La conexión IPC puede abrirse después de que mpv haya cargado el archivo.
        if (state.videoReady && state.duration > 0 && state.tracks?.length && !state.seeking)
          markReady();
      });
    });
  }
  connect();

  function write(command) {
    if (socket?.writable) socket.write(JSON.stringify({ command }) + '\n');
  }
  function send(command) {
    if (closed) return;
    if (connected) write(command);
    else pending.set(command[0] === 'set_property' ? command[1] : command[0], command);
  }
  function dispose() {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    clearTimeout(connectionTimer);
    socket?.destroy();
    child.kill();
  }
  child.once('error', () => {
    state.phase = 'error';
    dispose();
  });
  child.once('exit', (code) => {
    if (state.phase === 'loading' || code > 0) state.phase = 'error';
    else if (state.phase === 'ready') state.phase = 'closed';
    dispose();
  });
  return { state, send, dispose, child, ipc };
}

module.exports = { startPlayer };
