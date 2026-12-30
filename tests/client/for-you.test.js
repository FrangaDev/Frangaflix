// @ts-check
import { describe, expect, it } from 'vitest';
import { rankForYou } from '../../src/client/features/catalog/for-you.js';

const movie = (id, genres = [], extra = {}) => ({
  id: String(id),
  type: 'movie',
  title: 'Película ' + id,
  genres,
  ...extra,
});
const series = (id, genres = [], extra = {}) => ({ ...movie(id, genres, extra), type: 'tv' });
const ids = (result) => result.results.map((item) => `${item.type}:${item.id}`);

describe('Para ti según la biblioteca actual', () => {
  it('da más peso a lo visto y a géneros coincidentes que a una puntuación alta', () => {
    const result = rankForYou({
      favorites: { 'movie:1': movie(1, ['Comedy']) },
      history: { 'movie:2': movie(2, ['Sci-Fi'], { completed: true }) },
      candidates: [
        movie(3, ['Comedy'], { rating: 10 }),
        movie(4, ['Sci-Fi'], { rating: 6 }),
        series(5, ['Sci-Fi']),
      ],
    });
    expect(ids(result)).toEqual(['movie:4', 'tv:5', 'movie:3']);
    expect(result.hasFavorites).toBe(true);
    expect(result.hasHistory).toBe(true);
  });

  it('excluye guardados, cualquier reproducción y series con episodios vistos, sin colisiones de IDs', () => {
    const result = rankForYou({
      favorites: { 'movie:1': movie(1, ['Action']) },
      history: {
        'movie:2': movie(2, ['Action'], { time: 5 }),
        'movie:3': movie(3, ['Action'], { time: 180 }),
      },
      watched: { 'tv:4:1:2': { season: 1, episode: 2 }, 'movie:5': {} },
      candidates: [
        movie(1, ['Action']),
        movie(2, ['Action']),
        movie(3, ['Action']),
        series(4, ['Action']),
        movie(5, ['Action']),
        movie(10, ['Action']),
        movie(4, ['Action']),
      ],
    });
    expect(new Set(ids(result))).toEqual(new Set(['movie:4', 'movie:10']));
  });

  it('no trata abrir reproducción en cero como actividad y usa el tipo cuando no hay géneros', () => {
    const empty = rankForYou({
      history: { 'movie:1': movie(1, [], { time: 0 }) },
      candidates: [movie(2)],
    });
    expect(empty.hasHistory).toBe(false);
    expect(empty.results).toEqual([]);
    const started = rankForYou({
      history: { 'tv:1': series(1, [], { time: 180 }) },
      candidates: [movie(2), series(2)],
    });
    expect(ids(started)).toEqual(['tv:2']);
  });

  it('aprovecha metadatos conocidos, normaliza géneros y mantiene sus etiquetas al abrir fichas', () => {
    const favorite = movie(1, ['Acción']);
    const result = rankForYou({
      favorites: { 'movie:1': favorite },
      candidates: [movie(2), movie(3, ['Comedy'])],
      metadata: { get: (item) => (item.id === '2' ? { genres: ['Action'] } : undefined) },
    });
    expect(ids(result)[0]).toBe('movie:2');
    expect(result.results[0].genres).toContain('Action');
  });

  it('conserva géneros del favorito cuando el mismo título tiene historial con datos incompletos', () => {
    const result = rankForYou({
      favorites: { 'movie:1': movie(1, ['Action']) },
      history: { 'movie:1': movie(1, [], { completed: true }) },
      candidates: [movie(2, ['Comedy'], { rating: 10 }), movie(3, ['Action'], { rating: 5 })],
    });
    expect(ids(result)[0]).toBe('movie:3');
  });

  it('no repite títulos, conserva géneros entre colecciones y no modifica la biblioteca', () => {
    const input = {
      favorites: { 'movie:1': movie(1, ['Sci-Fi']) },
      candidates: [movie(2, ['Sci-Fi']), movie(2, []), movie(3, ['Comedy'])],
    };
    const before = JSON.stringify(input);
    const result = rankForYou(input);
    expect(ids(result)).toEqual(['movie:2', 'movie:3']);
    expect(result.results[0].genres).toContain('Sci-Fi');
    expect(JSON.stringify(input)).toBe(before);
  });

  it('excluye toda la lista aun con más señales que el límite y no comparte perfiles', () => {
    const favorites = Object.fromEntries(
      Array.from({ length: 80 }, (_, i) => ['movie:' + i, movie(i, ['Drama'])]),
    );
    const candidates = [movie(70, ['Drama']), movie(90, ['Drama']), series(91, ['Comedy'])];
    expect(ids(rankForYou({ favorites, candidates }))).toEqual(['movie:90']);
    expect(ids(rankForYou({ favorites: { 'tv:1': series(1, ['Comedy']) }, candidates }))[0]).toBe(
      'tv:91',
    );
    expect(rankForYou({ candidates }).results).toEqual([]);
  });
});
it('explica afinidades por género sin duplicar Para ti', () => {
  const profile = rankForYou({
    history: { 'movie:1': movie(1, ['Acción'], { time: 170 }) },
    candidates: Array.from({ length: 30 }, (_, i) => movie(i + 2, ['Action'])),
  });
  expect(profile.because.title).toBe('Película 1');
  expect(profile.because.items).toHaveLength(10);
  expect(profile.because.items.some((item) => ids(profile).includes('movie:' + item.id))).toBe(
    false,
  );
});

it('encuentra afinidades en catálogos chicos y prioriza lo visto recientemente', () => {
  const history = {
    'movie:50': movie(50, ['Drama'], { time: 200, updated: 1 }),
    'movie:51': movie(51, ['Comedia'], { time: 200, updated: 2 }),
  };
  const profile = rankForYou({
    history,
    candidates: [
      movie(1, ['Drama']),
      movie(2, ['Comedy']),
      movie(3, ['Drama']),
      movie(4, ['Drama']),
      movie(5, ['Comedia']),
      movie(6, ['Drama']),
    ],
  });
  expect(profile.because.title).toBe('Película 51');
  expect(profile.because.items.map((m) => m.id)).toEqual(['2', '5']);
  expect(profile.results).toHaveLength(4);
  expect(
    ids(rankForYou({ history, candidates: [movie(1, ['Drama']), movie(2, ['Comedy'])] }))[0],
  ).toBe('movie:2');
});
it('las tendencias excluyen episodios vistos, series pendientes y títulos ya recomendados', () => {
  const candidates = [series(1), series(2), movie(1), movie(2)];
  const profile = rankForYou({
    history: { 'tv:2': series(2, [], { upNext: true }) },
    watched: { 'tv:1:1:5': true },
    favorites: { 'movie:3': movie(3) },
    candidates,
    trends: [series(1), series(2), movie(1), movie(1), movie(99)],
  });
  expect(profile.community.map((m) => m.id)).toEqual(['1']);
  expect(ids(profile)).toEqual(['movie:2']);
});
it('separa un género favorito sin repetir las recomendaciones principales', () => {
  const profile = rankForYou({
    favorites: { 'movie:99': movie(99, ['Acción']) },
    candidates: Array.from({ length: 36 }, (_, i) => movie(i + 1, ['Action'])),
  });
  expect(profile.favoriteGenre.name).toBe('Acción');
  expect(profile.favoriteGenre.items.some((item) => profile.results.includes(item))).toBe(false);
});
