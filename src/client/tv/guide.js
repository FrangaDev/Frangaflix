export const hour = 3600000;
export function timestamp(value) {
  const match = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?(?:\s*([+-])(\d\d)(\d\d)|\s*UTC)?$/.exec(
    value?.trim(),
  );
  if (!match) return NaN;
  const [, y, m, d, h, min, s = 0, sign, oh = 0, om = 0] = match;
  return Date.UTC(+y, m - 1, +d, +h, +min, +s) - (sign === '-' ? -1 : 1) * (+oh * 60 + +om) * 60000;
}
export function xmlGuide(text, channels, now = Date.now()) {
  if (/<!ENTITY/i.test(text)) throw Error('La guía contiene entidades no admitidas.');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.documentElement.nodeName !== 'tv' || doc.querySelector('parsererror'))
    throw Error('El archivo no es una guía XMLTV válida.');
  const ids = new Set(channels.map((item) => item.guide || item.name));
  const aliases = new Map();
  for (const channel of doc.querySelectorAll('channel')) {
    const name = channel.querySelector('display-name')?.textContent.trim();
    if (ids.has(name)) aliases.set(channel.getAttribute('id'), name);
  }
  const rows = [];
  for (const p of doc.querySelectorAll('programme')) {
    const id = p.getAttribute('channel'),
      key = ids.has(id) ? id : aliases.get(id);
    if (!key) continue;
    const start = timestamp(p.getAttribute('start')),
      end = timestamp(p.getAttribute('stop'));
    if (!(end > now - hour * 2 && start < now + 24 * hour && end > start)) continue;
    const title = p.querySelector('title')?.textContent.trim().slice(0, 130);
    if (title)
      rows.push([
        key,
        start,
        end,
        title,
        p.querySelector('desc')?.textContent.trim().slice(0, 240) || '',
      ]);
  }
  return rows.sort((a, b) => a[1] - b[1]);
}
export async function readText(input) {
  const remote = typeof input === 'string';
  const response = remote
    ? await fetch(input, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(18000),
      }).catch(() => {
        throw Error('No se pudo leer la URL. Si el servidor no permite CORS, importá el archivo.');
      })
    : null;
  if (response && !response.ok)
    throw Error('No se pudo leer la lista o guía. HTTP ' + response.status);
  let stream = remote ? response.body : input.stream();
  if (/\.gz($|\?)/i.test(remote ? input : input.name) && !response?.headers.get('content-encoding'))
    stream = stream.pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader(),
    decoder = new TextDecoder();
  let size = 0,
    text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 24000000) throw Error('Archivo demasiado grande. Máximo 24 MB descomprimido.');
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }
}
