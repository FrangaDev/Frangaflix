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

function startPlayer(executable, address, { start = 0, audio, captions, headless = false } = {}) {
  const name = 'frangaflix-' + randomUUID();
  const ipc =
    process.platform === 'win32' ? '\\\\.\\pipe\\' + name : join(tmpdir(), name + '.sock');
  const state = { phase: 'loading', position: start, duration: null };
  const child = spawn(
    executable,
    [
      '--no-config',
      '--load-scripts=no',
      '--ytdl=no',
      '--no-terminal',
      '--force-window=immediate',
      '--title=Frangaflix · Nuve+',
      '--force-media-title=Nuve+',
      '--osc=yes',
      '--keep-open=no',
      '--hwdec=auto-safe',
      '--cache=yes',
      '--cache-secs=35',
      '--demuxer-max-bytes=96MiB',
      '--demuxer-max-back-bytes=32MiB',
      '--network-timeout=20',
      '--input-ipc-server=' + ipc,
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
  const started = Date.now();
  const timeout = setTimeout(() => {
    if (state.phase !== 'loading') return;
    state.phase = 'error';
    child.kill();
  }, 45000);

  function connect() {
    socket = createConnection(ipc);
    socket.once('error', () => {
      if (!connected && !child.killed && Date.now() - started < 4000)
        connectionTimer = setTimeout(connect, 125);
    });
    socket.once('connect', () => {
      connected = true;
      for (const [id, name] of [
        [1, 'time-pos'],
        [2, 'duration'],
        [3, 'video-params'],
      ])
        socket.write(JSON.stringify({ command: ['observe_property', id, name] }) + '\n');
      createInterface({ input: socket }).on('line', (line) => {
        let data;
        try {
          data = JSON.parse(line);
        } catch {
          return;
        }
        if (
          data.event === 'file-loaded' ||
          (data.name === 'video-params' && data.data && state.phase === 'loading')
        ) {
          clearTimeout(timeout);
          state.phase = 'ready';
        }
        if (data.event === 'end-file') {
          if (data.reason === 'eof') state.phase = 'ended';
          if (data.reason === 'error') state.phase = 'error';
        }
        if (data.name === 'time-pos' && Number.isFinite(data.data)) state.position = data.data;
        if (data.name === 'duration' && Number.isFinite(data.data)) state.duration = data.data;
      });
    });
  }
  connect();

  function dispose() {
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
  return { state, dispose, child, ipc };
}

module.exports = { startPlayer };
