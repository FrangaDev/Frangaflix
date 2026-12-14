// @ts-check
import { createProviderExtractors } from '../../shared/provider-extractors.js';

const MAX_RESPONSE_BYTES = 2_000_000;
const SUPPORTED = new Set(['miner', 'valkyrie', 'barbarian']);

export class ExtractionResponseTooLarge extends Error {
  constructor() {
    super('Respuesta de extracción demasiado grande');
  }
}

/** Lee una respuesta de extracción sin aceptar tamaños ilimitados. */
export async function extractionText(response, maximum = MAX_RESPONSE_BYTES) {
  if (Number(response.headers.get('Content-Length')) > maximum) {
    await response.body?.cancel();
    throw new ExtractionResponseTooLarge();
  }
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0,
    text = '';
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maximum) throw new ExtractionResponseTooLarge();
      text += decoder.decode(part.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel();
  }
}

/**
 * Extrae únicamente proveedores conocidos desde Pages, nunca una URL del cliente.
 * @param {URLSearchParams} params Parámetros de título validados.
 * @param {AbortSignal} parent Señal del request.
 * @returns {Promise<any>} Fuentes del proveedor o null si no aplica.
 */
export async function recoverExtractedSources(params, parent) {
  const provider = params.get('provider');
  if (!SUPPORTED.has(provider)) return null;
  const id = params.get('id'),
    type = params.get('type');
  const season = params.get('season') || '1',
    episode = params.get('episode') || '1';
  if (
    !/^\d{1,12}$/.test(id || '') ||
    !['movie', 'tv'].includes(type) ||
    (type === 'tv' && ![season, episode].every((value) => /^[1-9]\d{0,3}$/.test(value)))
  )
    return null;
  const signal = AbortSignal.any([parent, AbortSignal.timeout(18000)]);
  const fetchExtraction = async (value, options = {}) => {
    const target = new URL(value);
    const allowed =
      target.origin === 'https://api.wecollege.net'
        ? /^\/(?:seed|(?:miami|boise|atlanta|dallas|phoenix)\/sources)$/.test(target.pathname)
        : target.origin === 'https://enc-dec.app' && target.pathname === '/api/dec-videasy';
    if (!allowed || target.username || target.password)
      throw Error('Ruta de extracción no permitida');
    const response = await fetch(target, {
      ...options,
      redirect: 'manual',
      signal,
      headers: {
        ...options.headers,
        Origin: 'https://framextv.xyz',
        Referer: 'https://framextv.xyz/',
      },
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error('Extracción no disponible');
    }
    const text = await extractionText(response);
    return new Response(text, {
      status: 200,
      headers: { 'Content-Type': response.headers.get('Content-Type') || 'application/json' },
    });
  };
  const extractor = createProviderExtractors({
    fetch: fetchExtraction,
    URL,
    URLSearchParams,
    AbortSignal,
    Date,
    setTimeout,
    clearTimeout,
    crypto,
    TextDecoder,
    TextEncoder,
    atob,
    btoa,
  });
  const result = await extractor.resolve(
    provider,
    {
      id,
      type,
      title: (params.get('title') || '').slice(0, 300),
      year: (params.get('year') || '').slice(0, 10),
    },
    { season, episode },
    signal,
  );
  // La respuesta HTTP reúne las ciudades bajo el mismo techo de 18 s; no serializa promesas.
  const extra = await result.additional;
  if (parent.aborted) throw parent.reason;
  const unique = (items) => [...new Map(items.map((item) => [item.url, item])).values()];
  return {
    ...result,
    additional: undefined,
    sources: unique([...result.sources, ...extra.flatMap((item) => item.sources || [])]),
    subtitles: unique([...result.subtitles, ...extra.flatMap((item) => item.subtitles || [])]),
  };
}
