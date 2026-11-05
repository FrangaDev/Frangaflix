// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { onRequest } from '../../functions/nuve-wire-probe.js';

describe('prueba temporal y sintética de entrega HTTP', () => {
  it.each(['plain', 'partial', 'relay', 'identity', 'mkv'])(
    'entrega los 4096 bytes sin contactar a un proveedor: %s',
    async (variant) => {
      const remote = vi.fn();
      vi.stubGlobal('fetch', remote);
      const response = await onRequest({
        request: new Request('https://frangaflix.test/nuve-wire-probe?variant=' + variant),
      });
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect(bytes.length).toBe(4096);
      expect([...bytes.subarray(0, 4)]).toEqual([26, 69, 223, 163]);
      expect(response.status).toBe(variant === 'plain' ? 200 : 206);
      expect(remote).not.toHaveBeenCalled();
    },
  );
  it('rechaza una variante o método ajenos sin aceptar destinos', async () => {
    for (const [query, method, status] of [
      ['?variant=https://private.example.com', 'GET', 400],
      ['', 'POST', 405],
    ]) {
      const response = await onRequest({
        request: new Request('https://frangaflix.test/nuve-wire-probe' + query, { method }),
      });
      expect(response.status).toBe(status);
    }
  });
});
