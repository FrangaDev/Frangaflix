// @ts-check
import { describe, it, expect } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { createInlineSourceLab } from '../../src/client/features/player/inline-source-lab.js';

describe('prueba de fuentes bajo el reproductor', () => {
  it('cualquier cuenta despliega el panel y prueba una conexión en el reproductor actual', async () => {
    const { window, document, get } = browserFixture();
    const miner = document.createElement('option');
    miner.value = 'miner';
    miner.textContent = 'Miner XIX';
    get('provider-select').append(miner);
    const modes = [],
      queries = [],
      choices = [];
    const state = {
      active: true,
      provider: 'miner',
      selectedIndex: -1,
      connection: '',
      sources: [],
    };
    const player = {
      sourceChoices: () => state,
      async selectProvider(provider) {
        queries.push(provider);
        state.sources = [
          {
            server: 'Miner · Miami',
            quality: '4K',
            type: 'hls',
            connections: ['direct', 'signed'],
          },
        ];
        state.selectedIndex = 0;
        state.connection = 'direct';
        window.dispatchEvent(new window.Event('frangaflix:player-sources'));
        return true;
      },
      chooseSourceConnection(index, kind) {
        choices.push([index, kind]);
        return true;
      },
    };
    createInlineSourceLab(
      { player, sources: { setBrowserQueryMode: (value) => modes.push(value) } },
      { window, document },
    );
    const panel = get('inline-source-lab');
    expect(panel.hidden).toBe(false);
    expect(panel.open).toBe(false);
    panel.querySelector('summary').click();
    expect(panel.open).toBe(true);
    expect(
      get('player-options').compareDocumentPosition(get('inline-source-lab')) &
        window.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      get('inline-source-lab').compareDocumentPosition(get('related-section')) &
        window.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    get('inline-lab-mode').value = 'fallback';
    await get('inline-lab-query').onclick();
    expect(modes).toEqual(['fallback']);
    expect(queries).toEqual(['miner']);
    expect(get('inline-lab-source').options[0].textContent).toContain('Miami · 4K · HLS');
    get('inline-lab-connection').value = 'signed';
    get('inline-lab-play').click();
    expect(choices).toEqual([[0, 'signed']]);
    state.active = false;
    window.dispatchEvent(new window.Event('frangaflix:player-sources'));
    expect(panel.hidden).toBe(true);
  });
});
