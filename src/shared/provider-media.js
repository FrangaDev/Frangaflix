// @ts-check
const FRAME = 'https://api.framextv.tech';
const PLAYERS = {
  miner: 'https://www.movy.bz',
  valkyrie: 'https://player.videasy.to',
  barbarian: 'https://player.videasy.to',
};
// CDNs observados de estas familias. Un dominio nuevo conserva sus transportes anteriores.
const HOSTS = new Set(['moon.zenoak.top', 'sun.paleoak.top', 'e2e.majorplay.net']);

/** Destino elegible para firmar el respaldo; nunca admite un servidor arbitrario. */
export function providerMediaTarget(value, provider) {
  const origin = Object.hasOwn(PLAYERS, provider) ? PLAYERS[provider] : '';
  if (!origin || typeof value !== 'string' || value.length > 12000) return null;
  try {
    const wrapped = new URL(value);
    if (
      wrapped.origin !== FRAME ||
      wrapped.pathname !== '/api/proxy' ||
      wrapped.username ||
      wrapped.password
    )
      return null;
    const target = new URL(wrapped.searchParams.get('url') || '');
    if (
      target.protocol !== 'https:' ||
      !HOSTS.has(target.hostname) ||
      target.username ||
      target.password ||
      target.port ||
      target.hash ||
      target.href.length > 4096 ||
      !target.pathname.endsWith('.m3u8')
    )
      return null;
    return { url: target.href, referer: origin + '/', origin };
  } catch {
    return null;
  }
}
