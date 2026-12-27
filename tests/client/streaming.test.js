import { expect, it, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { episodeAlerts } from '../../src/client/features/series/episode-alerts.js';
import { surpriseMovie } from '../../src/client/features/catalog/surprise.js';
import { skipAt } from '../../src/client/features/player/chapters.js';

it('elige películas estrenadas sin repetir si hay alternativas', () => {
  const movie = { id: 1, type: 'movie' };
  const next = { ...movie, id: 2 };
  expect(
    surpriseMovie([movie, next, { ...movie, id: 3, year: '2099' }, { id: 4, type: 'tv' }], 1),
  ).toEqual(next);
  expect(surpriseMovie([])).toBeUndefined();
});
it('usa intervalos reales de intro y capítulos de resumen', () => {
  expect(skipAt({}, { intro: [30, 78] }, 50, 120)).toEqual({ end: 78, label: 'Saltar intro' });
  expect(
    skipAt({}, { chapters: [{ name: 'Resumen anterior', start: 0, end: 25 }] }, 10, 120)?.end,
  ).toBe(25);
  expect(skipAt({}, { intro: [30, 78] }, 50, NaN)).toBeUndefined();
  expect(skipAt({}, {}, 10, 120)).toBeUndefined();
});
it('avisa una vez por estreno posterior al permiso y separa las cuentas', async () => {
  const { document, window, get } = browserFixture();
  const showNotification = vi.fn();
  const notify = episodeAlerts({
    document,
    window: { Notification: { permission: 'granted', requestPermission: async () => 'granted' } },
    localStorage: window.localStorage,
    navigator: { serviceWorker: { getRegistration: async () => ({ showNotification }) } },
    Date: { now: () => 1000 },
  });
  const state = { owner: 'a', visible: true };
  const cards = [
    {
      media: { id: 1 },
      episodes: [{ season: 1, episode: 1, released: new Date(500).toISOString() }],
    },
  ];
  await notify(state, cards);
  await get('episode-alerts').onclick();
  await notify(state, cards);
  expect(showNotification).not.toHaveBeenCalled();
  cards[0].episodes.push({ season: 1, episode: 2, released: new Date(2000).toISOString() });
  await notify(state, cards);
  await notify(state, cards);
  await notify({ ...state, owner: 'b' }, cards);
  expect(showNotification).toHaveBeenCalledOnce();
  expect(get('episode-alerts').getAttribute('aria-pressed')).toBe('false');
  await window.happyDOM.close();
});
it('solo salta créditos marcados dentro del video', () => {
  expect(skipAt({}, { credits: [120, 160] }, 135, 170)).toEqual({
    end: 160,
    label: 'Saltar créditos',
  });
  expect(skipAt({}, { credits: [120, 180] }, 135, 170)).toBeUndefined();
});
