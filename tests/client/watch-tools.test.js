import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { mountWatchTools } from '../../src/client/features/catalog/watch-tools.js';
it('elige temporada y capítulo sin admitir estrenos futuros y reasigna teclado', async () => {
  const { document, window, get } = browserFixture();
  const hub = document.createElement('div');
  hub.className = 'settings-hub';
  document.body.append(hub);
  const play = vi.fn();
  let keys;
  const key = mountWatchTools(
    document,
    { get: () => keys, set: (_, value) => (keys = value) },
    () => [
      { season: 1, episode: 1 },
      { season: 2, episode: 3 },
      { season: 2, episode: 4, released: '2099-01-01' },
    ],
    play,
  );
  get('season').value = '1';
  get('episode').value = '1';
  hub.dispatchEvent(new window.Event('watch-tools-open'));
  const [season, episode] = hub.querySelectorAll('select');
  season.value = '2';
  season.onchange();
  expect(episode.options[1].disabled).toBe(true);
  episode.value = '3';
  episode.onchange();
  hub.querySelector('button').click();
  expect(play).toHaveBeenCalledWith(2, 3);
  const editor = hub.querySelectorAll('details')[1];
  editor.open = true;
  editor.ontoggle();
  editor.querySelector('input').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'k' }));
  expect(key('k')).toBe(' ');
  expect(key(' ')).toBe('');
  await window.happyDOM.close();
});
