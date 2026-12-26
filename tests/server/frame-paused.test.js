import { it, expect, vi } from 'vitest';
import { frameRoute } from '../../src/server/routes/frame.js';
it('omite el inventario de FrameXTV y rechaza consultas guardadas sin contactar al proveedor', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('sin red'));
  try {
    const read = (path) => frameRoute(new Request('https://frangaflix.test/api/frame/' + path));
    const data = await (await read('api/providers')).json();
    expect(data.providers.map((p) => p.id)).toEqual(['movy']);
    for (const path of ['stream', 'api/stream']) {
      const response = await read(path + '?id=1&type=movie&provider=giant');
      expect(response.status).toBe(404);
      expect((await response.json()).code).toBe('FRAME_PROVIDER_PAUSED');
    }
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
