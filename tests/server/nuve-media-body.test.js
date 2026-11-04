// @ts-check
import { describe, expect, it, vi } from 'vitest';
import { nuveMediaBody } from '../../src/server/lib/nuve-media-body.js';

function remote(chunks, length, status = 206) {
  let index = 0;
  const cancel = vi.fn();
  const pull = vi.fn((controller) => {
    if (index === chunks.length) controller.close();
    else controller.enqueue(chunks[index++]);
  });
  const headers = {
    'Content-Type': 'application/octet-stream',
    ...(length === null ? {} : { 'Content-Length': String(length) }),
    ...(status === 206 ? { 'Content-Range': `bytes 0-${length - 1}/689852085` } : {}),
  };
  const response = new Response(new ReadableStream({ pull, cancel }, { highWaterMark: 0 }), {
    status,
    headers,
  });
  return { response, pull, cancel, headers: new Headers(headers) };
}

describe('entrega binaria explícita de Nuve+', () => {
  it('devuelve un rango pequeño con sus bytes reales y corta la lectura al completarlo', async () => {
    const parts = [new Uint8Array([0x1a, 0x45]), new Uint8Array([0xdf, 0xa3])];
    const fixture = remote(parts, 4);
    const result = await nuveMediaBody(fixture.response, fixture.headers);
    expect(result.status).toBe(206);
    expect(result.headers.get('Content-Length')).toBe('4');
    expect(result.headers.get('X-Frangaflix-Media')).toBe('nuve-bytes-v1');
    expect(result.headers.get('X-Frangaflix-Bytes-Read')).toBe('4');
    expect(result.headers.get('Content-Range')).toBe('bytes 0-3/689852085');
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(
      new Uint8Array(parts.flatMap((part) => Array.from(part))),
    );
    expect(fixture.pull).toHaveBeenCalledTimes(2);
    expect(fixture.cancel).toHaveBeenCalledOnce();
  });

  it('inicia un archivo grande con un bloque y cancela el origen si el cliente deja de leer', async () => {
    const fixture = remote([new Uint8Array(4096), new Uint8Array(4096)], 689852085);
    const result = await nuveMediaBody(fixture.response, fixture.headers);
    expect(fixture.pull).toHaveBeenCalledTimes(1);
    expect(result.headers.get('X-Frangaflix-Bytes-Read')).toBe('4096');
    const reader = result.body.getReader();
    expect((await reader.read()).value.byteLength).toBe(4096);
    expect(fixture.pull).toHaveBeenCalledTimes(1);
    await reader.cancel('prueba terminada');
    expect(fixture.cancel).toHaveBeenCalledWith('prueba terminada');
  });

  it('transmite un rango grande en orden sin acumularlo antes de responder', async () => {
    const a = new Uint8Array(65536).fill(1),
      b = new Uint8Array(4096).fill(2);
    const fixture = remote([a, b], a.length + b.length);
    const result = await nuveMediaBody(fixture.response, fixture.headers);
    expect(fixture.pull).toHaveBeenCalledTimes(1);
    const bytes = new Uint8Array(await result.arrayBuffer());
    expect(bytes).toEqual(new Uint8Array([...a, ...b]));
    expect(fixture.cancel).toHaveBeenCalledOnce();
  });

  it('transmite respuestas sin longitud conocida sin inventar una longitud', async () => {
    const fixture = remote([new Uint8Array([1, 2]), new Uint8Array([3])], null, 200);
    const result = await nuveMediaBody(fixture.response, fixture.headers);
    expect(result.headers.has('Content-Length')).toBe(false);
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it.each([
    { chunks: [], length: 4096 },
    { chunks: [new Uint8Array(2)], length: 4 },
    { chunks: [new Uint8Array(5)], length: 4 },
  ])('rechaza un rango pequeño vacío, truncado o excedido: $length', async ({ chunks, length }) => {
    const fixture = remote(chunks, length);
    await expect(nuveMediaBody(fixture.response, fixture.headers)).rejects.toThrow();
  });

  it('propaga un corte del origen durante un rango grande', async () => {
    const fixture = remote([new Uint8Array(4096)], 100000);
    const result = await nuveMediaBody(fixture.response, fixture.headers);
    await expect(result.arrayBuffer()).rejects.toThrow('incompleta');
  });

  it('no anuncia un 206 con longitud incompatible con su rango', async () => {
    const fixture = remote([new Uint8Array(4)], 4);
    fixture.response.headers.set('Content-Range', 'bytes 0-7/100');
    await expect(nuveMediaBody(fixture.response, fixture.headers)).rejects.toThrow('Longitud');
    expect(fixture.pull).not.toHaveBeenCalled();
    expect(fixture.cancel).toHaveBeenCalledOnce();
  });

  it('conserva el passthrough comprimido sin confundir longitud comprimida con bytes decodificados', async () => {
    const fixture = remote([new Uint8Array([1, 2, 3])], 3);
    fixture.response.headers.set('Content-Encoding', 'gzip');
    fixture.headers.set('Content-Encoding', 'gzip');
    const result = await nuveMediaBody(fixture.response, fixture.headers);
    expect(fixture.pull).not.toHaveBeenCalled();
    expect(result.headers.get('Content-Encoding')).toBe('gzip');
    expect((await result.arrayBuffer()).byteLength).toBe(3);
  });
});
