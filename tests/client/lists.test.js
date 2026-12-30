import { expect, it } from 'vitest';
import { minutes } from '../../src/client/features/catalog/lists.js';
import { premieres } from '../../src/client/features/library/inbox.js';
it('lee minutos sin inventar duraciones', () => {
  expect([null, '90 min', '1h 23m', 's/d', 54].map(minutes)).toEqual([0, 90, 83, 0, 54]);
});
it('distingue temporadas y no adelanta estrenos', () => {
  const now = new Date('2026-04-05T12:00:00').getTime();
  const movies = ['2026-04-04', '2026-04-06', '2025-12-01'].map((date, id) => ({
    id,
    type: 'movie',
    date,
  }));
  expect(
    premieres(
      movies,
      [{ media: { id: 5 }, episodes: [{ season: 2, episode: 1, released: '2026-04-04' }] }],
      now,
    ).map((e) => e.label),
  ).toEqual(['Estreno en Mi lista', 'Nueva temporada']);
});
