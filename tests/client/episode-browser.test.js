// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createEpisodeBrowser } from '../../src/client/features/catalog/episode-browser.js';
import { selectEpisodeItems } from '../../src/client/features/catalog/episode-query.js';
const windows = [];
afterEach(async () => Promise.all(windows.splice(0).map((window) => window.happyDOM.close())));
function fixture() {
  const f = browserFixture();
  windows.push(f.window);
  const current = { id: '105248', type: 'tv' },
    watched = {},
    episodes = [
      ...Array.from({ length: 40 }, (_, i) => ({
        season: 1,
        episode: i + 1,
        title: 'Episodio ' + (i + 1),
        released: new Date(Date.UTC(2020, 0, i + 1)).toISOString(),
        overview: 'Descripción.',
        runtime: '24 min',
      })),
      { season: 2, episode: 1, title: 'El regreso de Lucía', released: '2022-01-01' },
      { season: 2, episode: 2, title: 'Final futuro', released: '2099-01-01' },
    ],
    details = {
      episodes,
      seasons: [
        { number: 1, listed: 40 },
        { number: 2, listed: 2 },
      ],
    },
    play = vi.fn(),
    episodeKey = (m, e) => `${m.id}:${e.season}:${e.episode}`;
  let browser;
  browser = createEpisodeBrowser(
    {
      getState: () => ({ current, details }),
      store: { watched },
      media: { episodeKey },
      metadata: {
        next: (list, s, e) =>
          list[list.findIndex((item) => item.season === s && item.episode === e) + 1],
      },
      catalog: {
        play,
        renderEpisodes: () => browser.render(),
        toggleWatched: (m, item) => {
          watched[episodeKey(m, item)] = !watched[episodeKey(m, item)];
          browser.render();
        },
      },
    },
    f.window,
  );
  f.get('detail').show();
  f.get('episode-browser').hidden = false;
  f.get('season').value = '1';
  f.get('episode').value = '1';
  for (const season of [1, 2]) {
    const option = f.document.createElement('option');
    option.value = String(season);
    f.get('season-picker').append(option);
  }
  browser.render();
  const search = (value) => {
    f.get('episode-query').value = value;
    f.get('episode-query').dispatchEvent(new f.window.Event('input'));
  };
  return { ...f, browser, current, details, play, search, watched };
}
describe('explorador de episodios', () => {
  it('separa la numeración y muestra solo notas válidas', () => {
    const f = fixture();
    Object.assign(f.details.episodes[0], { rating: 8.42 });
    f.browser.render();
    expect(f.get('season-caption').textContent).toContain('40 episodios');
    const list = f.get('episode-list');
    expect(list.querySelector('.episode-number').textContent).toBe('1');
    expect(list.querySelectorAll('.episode-rating')).toHaveLength(1);
    expect(list.querySelector('.episode-rating').textContent).toBe('★ 8.4');
    f.get('episode-order').click();
    expect(list.querySelector('.episode-number').textContent).toBe('40');
  });
  it('busca entre temporadas por título, número y código sin alterar el orden de reproducción', () => {
    const list = [
      { season: 2, episode: 3, title: 'Lucía vuelve', released: '2022-01-01' },
      { season: 1, episode: 3, title: 'El inicio', released: '2020-01-01' },
      { season: 2, episode: 4, title: 'Sin fecha', released: '' },
    ];
    expect(selectEpisodeItems(list, { season: 1, query: 'lucia' })).toEqual([list[0]]);
    expect(selectEpisodeItems(list, { season: 1, query: 'T2 E3' })).toEqual([list[0]]);
    expect(selectEpisodeItems(list, { season: 1, query: '2x03' })).toEqual([list[0]]);
    expect(selectEpisodeItems(list, { season: 1, query: '3', descending: true })).toEqual([
      list[0],
      list[1],
    ]);
    expect(list[0].season).toBe(2);
  });
  it('ordena fechas conocidas en ambos sentidos y conserva las ausentes al final', () => {
    const list = [
      { season: 1, episode: 1, released: '' },
      { season: 1, episode: 2, released: '2022-01-01' },
      { season: 1, episode: 3, released: '2020-01-01' },
    ];
    expect(selectEpisodeItems(list, { season: 1 }).map((e) => e.episode)).toEqual([3, 2, 1]);
    expect(selectEpisodeItems(list, { season: 1, descending: true }).map((e) => e.episode)).toEqual(
      [2, 3, 1],
    );
  });
  it('combina vista, orden y búsqueda global; reproduce los números correctos y bloquea futuros', () => {
    const f = fixture();
    expect(f.get('episode-list').children).toHaveLength(24);
    f.get('episode-order').click();
    expect(f.get('episode-list').querySelector('strong').textContent).toContain('E40');
    expect(f.details.episodes[0].episode).toBe(1);
    f.get('episode-view-grid').click();
    expect(f.get('episode-viewport').dataset.layout).toBe('grid');
    f.get('episode-search-toggle').click();
    f.search('lucia');
    expect(f.get('episode-list').children).toHaveLength(1);
    expect(f.get('episode-list').querySelector('strong').textContent).toContain('T2 · E1');
    f.get('episode-list').querySelector('.episode-card').click();
    expect(f.get('season').value).toBe('2');
    expect(f.get('episode').value).toBe('1');
    expect(f.play).toHaveBeenCalledOnce();
    f.search('T2 E2');
    expect(f.get('episode-list').querySelector('.episode-card').disabled).toBe(true);
    expect(f.get('episode-list').querySelector('.episode-watched-toggle').disabled).toBe(true);
    f.get('episode-list').querySelector('.episode-card').click();
    expect(f.play).toHaveBeenCalledOnce();
    f.search('sin coincidencias');
    expect(f.get('episode-empty').hidden).toBe(false);
    f.browser.reset();
    expect(f.get('episode-query').value).toBe('');
    expect(f.get('episode-empty').hidden).toBe(true);
    expect(f.get('episode-search-toggle').disabled).toBe(true);
    f.browser.render();
    expect(f.get('episode-search-toggle').disabled).toBe(false);
  });
  it('mantiene scroll y foco al marcar vistos y carga más dentro de la misma vista', () => {
    const f = fixture();
    f.get('episode-more').click();
    expect(f.get('episode-list').children).toHaveLength(40);
    expect(f.get('episode-more').hidden).toBe(true);
    f.get('episode-viewport').scrollTop = 200;
    const button = f.get('episode-list').querySelector('.episode-watched-toggle');
    button.focus();
    button.click();
    expect(f.watched['105248:1:1']).toBe(true);
    expect(f.get('episode-viewport').scrollTop).toBe(200);
    expect(f.document.activeElement.dataset.episodeFocus).toBe('seen:1:1');
  });
});
it('distingue temporada completa de temporada al día con episodios futuros', () => {
  const f = fixture(),
    status = f.get('season-state');
  expect(status.textContent).toContain('Pendiente');
  f.watched['105248:1:1'] = true;
  f.browser.render();
  expect(status.textContent).toContain('En progreso');
  for (let i = 1; i <= 40; i++) f.watched['105248:1:' + i] = true;
  f.browser.render();
  expect(status.textContent).toContain('Completa');
  f.get('season').value = '2';
  f.watched['105248:2:1'] = true;
  f.browser.render();
  expect(status.textContent).toContain('Al día');
});
it('anima cambios de temporada sin repetir la entrada al actualizar la misma lista', () => {
  const f = fixture();
  const viewport = f.get('episode-viewport');
  const start = viewport.dataset.arrival;
  f.browser.render();
  expect(viewport.dataset.arrival).toBe(start);
  f.get('season').value = '2';
  f.browser.render();
  expect(viewport.dataset.arrival).not.toBe(start);
});
