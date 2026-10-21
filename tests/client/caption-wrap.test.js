// @ts-check
import { describe, expect, it } from 'vitest';
import {
  captionLineLimit,
  wrapCaptionText,
} from '../../src/client/features/player/caption-wrap.js';

describe('líneas de subtítulos', () => {
  it('continúa un diálogo largo en líneas nuevas y conserva las marcas de formato', () => {
    expect(wrapCaptionText('Rick explica algo muy largo en una sola fila sin cortes', 21)).toBe(
      'Rick explica algo muy\nlargo en una sola\nfila sin cortes',
    );
    expect(wrapCaptionText('<i>Un diálogo bastante largo que continúa</i>', 21)).toBe(
      '<i>Un diálogo bastante\nlargo que continúa</i>',
    );
    expect(wrapCaptionText('Primera línea\nSegunda\u00a0línea', 21)).toBe(
      'Primera línea\nSegunda línea',
    );
  });

  it('reduce la longitud por línea en pantallas estrechas o con letra grande', () => {
    expect(captionLineLimit(320, 26)).toBeLessThan(captionLineLimit(960, 26));
    expect(captionLineLimit(320, 64)).toBeLessThan(captionLineLimit(320, 26));
  });
});
