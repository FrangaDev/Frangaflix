import { database } from '../fixtures/d1-fixture.mjs';
import { it, expect, vi, afterEach } from 'vitest';
import app from '../../src/server/index.js';
import { normalizeMarks } from '../../src/server/lib/episode-marks.js';
const imdb = 'tt0773262',
  url = 'https://frangaflix.test/api/frame/chapters?imdb=' + imdb + '&season=1&episode=2';
const data = {
  imdb_id: imdb,
  season: 1,
  episode: 2,
  recap: { start_sec: 0, end_sec: 20 },
  intro: { start_ms: 50250, end_ms: 75000 },
  outro: { start_sec: 220, end_sec: 240 },
  post_credits: { start_sec: 232, end_sec: 238 },
};
afterEach(() => vi.unstubAllGlobals());
it('solicita solo los identificadores de episodio y preserva escenas poscréditos', async () => {
  const fetch = vi.fn(async () => Response.json(data));
  vi.stubGlobal('fetch', fetch);
  const response = await app.fetch(new Request(url), {});
  expect(response.status).toBe(200);
  expect(fetch.mock.calls[0][0]).toBe(
    'https://api.introdb.app/segments?imdb_id=tt0773262&season=1&episode=2',
  );
  expect(await response.json()).toEqual({
    recap: { start: 0, end: 20 },
    intro: { start: 50.25, end: 75 },
    credits: { start: 220, end: 232 },
  });
});
it('descarta tiempos incorrectos y episodios ajenos', () => {
  expect(normalizeMarks(data, imdb, 1, 1)).toEqual({});
  expect(
    normalizeMarks({ ...data, intro: { start_sec: 60, end_sec: 40 } }, imdb, 1, 2).intro,
  ).toBeUndefined();
});
it('respeta sesión y descarta peticiones inválidas antes de consultar IntroDB', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const { env, sqlite } = await database();
  try {
    expect((await app.fetch(new Request(url), env)).status).toBe(401);
  } finally {
    sqlite.close();
  }
  expect((await app.fetch(new Request(url.replace('episode=2', 'episode=0')), {})).status).toBe(
    400,
  );
  expect(fetch).not.toHaveBeenCalled();
});
it('acepta marcas de texto sin exigir que el servicio repita todos los identificadores', () => {
  expect(
    normalizeMarks(
      {
        intro: { start_sec: '2:06', end_sec: '00:03:48' },
        recap: { start_ms: '1000', end_sec: '125.0' },
      },
      imdb,
      1,
      2,
    ),
  ).toEqual({ intro: { start: 126, end: 228 }, recap: { start: 1, end: 125 } });
});
