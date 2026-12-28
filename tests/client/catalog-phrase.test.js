import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createPhrase } from '../../src/client/features/catalog/phrase.js';

function setup(api) {
  const { document, window, get } = browserFixture();
  let delayed;
  const deps = {
    api,
    media: { normalize: (item) => item, key: (item) => item.type + item.id },
    catalog: {
      allCatalogItems: () => [],
      card: (item, grid) => grid.append(item.title),
      render: () => phrase.render('movie'),
    },
  };
  const phrase = createPhrase(
    deps,
    {},
    {
      document,
      window,
      clearTimeout: () => {
        delayed = null;
      },
      setTimeout: (fn) => {
        delayed = fn;
      },
    },
  );
  const word = (n) => document.querySelectorAll('.phrase-word')[n];
  const pick = (id) => document.querySelector('#phrase-menu [data-value="' + id + '"]').click();
  return { phrase, word, pick, get, window, run: () => delayed() };
}
it('combina géneros, década y país, cambia de sección y limpia la frase', async () => {
  const api = vi.fn(async () => ({ results: [{ id: '12', type: 'movie', title: 'Prueba' }] }));
  const { phrase, word, pick, get, window, run } = setup(api);
  expect(phrase.render('movie')).toBe(false);
  word(1).click();
  pick('Drama');
  pick('Thriller');
  expect(word(1).textContent).toBe('drama y suspenso');
  word(2).click();
  pick('2022');
  pick('2020d');
  expect(word(2).textContent).toBe('los años 2020');
  word(3).click();
  pick('AR');
  word(4).click();
  pick('new');
  await run();
  expect(api).toHaveBeenCalledTimes(1);
  expect(api.mock.calls[0][0]).toContain(
    'genres=Drama%2CThriller&country=AR&order=new&period=2020d',
  );
  expect(get('content').textContent).toContain('Prueba');
  expect(phrase.render('tv')).toBe(false);
  expect(word(1).textContent).toBe('todos los géneros');
  expect(phrase.render('movie')).toBe(true);
  get('catalog-phrase').querySelector('.phrase-clear').click();
  expect(word(1).textContent).toBe('todos los géneros');
  phrase.render('home');
  expect(get('catalog-phrase').hidden).toBe(true);
  await window.happyDOM.close();
});
it('no mezcla resultados tardíos y busca tanto series como películas de anime', async () => {
  let resolve;
  const api = vi.fn(async (path) =>
    path.includes('section=movie')
      ? new Promise((done) => {
          resolve = done;
        })
      : { results: [{ id: '1', type: path.includes('type=tv') ? 'tv' : 'movie', title: 'Anime' }] },
  );
  const { phrase, word, pick, get, window, run } = setup(api);
  phrase.render('movie');
  word(1).click();
  pick('Action');
  const previous = run();
  phrase.render('anime');
  word(1).click();
  pick('Comedy');
  await run();
  resolve({ results: [{ title: 'Otro' }] });
  await previous;
  expect(get('content').querySelector('.phrase-grid').textContent).toBe('AnimeAnime');
  await window.happyDOM.close();
});
