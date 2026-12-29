import { discoveryTitles, DiscoveryError } from '../../shared/discovery-catalog.js';

const providers = {
  netflix: 8,
  primevideo: 119,
  hbomax: 1899,
  disney: 337,
  appletv: 350,
  paramount: 531,
  hulu: 15,
};
const base = 'https://db.wecollege.net/3/';

// Los derechos territoriales se verifican por título. Alquiler y compra no son suscripciones.
export async function exclusiveCatalog(platform, read, signal) {
  const region = platform === 'hulu' ? 'US' : 'AR';
  const provider = providers[platform];
  const json = async (path) => JSON.parse(await read(base + path, 'application/json'));
  const lists = await Promise.allSettled(
    ['movie', 'tv', 'tv', 'movie'].map(async (type, index) => {
      const query = new URLSearchParams({
        language: 'es-ES',
        watch_region: region,
        with_watch_providers: String(provider),
        with_watch_monetization_types: 'flatrate',
        sort_by: 'popularity.desc',
      });
      if (index >= 2) {
        query.set('with_genres', '16');
        query.set('with_original_language', 'ja');
      }
      const data = await json('discover/' + type + '?' + query);
      if (!Array.isArray(data.results)) throw new DiscoveryError('DISCOVERY_FORMAT');
      return discoveryTitles(data.results, type).filter((item) => item.type === type);
    }),
  );
  if (lists.every((r) => r.status === 'rejected')) throw lists[0].reason;
  const groups = lists.map((r) => (r.status === 'fulfilled' ? r.value : []));
  const candidates = new Map();
  // Alternar formatos sin repetir un anime incluido también en la lista general.
  for (let i = 0; i < Math.max(...groups.map((g) => g.length)); i++) {
    for (const group of groups) {
      const item = group[i];
      if (item) candidates.set(item.type + ':' + item.id, item);
    }
  }
  const titles = [...candidates.values()].slice(0, 24);
  const verified = new Set();
  let next = 0,
    failures = 0;
  async function worker() {
    while (next < titles.length && !signal.aborted) {
      const item = titles[next++];
      try {
        const data = await json(item.type + '/' + item.id + '/watch/providers');
        if (!data.results || typeof data.results !== 'object')
          throw new DiscoveryError('DISCOVERY_FORMAT');
        const offers = data.results[region];
        const plans = offers?.flatrate;
        if (
          Array.isArray(plans) &&
          plans.length &&
          plans.every((p) => p.provider_id === provider) &&
          (offers.ads || []).every((p) => p.provider_id === provider) &&
          (offers.free || []).every((p) => p.provider_id === provider)
        )
          verified.add(item);
      } catch {
        failures++;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (!verified.size && (failures || signal.aborted || lists.some((r) => r.status === 'rejected')))
    throw new DiscoveryError('DISCOVERY_NETWORK');
  return { platform, region, results: titles.filter((item) => verified.has(item)) };
}
