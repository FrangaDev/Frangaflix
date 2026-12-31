import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { setupVidy } from '../../src/client/features/catalog/vidy.js';

it('solo monta Vidy por acción manual y limpia la reproducción al cerrar', async () => {
  const { window, document } = browserFixture();
  window.happyDOM.settings.disableIframePageLoading = true;
  const get = (id) => document.getElementById(id);
  const controller = { stop: vi.fn(), episodeNumbers: () => ({ season: 2, episode: 4 }) };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ embed: 'https://www.vidy.st/es/tv/603/2/4?color=DC2626' }),
    )
    .mockResolvedValueOnce(Response.json({ embed: 'https://example.org/' }));
  setupVidy({ document, fetch, AbortController, AbortSignal, URLSearchParams }, controller, {
    selected: { id: 603, type: 'tv' },
  });
  expect(fetch).not.toHaveBeenCalled();
  await get('vidy-open').onclick();
  const frame = get('vidy-screen').firstElementChild;
  expect(frame.src).toBe('https://www.vidy.st/es/tv/603/2/4?color=DC2626');
  expect(frame.getAttribute('sandbox')).not.toContain('allow-popups');
  expect(frame.getAttribute('sandbox')).toContain('allow-forms');
  expect(get('vidy-help').hidden).toBe(false);
  get('vidy-standard').click();
  const replacement = get('vidy-screen').firstElementChild;
  expect(replacement.hasAttribute('sandbox')).toBe(false);
  expect(replacement.src).toBe(frame.src);
  expect(frame.isConnected).toBe(false);
  expect(get('vidy-help').hidden).toBe(true);
  get('vidy-close').click();
  expect(get('vidy-standard').onclick).toBeNull();
  expect(get('vidy-screen').childElementCount).toBe(0);
  await get('vidy-fallback').onclick();
  expect(get('vidy-screen').childElementCount).toBe(0);
  controller.stop();
  await window.happyDOM.close();
});
