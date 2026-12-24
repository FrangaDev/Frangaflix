const assert = require('node:assert/strict');
const { test } = require('node:test');
const { APP_ORIGIN, createMediaRelay, signedMedia, torboxMedia } = require('./media.cjs');

test('acepta solo el pase de medios de Frangaflix', () => {
  const query = '?n=' + 'x'.repeat(16) + '.' + 'y'.repeat(24);
  assert.equal(signedMedia('/api/frame/direct' + query).origin, APP_ORIGIN);
  for (const address of [
    'https://other.example/api/frame/direct' + query,
    '/api/frame/direct' + query + '&inspect=binary',
    '/api/frame/stream' + query,
    '/api/frame/direct?n=invalid',
  ])
    assert.throws(() => signedMedia(address));
});

test('el modo directo solo consulta el CDN de TorBox y conserva los rangos', async (t) => {
  const cdn = 'https://fixture.latm.tb-cdn.cx/video';
  assert.equal(torboxMedia(cdn).href, cdn);
  for (const value of [
    'https://api.torbox.app/v1/api/torrents/requestdl',
    'https://example.test/',
    'http://fixture.tb-cdn.cx/video',
  ])
    assert.throws(() => torboxMedia(value));
  const fetchMedia = t.mock.fn(async () => new Response(null, { status: 503 }));
  const relay = await createMediaRelay(fetchMedia, { directOnly: true });
  t.after(relay.close);
  assert.equal((await fetch(relay.address, { headers: { Range: 'bytes=2-4' } })).status, 502);
  assert.equal(fetchMedia.mock.callCount(), 1);
  assert.deepEqual(fetchMedia.mock.calls[0].arguments.slice(0, 2), [null, 'bytes=2-4']);
});

test('AIOStreams usa el bloque JSON cuando Pages entrega un binario vacío', async (t) => {
  const calls = [];
  const relay = await createMediaRelay(
    async (mode) => {
      calls.push(mode);
      if (mode === 'chunk') return Response.json({ start: 2, end: 4, total: 10, bytes: 'MjM0' });
      return mode
        ? new Response(null, { headers: { 'X-Nuve-Range': 'bytes 2-4/10' } })
        : new Response(null, { status: 206, headers: { 'Content-Range': 'bytes 2-4/10' } });
    },
    { allowJson: true },
  );
  t.after(relay.close);
  const response = await fetch(relay.address, { headers: { Range: 'bytes=2-4' } });
  assert.equal(response.status, 206);
  assert.equal(await response.text(), '234');
  assert.deepEqual(calls, [null, 'binary', 'chunk']);
});

test('entrega rangos de la misma sesión y rechaza rutas ajenas', async (t) => {
  const bytes = Buffer.from('0123456789');
  const calls = [];
  const relay = await createMediaRelay(async (mode, range) => {
    calls.push([mode, range]);
    return new Response(bytes.subarray(2, 5), {
      status: 206,
      headers: { 'Content-Range': 'bytes 2-4/10' },
    });
  });
  t.after(relay.close);
  const response = await fetch(relay.address, { headers: { Range: 'bytes=2-4' } });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-range'), 'bytes 2-4/10');
  assert.equal(await response.text(), '234');
  assert.equal((await fetch(new URL('/wrong', relay.address))).status, 404);
  assert.deepEqual(calls, [[null, 'bytes=2-4']]);
});

test('recupera un 206 vacío con bloques y permite saltar a otro rango', async (t) => {
  const size = 1024 * 1024 + 2;
  const calls = [];
  const relay = await createMediaRelay(async (mode, range) => {
    calls.push([mode, range]);
    const [start, last] = range.slice(6).split('-');
    const end = Math.min(size - 1, last === '' ? Infinity : Number(last));
    const interval = `bytes ${start}-${end}/${size}`;
    if (!mode) return new Response(null, { status: 206, headers: { 'Content-Range': interval } });
    return new Response(Buffer.alloc(end - Number(start) + 1, 42), {
      headers: { 'X-Nuve-Range': interval },
    });
  });
  t.after(relay.close);
  const response = await fetch(relay.address);
  assert.equal(response.status, 200);
  assert.equal((await response.arrayBuffer()).byteLength, size);
  const jump = await fetch(relay.address, { headers: { Range: 'bytes=1048576-' } });
  assert.equal(jump.status, 206);
  assert.deepEqual(Buffer.from(await jump.arrayBuffer()), Buffer.alloc(2, 42));
  assert.deepEqual(calls, [
    [null, 'bytes=0-'],
    ['binary', 'bytes=0-1048575'],
    ['binary', 'bytes=1048576-1048577'],
    [null, 'bytes=1048576-'],
    ['binary', 'bytes=1048576-2097151'],
  ]);
});
