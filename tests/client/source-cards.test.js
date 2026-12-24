import { it, expect, vi } from 'vitest';
import { describeSources } from '../../src/client/features/player/source-cards.js';
import { createServers } from '../../src/client/features/player/servers.js';
import { browserFixture } from '../helpers/browser.js';

it('filtra las tarjetas y conserva el índice original al ordenar', () => {
  const { document, window } = browserFixture();
  const provider = 'latinobrid';
  const list = [
    { details: { bytes: 3000, video: 'HEVC' } },
    { details: { bytes: 2000, dual: true } },
    { details: { bytes: 1000, dual: true } },
  ];
  const items = describeSources(
    list,
    provider,
    {
      readSources: () => ({ 3000: { lastFailure: Date.now() } }),
      sourceKey: (_, s) => s.details.bytes,
    },
    { window, Date },
  );
  expect(items[0].failed).toBe(true);
  expect(items[1].recommended).toBe(true);
  const selectSource = vi.fn(() => true);
  const servers = createServers(
    {
      sources: {
        providerInfo: () => [{ id: provider, status: 'available' }],
        providerName: (id) => id,
      },
      player: { selectSource, sourceCards: () => ({ provider, items, selectedIndex: 0 }) },
    },
    { document, window, innerWidth: 1280, innerHeight: 800 },
  );
  servers.begin({ type: 'movie', id: '1' }, { season: 1, episode: 1 });
  servers.connected(provider, list[0]);
  const q = (s) => document.querySelector(s);
  q('#server-toggle').click();
  expect(document.querySelectorAll('.sc-item')).toHaveLength(3);
  q('.sc-filters-button').click();
  const lang = q('.sc-filters select[aria-label="Idioma"]');
  lang.value = 'Dual';
  lang.onchange();
  expect(document.querySelectorAll('.sc-item')).toHaveLength(2);
  const sort = q('.sc-sort');
  sort.value = 'asc';
  sort.onchange();
  q('.sc-item').click();
  expect(selectSource).toHaveBeenCalledWith(2);
});
