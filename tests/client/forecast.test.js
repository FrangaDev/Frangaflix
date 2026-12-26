import { it, expect } from 'vitest';
import { forecast, stability, unusualUsage } from '../../src/client/features/account/forecast.js';
it('excluye el día parcial y estima bloques solo para TorBox con una muestra suficiente', () => {
  const rows = [1, 2, 3, 4, 5, 10, 11].map((day) => ({
    day,
    provider: day === 3 ? 'royal' : 'aiostreams',
    seconds: 60,
    bytes: 2097152,
  }));
  expect(forecast(rows, 13)).toBeNull();
  expect(forecast(rows, 10)).toEqual({ reports: 6, blocks: 2, bytes: 6291456 });
});
it('avisa al duplicar el promedio con tres días de actividad y al menos un GB', () => {
  const user = { username: 'cuenta', today: 1e9, baseline: 1.5e9, activeDays: 3 };
  expect(unusualUsage([user])).toHaveLength(1);
  expect(
    unusualUsage([
      { ...user, activeDays: 2 },
      { ...user, today: 9e8 },
      { ...user, baseline: 1.6e9 },
    ]),
  ).toHaveLength(0);
});
it('no atribuye estabilidad con muestras de menos de una hora', () => {
  expect(stability({ seconds: 0, failures: 4 })).toContain('muestra');
  expect(stability({ seconds: 7200, failures: 1 })).toBe('0.50 errores/h');
});
