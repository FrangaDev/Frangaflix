import { it, expect } from 'vitest';
import { trackUsage } from '../../src/client/features/player/usage.js';
import { describeSources } from '../../src/client/features/player/source-cards.js';
import { browserFixture } from '../helpers/browser.js';

it('mide tiempo sin contar pausas ni saltos', () => {
  const { window, document } = browserFixture(),
    v = document.createElement('video'),
    reports = [];
  let now = 100;
  const emit = (name) => v.dispatchEvent(new window.Event(name));
  const stop = trackUsage(
    v,
    { provider: 'latinobrid' },
    { user: { id: 'a' }, reportUsage: (r) => reports.push(r) },
    { window, Date: { now: () => now } },
    () => true,
  );
  emit('playing');
  now += 30000;
  emit('timeupdate');
  emit('seeking');
  now += 15000;
  emit('playing');
  now += 5000;
  emit('pause');
  stop();
  expect(reports.reduce((sum, r) => sum + r.seconds, 0)).toBe(35);
  expect(reports.at(-1).playing).toBe(false);
});
it('prioriza dual compatible y menor tamaño, degradando fallos recientes', () => {
  const items = [2, 3, 5, 8].map((size, index) => ({
    details: {
      bytes: size * 1e9,
      video: 'H.264',
      languages: index ? ['Latino', 'Inglés'] : ['Inglés'],
    },
  }));
  const rows = describeSources(
    items,
    'aiostreams',
    {
      sourceKey: (_, s) => s.details.bytes,
      readSources: () => ({ 3000000000: { lastFailure: Date.now() } }),
    },
    { window: { MediaSource: { isTypeSupported: () => true } }, Date },
  );
  expect(rows.find((r) => r.recommended).index).toBe(2);
});
import { skipAt } from '../../src/client/features/player/chapters.js';
it('ofrece saltos solo dentro de segmentos válidos', () => {
  const item = { intro: { start: 125, end: 178 }, recap: { start: 0, end: 42 } };
  expect(skipAt({}, item, 1, 500).end).toBe(42);
  expect(skipAt({}, item, 125, 500).end).toBe(178);
  expect(skipAt({}, item, 178, 500)).toBeUndefined();
  expect(skipAt({}, item, 125, 150)).toBeUndefined();
});

it('cuenta los bloques de TorBox una sola vez, incluidos los recibidos en pausa', () => {
  const { window, document } = browserFixture(),
    v = document.createElement('video'),
    reports = [];
  let now = 100;
  const ranges = { binario: { bytes: 100 }, bloques: { bytes: 200 } };
  const finish = trackUsage(
    v,
    { provider: 'aiostreams' },
    { user: { id: 'a' }, reportUsage: (r) => reports.push(r) },
    { window, Date: { now: () => now } },
    () => true,
    undefined,
    '',
    () => ranges,
  );
  const emit = (name) => v.dispatchEvent(new window.Event(name));
  emit('playing');
  ranges.bloques.bytes += 400;
  now += 30000;
  emit('timeupdate');
  emit('pause');
  ranges.binario.bytes += 60;
  finish();
  expect(reports.map((r) => r.bytes)).toEqual([300, 400, 0, 60]);
});
it('conserva medidas parciales y separa reinicios de cada contador', () => {
  const { window, document } = browserFixture(),
    v = document.createElement('video'),
    reports = [];
  let ranges = { bloques: { bytes: 500 } };
  const finish = trackUsage(
    v,
    { provider: 'latinobrid' },
    { user: { id: 'a' }, reportUsage: (r) => reports.push(r.bytes) },
    { window, Date },
    () => true,
    undefined,
    '',
    () => ranges,
  );
  v.dispatchEvent(new window.Event('playing'));
  ranges = { binario: { bytes: 20 } };
  v.dispatchEvent(new window.Event('pause'));
  ranges = { bloques: { bytes: 60 }, binario: { bytes: 20 } };
  finish();
  expect(reports).toEqual([500, 20, 60]);
});
import { createChapterLookup } from '../../src/client/features/player/chapters.js';
it('una consulta fallida no agrega marcas y un cambio de episodio descarta la respuesta anterior', async () => {
  const signal = new AbortController();
  const lookup = createChapterLookup({
    Date,
    fetch: async (url) => {
      if (url.startsWith('/chapters/')) return Response.json({});
      if (url.endsWith('episode=1')) throw Error('red');
      signal.abort();
      return Response.json({ intro: { start: 1, end: 2 } });
    },
  });
  expect(await lookup('tt0773262', 1, 1, signal.signal)).toBeUndefined();
  expect(await lookup('tt0773262', 1, 2, signal.signal)).toBeUndefined();
});

it('recomienda AVC latino y reserva la calidad desconocida para selección manual', () => {
  const host = { window: { MediaSource: { isTypeSupported: () => true } }, Date };
  const details = { video: 'H.264', languages: ['Latino'] };
  const rows = describeSources(
    [
      { quality: 'Sin identificar', details },
      { quality: '720p', details },
      { quality: '1080p', details: { ...details, video: 'HEVC' } },
      { quality: '1080p', details: { ...details, dual: true } },
      { quality: '1080p', details },
    ],
    'latinobrid',
    null,
    host,
  );
  expect(rows.sort((a, b) => b.score - a.score).map((r) => r.index)).toEqual([4, 3, 2, 1, 0]);
  expect(rows[0].recommended).toBe(true);
  expect(
    describeSources([{ quality: 'Sin identificar', details }], 'aiostreams', null, host)[0]
      .recommended,
  ).toBeFalsy();
});
