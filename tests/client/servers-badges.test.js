// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { createServers } from '../../src/client/features/player/servers.js';
import { browserFixture } from '../helpers/browser.js';

// Insignias del selector de servidores: estado visible, texto accesible y si se puede usar.
function menu(providers) {
  const { document, window } = browserFixture();
  const chosen = [];
  const servers = createServers(
    {
      sources: { providerInfo: () => providers, providerName: (id) => id },
      player: { selectProvider: async (id) => chosen.push(id) },
    },
    { document, window, innerWidth: 1280, innerHeight: 800 },
  );
  servers.begin({ id: '1', type: 'movie' }, { season: 1, episode: 1 });
  const open = () => {
    document.getElementById('server-toggle').click();
    return Object.fromEntries(
      [...document.querySelectorAll('#server-popup [data-provider-id]')].map((row) => [
        row.dataset.providerId,
        {
          row,
          text: row.querySelector('.server-option-status').textContent,
          state: row.dataset.state,
        },
      ]),
    );
  };
  return { servers, open, chosen, document };
}
const PROVIDERS = [
  { id: 'miner', status: 'available' },
  { id: 'valkyrie', status: 'available' },
  { id: 'giant', status: 'available' },
  { id: 'offline', status: 'unavailable' },
  { id: 'bowler', status: 'available' },
];

describe('insignias de servidores', () => {
  it('BADGE-H01 muestra cada estado con su texto y deja usar los disponibles', async () => {
    const { servers, open, chosen } = menu(PROVIDERS);
    servers.providerState('miner', 'failed');
    servers.providerState('valkyrie', 'loading');
    servers.mount('giant', { quality: '1080p' });
    servers.connected('giant', { quality: '1080p' });
    const rows = open();
    assert.equal(rows.miner.text, 'Sin video · reintentar');
    assert.equal(rows.valkyrie.text, 'Probando…');
    assert.equal(rows.giant.text, 'En uso');
    assert.equal(rows.offline.text, 'No disponible');
    assert.equal(rows.offline.row.disabled, true);
    assert.equal(rows.bowler.text, 'Solo manual');
    assert.match(rows.miner.row.getAttribute('aria-label'), /tocá para reintentar/);
    rows.miner.row.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(chosen, ['miner'], 'un servidor que falló se puede reintentar');
  });

  it('BADGE-S01 una consulta cancelada vuelve a Disponible y no cambia el servidor en uso', () => {
    const { servers, open, document } = menu(PROVIDERS);
    servers.mount('giant', {});
    servers.providerState('miner', 'loading');
    servers.providerState('miner', 'idle');
    const rows = open();
    assert.equal(rows.miner.text, 'Disponible');
    assert.equal(document.querySelector('.server-toggle-label').textContent, 'giant');
  });
});
