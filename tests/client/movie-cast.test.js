import { expect, it, vi } from 'vitest';
import { createMetadata } from '../../src/client/features/catalog/metadata.js';
import {
  castQuery,
  commonsPhoto,
  completeCast,
} from '../../src/client/features/catalog/movie-cast.js';
it('amplía el reparto por película y conserva los datos originales sin repetir actores', async () => {
  const fetch = vi.fn(async () =>
    Response.json({
      results: {
        bindings: [
          {
            name: { value: 'Keanu Reeves' },
            photo: { value: 'http://commons.wikimedia.org/wiki/Special:FilePath/Keanu.jpg' },
            person: { value: '6384' },
          },
          { name: { value: 'Carrie-Anne Moss' } },
        ],
      },
    }),
  );
  const api = createMetadata({}, { fetch, AbortController, AbortSignal, URLSearchParams, URL });
  const signal = new AbortController().signal;
  const cast = await api.moviePortraits('603', signal);
  const result = completeCast([{ name: 'KEANU REEVES', character: 'Neo' }], cast);
  expect(result).toHaveLength(2);
  expect(result[0]).toMatchObject({
    character: 'Neo',
    tmdbPerson: '6384',
    image: 'https://commons.wikimedia.org/wiki/Special:FilePath/Keanu.jpg?width=250',
  });
  await api.moviePortraits('603', signal);
  expect(fetch).toHaveBeenCalledOnce();
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get('query')).toContain('wdt:P4947 "603"');
});
it('descarta identidades y fotos ajenas al formato de Commons', () => {
  expect(() => castQuery('abc')).toThrow();
  expect(commonsPhoto('https://example.org/wiki/Special:FilePath/Actor.jpg')).toBe('');
  expect(commonsPhoto('https://commons.wikimedia.org/wiki/Special:FilePath/%2Fphoto.jpg')).toBe('');
});
