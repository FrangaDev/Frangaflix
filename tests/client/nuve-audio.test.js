// @ts-check
import { describe, expect, it, vi } from 'vitest';
import {
  torBoxBufferTarget,
  createNuveAudio,
  nuveOutputFormats,
} from '../../src/client/features/player/nuve-audio.js';

describe('formatos de salida de Nuve+', () => {
  it('consulta hvc1, el identificador HEVC que escribe el muxer MP4, y ofrece AAC cuando Opus no se admite', () => {
    const mime = 'video/mp4; codecs="hvc1.1.6.L93.B0,mp4a.40.2"';
    const supported = vi.fn((value) => value === mime);
    const options = nuveOutputFormats('hevc', 'hev1.1.6.L93.B0', 'eac3', 'ec-3', supported);

    expect(supported.mock.calls.flat().every((type) => !type.includes('hev1'))).toBe(true);
    expect(options.filter((option) => option.supported)).toMatchObject([
      { name: 'mp4', mime, encodeAudio: 'aac' },
    ]);
  });

  it('mantiene disponible una pista AAC original que el navegador admite en MP4', () => {
    const mime = 'video/mp4; codecs="avc1.64001f,mp4a.40.2"';
    const options = nuveOutputFormats(
      'avc',
      'avc1.64001f',
      'aac',
      'mp4a.40.2',
      (value) => value === mime,
    );

    expect(options.filter((option) => option.supported)).toContainEqual(
      expect.objectContaining({ name: 'mp4', mime, encodeAudio: null }),
    );
  });
});

it('informa como fallo de lectura el error al obtener el tamaño del archivo', async () => {
  const size = vi.fn().mockRejectedValue(new Error('No se pudo leer el primer rango'));
  const read = vi.fn();
  const audio = createNuveAudio({ size, read });
  const onFailure = vi.fn();

  try {
    await audio.play(document.createElement('video'), 2504, new AbortController().signal, {
      onFailure,
    });

    expect(size).toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(onFailure).toHaveBeenCalledWith({ etapa: 'lectura' });
  } finally {
    audio.dispose();
  }
});

it('adapta la reserva al caudal y la velocidad sin superar 32 s', () => {
  expect(torBoxBufferTarget(0, 100)).toBe(24);
  expect(torBoxBufferTarget(300, 100)).toBe(24);
  expect(torBoxBufferTarget(150, 100)).toBe(28);
  expect(torBoxBufferTarget(150, 100, 2)).toBe(32);
});
