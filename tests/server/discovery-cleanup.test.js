// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { readDiscoveryText } from '../../src/shared/discovery-catalog.js';

function responseFor(status, headers = {}, failCancel = false) {
  const cancel = vi.fn(() => {
    if (failCancel) throw Error('Cierre fallido');
  });
  const response = new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('Respuesta del proveedor'));
      },
      cancel,
    }),
    { status, headers },
  );
  return { response, cancel };
}
describe('cierre de respuestas rechazadas del catálogo', () => {
  it.each([
    [503, {}, 'DISCOVERY_UPSTREAM_HTTP'],
    [200, { 'content-length': '2000001' }, 'DISCOVERY_RESPONSE_SIZE'],
  ])(
    'cierra el cuerpo sin consumirlo al rechazar HTTP %i y conserva el diagnóstico',
    async (status, headers, code) => {
      const { response, cancel } = responseFor(status, headers);
      await expect(readDiscoveryText(response)).rejects.toMatchObject({ code });
      expect(cancel).toHaveBeenCalledTimes(1);
    },
  );
  it('conserva el error HTTP aunque falle la cancelación del cuerpo', async () => {
    const { response, cancel } = responseFor(403, {}, true);
    await expect(readDiscoveryText(response)).rejects.toMatchObject({
      code: 'DISCOVERY_UPSTREAM_HTTP',
      upstreamStatus: 403,
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
