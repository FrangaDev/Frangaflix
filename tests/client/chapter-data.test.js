import { it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import {
  createChapterLookup,
  skipAt,
  snapshotMarks,
} from '../../src/client/features/player/chapters.js';
it('Dexter muestra los tres saltos sin conexión a la API y reutiliza la descarga', async () => {
  const calls = [];
  const lookup = createChapterLookup({
    Date,
    fetch: async (path) => {
      calls.push(path);
      return new Response(await readFile('public' + path));
    },
  });
  const signal = new AbortController().signal;
  const marks = await lookup('tt0773262', 1, 2, signal);
  for (const [time, end, label] of [
    [1, 125, 'resumen'],
    [126, 228, 'intro'],
    [3232, 3285, 'créditos'],
  ]) {
    expect(skipAt({}, marks, time, 3285)).toEqual({ label: 'Saltar ' + label, end });
    expect(skipAt({}, marks, end, 3285)).toBeUndefined();
  }
  expect((await lookup('tt0773262', 1, 3, signal)).intro.start).toBe(110);
  expect(calls).toHaveLength(1);
});
it('no salta material poscréditos', () => {
  expect(snapshotMarks([null, null, [15000, 50000], [30000, 40000]]).credits.end).toBe(30);
});
