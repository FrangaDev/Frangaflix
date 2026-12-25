import { it, expect, vi } from 'vitest';
import { lazyPlayer } from '../../src/client/features/player/lazy.js';
import { balancedBuffer } from '../../src/client/features/player/index.js';
import { createSearchMatch } from '../../src/client/features/catalog/search-match.js';
it('carga una vez y descarta títulos cerrados durante la importación', async () => {
  const play = vi.fn();
  const load = vi.fn(async () => ({ play }));
  const player = lazyPlayer(load, vi.fn());
  expect(load).not.toHaveBeenCalled();
  const a = player.play('a');
  player.stop();
  const b = player.play('b');
  await Promise.all([a, b]);
  expect(play.mock.calls).toEqual([['b']]);
  expect(load).toHaveBeenCalledTimes(1);
});
it('ajusta el perfil equilibrado sin exigir la API de conexión', () => {
  expect(balancedBuffer({})).toEqual({});
  expect(balancedBuffer({ deviceMemory: 2 }).maxBufferSize).toBe(48e6);
  expect(balancedBuffer({ connection: { downlink: 3 } }).maxBufferLength).toBeGreaterThan(
    balancedBuffer({ connection: { downlink: 10 } }).maxBufferLength,
  );
});
it('filtra por año en búsquedas locales', () => {
  const items = [1984, 2021].map((year) => ({ type: 'movie', id: year, title: 'Duna', year }));
  expect(createSearchMatch().rank('Duna (2021)', items)).toEqual([items[1]]);
});
