// @ts-check
import { afterEach, describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { frameRoute } from '../../src/server/routes/frame.js';
import { SESSION_COOKIE } from '../../src/server/lib/auth.js';
import { verifyPass } from '../../src/server/lib/media-pass.js';
const ORIGIN = 'https://frangaflix.test';
const COOKIE = SESSION_COOKIE + '=' + 'a'.repeat(64);
const wrapped = (target) =>
  'https://api.framextv.tech/api/proxy?' +
  new URLSearchParams({ url: target, ref: 'https://evil.test/' });
const URL_UHD = wrapped('https://moon.zenoak.top/hls/uhd.m3u8');
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});
const request = (body, headers = {}, method = 'POST') =>
  new Request(ORIGIN + '/api/frame/attach', {
    method,
    headers: { Origin: ORIGIN, Cookie: COOKIE, 'Content-Type': 'application/json', ...headers },
    ...(method === 'GET' ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
const payload = (sources = [{ url: URL_UHD }]) => ({ provider: 'barbarian', sources });
describe('firma del respaldo del navegador', () => {
  it('FIR-H01 firma Barbarian y Movy sin fetch y fija los encabezados', async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      throw Error('No hay preflight');
    };
    for (const provider of ['barbarian', 'movy']) {
      const url = provider === 'movy' ? 'https://moon.zenoak.top/hls/uhd.m3u8' : URL_UHD;
      const req = request({ provider, sources: [{ url }] });
      const response = await frameRoute(req);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.sources.length, 1);
      assert.equal(data.sources[0].url, url);
      assert.equal(data.sources[0].directUrl, 'https://moon.zenoak.top/hls/uhd.m3u8');
      const signed = new URL(data.sources[0].signedUrl, ORIGIN);
      const pass = await verifyPass(
        req,
        signed.searchParams.get('t'),
        new URL(signed.searchParams.get('u')),
      );
      const origin = provider === 'movy' ? 'https://www.movy.sx' : 'https://player.videasy.to';
      assert.equal(pass.referer, origin + '/');
      assert.equal(pass.requestOrigin, origin);
    }
    assert.equal(calls, 0);
  });
  it('FIR-N01 sólo firma HLS HTTPS de CDNs conocidos, sin solicitudes externas', async () => {
    globalThis.fetch = async () => {
      throw Error('No se consulta el destino');
    };
    const bad = [
      wrapped('https://evil.test/a.m3u8'),
      wrapped('http://moon.zenoak.top/a.m3u8'),
      wrapped('https://127.0.0.1/a.m3u8'),
      wrapped('https://localhost/a.m3u8'),
      wrapped('https://user:pass@moon.zenoak.top/a.m3u8'),
      wrapped('https://moon.zenoak.top:8443/a.m3u8'),
      wrapped('https://moon.zenoak.top/a.html'),
      wrapped('https://moon.zenoak.top/a.m3u8#fragment'),
      'https://evil.test/api/proxy?url=https://moon.zenoak.top/a.m3u8',
      'https://user:pass@api.framextv.tech/api/proxy?url=https://moon.zenoak.top/a.m3u8',
    ];
    const response = await frameRoute(request(payload(bad.map((url) => ({ url })))));
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).sources, []);
  });
  it('FIR-N02 rechaza JSON, proveedor y estructuras inválidas', async () => {
    const query = new Request(ORIGIN + '/api/frame/attach?extra=x', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: COOKIE, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload()),
    });
    assert.equal((await frameRoute(query)).status, 400);
    for (const data of [
      '{',
      'null',
      { ...payload(), provider: 'constructor' },
      { ...payload(), provider: 'miner' },
      { ...payload(), provider: 'valkyrie' },
      { ...payload(), extra: true },
      payload(null),
      payload([null]),
      payload([{ url: URL_UHD, headers: {} }]),
      payload([{ url: 1 }]),
      payload([{ url: 'x'.repeat(12001) }]),
    ]) {
      assert.equal((await frameRoute(request(data))).status, 400);
    }
  });
  it('FIR-N03 exige sesión, origen, JSON y POST', async () => {
    for (const [headers, method, status] of [
      [{ Cookie: '' }, 'POST', 403],
      [{ Origin: '' }, 'POST', 403],
      [{ Origin: 'https://evil.test' }, 'POST', 403],
      [{ 'Content-Type': 'text/plain' }, 'POST', 415],
      [{}, 'GET', 405],
    ])
      assert.equal((await frameRoute(request(payload(), headers, method))).status, status);
  });
  it('FIR-B01 acota cantidad y tamaño del lote', async () => {
    for (const count of [0, 31, 32, 33]) {
      const response = await frameRoute(
        request(payload(Array.from({ length: count }, () => ({ url: URL_UHD })))),
      );
      assert.equal(response.status, count > 32 ? 400 : 200);
      if (count <= 32) assert.equal((await response.json()).sources.length, count);
    }
    assert.equal((await frameRoute(request(' '.repeat(65537)))).status, 413);
    assert.equal((await frameRoute(request(payload(), { 'Content-Length': '65537' }))).status, 413);
  });
});
