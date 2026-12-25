import { expect, it, vi } from 'vitest';
import { consumptionAlerts } from '../../src/client/features/account/dashboard.js';
import { createApi } from '../../src/client/core/api.js';
it('alerta al llegar al 80 por ciento solo para cuentas con límite', () => {
  const rows = [0, 7.99, 8, 10].map((n, i) => ({
    username: 'user' + i,
    monthly: i ? 10 : 0,
    used: n * 1e9,
  }));
  const alerts = consumptionAlerts(rows);
  expect(alerts).toHaveLength(2);
  expect(alerts[0]).toContain('user2');
  expect(alerts[1]).toContain('Límite alcanzado');
});
it('comparte catálogo público y excluye errores y contenido privado', async () => {
  const fetch = vi.fn(async () => Response.json({ rails: {} }));
  const api = createApi({ fetch, AbortSignal });
  await Promise.all([api('/api/home'), api('/api/home')]);
  await api('/api/home');
  expect(fetch).toHaveBeenCalledTimes(1);
  fetch.mockResolvedValueOnce(Response.json({}, { status: 503 }));
  await expect(api('/api/discovery')).rejects.toThrow();
  await api('/api/discovery');
  await api('/catalog');
  await api('/catalog');
  expect(fetch).toHaveBeenCalledTimes(5);
});
