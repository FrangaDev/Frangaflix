import { describe, it, expect, vi } from 'vitest';
import { probeMediaXHR } from '../../src/client/features/source-lab/xhr-probe.js';

function fixture(length = '4096') {
  let request;
  class XHR {
    constructor() {
      request = this;
    }
    open = vi.fn();
    setRequestHeader = vi.fn();
    send = vi.fn();
    abort = vi.fn(() => this.onabort?.());
    getResponseHeader = () => length;
    headers() {
      this.readyState = 2;
      this.status = 206;
      this.onreadystatechange?.();
    }
  }
  const controller = new AbortController();
  const pending = probeMediaXHR('https://cdn.test/private?token=secret', controller.signal, {
    XMLHttpRequest: XHR,
    URL,
    location: new URL('https://frangaflix.test/'),
  });
  return { request, controller, pending };
}

describe('comparación manual acotada con XHR', () => {
  it('recibe el prefijo MKV sin serializar enlaces ni bytes', async () => {
    const { request, pending } = fixture();
    request.headers();
    request.response = new Uint8Array([26, 69, 223, 163]).buffer;
    request.onprogress({ loaded: 4 });
    request.onload();
    const result = await pending;
    expect(result).toEqual({
      resultado: 'cargado',
      http: 206,
      bytesInspeccionados: 4,
      progresoBytes: 4,
      formato: 'mkv',
    });
    expect(request.setRequestHeader).toHaveBeenCalledWith('Range', 'bytes=0-4095');
    expect(request.withCredentials).toBe(false);
    expect(request.timeout).toBe(6000);
    expect(JSON.stringify(result)).not.toMatch(/private|token|secret|https/);
    expect(request.onload).toBeNull();
  });
  it.each(['', '4097', '689852085'])(
    'aborta al recibir longitud %s sin leer el cuerpo',
    async (length) => {
      const { request, pending } = fixture(length);
      Object.defineProperty(request, 'response', {
        get() {
          throw Error('No leer cuerpos sin límite');
        },
      });
      request.headers();
      expect(await pending).toMatchObject({ resultado: 'limite', bytesInspeccionados: 0 });
      expect(request.abort).toHaveBeenCalledOnce();
    },
  );
  it('cancela si el progreso supera el límite anunciado', async () => {
    const { request, pending } = fixture();
    request.headers();
    request.onprogress({ loaded: 5000 });
    expect(await pending).toMatchObject({
      resultado: 'limite',
      bytesInspeccionados: 0,
      progresoBytes: 5000,
    });
    expect(request.abort).toHaveBeenCalledOnce();
  });
  it('propaga Detener y limpia los manejadores', async () => {
    const { request, controller, pending } = fixture();
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await rejected;
    expect(request.abort).toHaveBeenCalledOnce();
    expect(request.onreadystatechange).toBeNull();
  });
  it('informa el plazo agotado sin copiar mensajes externos', async () => {
    const { request, pending } = fixture();
    request.ontimeout();
    expect(await pending).toMatchObject({ resultado: 'timeout', bytesInspeccionados: 0 });
  });
});
