import { it, expect, vi } from 'vitest';
import { libraryState, progressBar } from '../../src/client/features/catalog/library-view.js';
import { createSeekPreview } from '../../src/client/features/player/seek-preview.js';
import { createSettings } from '../../src/client/features/player/settings.js';
import { browserFixture } from '../helpers/browser.js';

it('evita dar por terminada una serie al ver un único episodio', () => {
  const show = { type: 'tv' },
    store = { watched: { 'tv:1:1:1': {} }, playbackHistory: { 'tv:1': { completed: true } } };
  const episodes = [
    { season: 1, episode: 1 },
    { season: 1, episode: 2 },
  ];
  expect(libraryState(show, store, 'tv:1', episodes)).toBe('watching');
  store.watched['tv:1:1:2'] = {};
  expect(libraryState(show, store, 'tv:1', episodes)).toBe('finished');
  expect(libraryState({ type: 'movie' }, store, 'movie:2')).toBe('pending');
});

it('solo muestra progreso parcial y evita duplicarlo en el siguiente episodio', () => {
  const { document } = browserFixture();
  const root = document.createElement('div');
  progressBar(root, { time: 1, duration: 4, upNext: true });
  progressBar(root, { time: 2, duration: 4 });
  expect(root.children.length).toBe(1);
  expect(root.firstChild.value).toBe(2);
});
it('las miniaturas reutilizan cuadros cercanos sin mover el video', () => {
  const { document } = browserFixture();
  const output = document.createElement('output');
  const canvas = document.createElement('canvas');
  canvas.getContext = () => ({ drawImage: vi.fn() });
  const create = vi.spyOn(document, 'createElement').mockReturnValueOnce(canvas);
  const video = { readyState: 3, currentTime: 21, videoWidth: 1080, videoHeight: 600 };
  const preview = createSeekPreview(video, output, String);
  preview.sample();
  create.mockRestore();
  preview.show(0.22, 100);
  expect(output.firstChild).toBe(canvas);
  preview.show(0.8, 100);
  expect(output.textContent).toBe('80');
  expect(output.querySelector('canvas')).toBeNull();
  expect(video.currentTime).toBe(21);
});
it('los botones de audio cambian la pista mediante el selector existente', () => {
  const { document, window, get } = browserFixture();
  const audio = get('audio-select');
  audio.innerHTML = '<option value="a">Latino</option><option value="b">Inglés</option>';
  const changed = vi.fn();
  audio.onchange = changed;
  const settings = createSettings({}, { document, window });
  settings.showPane('audio');
  document.querySelectorAll('[data-settings-pane="audio"] .track-choices button')[1].click();
  expect(audio.value).toBe('b');
  expect(changed).toHaveBeenCalledOnce();
});
it('recupera el cuadro anterior al cruzar el límite entre intervalos', () => {
  const { document } = browserFixture();
  const output = document.createElement('output');
  const canvas = document.createElement('canvas');
  canvas.getContext = () => ({ drawImage: vi.fn() });
  const create = vi.spyOn(document, 'createElement').mockReturnValueOnce(canvas);
  const video = { readyState: 3, currentTime: 19, videoWidth: 720, videoHeight: 480 };
  const preview = createSeekPreview(video, output, String);
  preview.sample();
  create.mockRestore();
  preview.show(0.21, 100);
  expect(output.firstChild).toBe(canvas);
});

it('comparte consultas simultáneas de películas aunque se cierre una ficha', async () => {
  const { createMetadata } = await import('../../src/client/features/catalog/metadata.js');
  const fetch = vi.fn(async () => ({
    ok: true,
    json: async () => ({ meta: { name: 'Ejemplo' } }),
  }));
  const api = createMetadata({}, { fetch, AbortController, AbortSignal });
  const controller = new AbortController();
  const a = api.byIMDb('tt123', 'movie', controller.signal);
  const b = api.byIMDb('tt123', 'movie', new AbortController().signal);
  await Promise.resolve();
  controller.abort();
  await expect(a).rejects.toMatchObject({ name: 'AbortError' });
  expect((await b).name).toBe('Ejemplo');
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('conserva las ocho teclas anteriores aunque N y P ya estuvieran elegidas', async () => {
  const { mountWatchTools } = await import('../../src/client/features/catalog/watch-tools.js');
  const { document } = browserFixture();
  const hub = document.createElement('div');
  hub.className = 'settings-hub';
  document.body.append(hub);
  const keys = ['n', 'ArrowLeft', 'ArrowRight', 'p', 'c', 'm', '[', ']'];
  const action = mountWatchTools(document, { get: () => keys });
  expect(action('n')).toBe(' ');
  expect(action('p')).toBe('f');
  expect(action('a')).toBe('n');
  expect(action('b')).toBe('p');
  expect(keys).toHaveLength(8);
});
it('compara períodos sin solaparlos y exporta texto seguro para planillas', async () => {
  const { compare, csv } = await import('../../src/client/features/account/insights.js');
  expect(
    compare(
      [100, 94, 93, 87, 86].map((day) => ({ day, bytes: 1 })),
      100,
      7,
    ),
  ).toEqual([2, 2]);
  expect(csv([{ username: '=1+2', provider: 'uno' }])).toContain("'=1+2");
});
