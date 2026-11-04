// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { loadLabProviders } from '../../src/client/laboratorio/providers.js';
import { createSources } from '../../src/client/features/player/sources.js';

describe('catálogo del laboratorio', () => {
  it('carga Nuve+ configurado en ambas instancias y nunca conoce el secreto', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        providers: [
          { id: 'nuve', name: 'Nuve+', category: 'movie_tv', status: 'available' },
          { id: 'movy', name: 'Movy', category: 'movie_tv', status: 'available' },
        ],
      }),
    );
    const resolvers = [createSources({}), createSources({})];
    expect(await loadLabProviders(resolvers, { fetch })).toBe(true);
    for (const resolver of resolvers) expect(resolver.providerList()).toContain('nuve');
    expect(fetch.mock.calls[0][0]).toBe('/api/frame/api/providers');
  });
  it('conserva los proveedores iniciales ante rechazo de sesión', async () => {
    const sources = createSources({});
    const before = sources.providerList();
    expect(
      await loadLabProviders([sources], { fetch: async () => new Response(null, { status: 401 }) }),
    ).toBe(false);
    expect(sources.providerList()).toEqual(before);
  });
});
