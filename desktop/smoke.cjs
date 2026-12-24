const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { createConnection } = require('node:net');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');
const { performance } = require('node:perf_hooks');
const { createMediaRelay } = require('./media.cjs');
const { startPlayer } = require('./player.cjs');

async function until(predicate, label) {
  const end = performance.now() + 15000;
  while (performance.now() < end) {
    const result = await predicate();
    if (result) return result;
    await delay(50);
  }
  throw Error('Tiempo agotado: ' + label);
}

async function main() {
  const [executable, encoder, fixture] = process.argv.slice(2);
  const dir = await mkdtemp(join(tmpdir(), 'fgx109-'));
  let relay, player, socket;
  try {
    await writeFile(
      join(dir, 'test.srt'),
      '1\n00:00:16,000 --> 00:00:21,000\nSubtitulo de prueba\n',
    );
    execFileSync(
      encoder,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=1920x1080:rate=24',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:sample_rate=48000',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=660:sample_rate=48000',
        '-i',
        'test.srt',
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-map',
        '2:a',
        '-map',
        '3:s',
        '-c:v',
        'libx265',
        '-preset',
        'ultrafast',
        '-x265-params',
        'pools=none:frame-threads=2:keyint=48:log-level=error',
        '-c:a',
        'eac3',
        '-c:s',
        'srt',
        '-metadata:s:a:0',
        'language=eng',
        '-metadata:s:a:1',
        'language=spa',
        '-metadata:s:s:0',
        'language=spa',
        '-t',
        '24',
        'test.mkv',
      ],
      { cwd: dir },
    );
    const file = await readFile(join(dir, 'test.mkv'));
    if (fixture) await writeFile(fixture, file);
    const requests = [];
    relay = await createMediaRelay(async (mode, header, signal) => {
      assert.equal(mode, null);
      requests.push(header);
      await delay(75, undefined, { signal });
      const [, start, end] = /^bytes=(\d+)-(\d*)$/.exec(header);
      const first = Number(start);
      const last = Math.min(file.length - 1, end ? Number(end) : Infinity);
      return new Response(file.subarray(first, last + 1), {
        status: 206,
        headers: { 'Content-Range': `bytes ${first}-${last}/${file.length}` },
      });
    });
    player = startPlayer(executable, relay.address, {
      headless: true,
      audio: 'en',
      captions: 'es',
    });
    await until(() => player.state.phase === 'ready', 'arranque de mpv');
    socket = createConnection(player.ipc);
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('error', reject);
    });
    const input = createInterface({ input: socket })[Symbol.asyncIterator]();
    let sequence = 0;
    async function command(name, ...args) {
      const id = ++sequence;
      socket.write(JSON.stringify({ command: [name, ...args], request_id: id }) + '\n');
      for (;;) {
        const line = await input.next();
        if (line.done) throw Error('Se cerró el canal del reproductor');
        const value = JSON.parse(line.value);
        if (value.request_id === id) return value.data;
      }
    }
    const tracks = await command('get_property', 'track-list');
    const sound = tracks.filter((track) => track.type === 'audio');
    assert.deepEqual(
      sound.map(({ lang, codec }) => [lang, codec]),
      [
        ['eng', 'eac3'],
        ['spa', 'eac3'],
      ],
    );
    assert.equal(tracks.find((track) => track.type === 'video').codec, 'hevc');
    assert.deepEqual(await command('get_property', 'width'), 1920);
    assert.deepEqual(await command('get_property', 'height'), 1080);
    assert.equal(await command('get_property', 'aid'), sound[0].id);
    await command('set_property', 'aid', sound[1].id);
    assert.equal(await command('get_property', 'aid'), sound[1].id);
    const started = performance.now();
    await command('seek', 17.37, 'absolute+exact');
    await until(() => Math.abs(player.state.position - 17.37) < 0.15, 'salto a 17,37');
    await until(
      async () => (await command('get_property', 'sub-text'))?.includes('de prueba'),
      'subtítulo en destino',
    );
    console.log(
      JSON.stringify({
        resolution: '1920x1080',
        audio: ['eng', 'spa'],
        subtitle: 'spa',
        position: player.state.position,
        seekMs: Math.round(performance.now() - started),
        requests: requests.length,
      }),
    );
  } finally {
    socket?.destroy();
    player?.dispose();
    relay?.close();
    await rm(dir, { force: true, recursive: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
