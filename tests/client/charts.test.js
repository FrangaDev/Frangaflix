import { expect, it } from 'vitest';
import { groups } from '../../src/client/features/account/charts.js';
it('agrupa días, semanas desde el lunes y meses entre años', () => {
  const day = Date.UTC(2026, 0, 5) / 86400000;
  const values = [0, 1, 5].map((d) => ({ day: day - d, seconds: 60 }));
  expect(groups(values, day, 0).at(-1).seconds).toBe(60);
  expect(groups(values, day, 1).at(-2).seconds).toBe(120);
  expect(groups(values, day, 2).at(-1).seconds).toBe(120);
});
