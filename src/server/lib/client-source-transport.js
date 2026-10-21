// @ts-check
import { providerMediaTarget } from '../../shared/provider-media.js';
import { passSigner } from './media-pass.js';
import { extractionText } from './extracted-sources.js';
const LIMIT = 65536;
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Firma sólo lotes de HLS conocidos del respaldo del navegador; no consulta video. */
export async function attachSourceTransport(request) {
  if (request.method !== 'POST') return json({ success: false, error: 'Método no permitido' }, 405);
  if (new URL(request.url).search)
    return json({ success: false, error: 'Consulta no válida' }, 400);
  if (request.headers.get('Origin') !== new URL(request.url).origin)
    return json({ success: false, error: 'Origen no permitido' }, 403);
  const signer = await passSigner(request);
  if (!signer) return json({ success: false, error: 'La firma requiere sesión' }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || ''))
    return json({ success: false, error: 'Se requiere JSON' }, 415);
  let text;
  try {
    text = await extractionText(request, LIMIT);
  } catch {
    return json({ success: false, error: 'Lote demasiado grande' }, 413);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return json({ success: false, error: 'Lote no válido' }, 400);
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Object.keys(data).some((key) => !['provider', 'sources'].includes(key)) ||
    !['movy', 'miner', 'valkyrie', 'barbarian'].includes(data.provider) ||
    !Array.isArray(data.sources) ||
    data.sources.length > 32 ||
    data.sources.some(
      (item) =>
        !item ||
        typeof item !== 'object' ||
        Object.keys(item).some((key) => key !== 'url') ||
        typeof item.url !== 'string' ||
        item.url.length > 12000,
    )
  )
    return json({ success: false, error: 'Lote no válido' }, 400);
  if (request.signal.aborted) throw request.signal.reason;
  const sources = [];
  for (const source of data.sources) {
    const target = providerMediaTarget(source.url, data.provider);
    if (target)
      sources.push({
        url: source.url,
        directUrl: target.url,
        signedUrl: await signer.sign(target.url, target),
      });
  }
  return json({ success: true, sources });
}
