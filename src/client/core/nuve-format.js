// @ts-check
import { usesAddonRanges } from '../../shared/personal-addons.js';

const formats = new Set(['mkv', 'webm', 'mp4', 'hls', 'html', 'desconocido']);
const httpStatus = (value) => (Number.isInteger(value) && value >= 100 && value <= 599 ? value : 0);

export function preferredNuveSubtitle(tracks, preference = 'es-419') {
  if (preference === 'off') return null;
  const language = (track) =>
    (track.lang || '')
      .toLowerCase()
      .replace(/^spa\b/, 'es')
      .replace(/^eng\b/, 'en');
  const base = preference.split('-')[0];
  const rank = (track) => {
    const tag = language(track);
    return (
      (tag === preference ? 0 : tag.split('-')[0] === base ? 2 : 8) +
      (track.forced ? 4 : 0) +
      Number(!track.default)
    );
  };
  return tracks.filter(({ supported }) => supported).sort((a, b) => rank(a) - rank(b))[0] || null;
}

export function signedAddonFile(source, transport, environment) {
  if (!usesAddonRanges(source.provider) || source.type === 'hls' || transport?.kind !== 'signed')
    return null;
  try {
    const url = new environment.URL(transport.url, environment.location.href);
    return url.origin === environment.location.origin &&
      url.pathname === '/api/frame/direct' &&
      url.searchParams.has('n')
      ? url
      : null;
  } catch {
    return null;
  }
}

export async function inspectNuveFile(url, signal, environment) {
  const prefix = new environment.URL(url);
  prefix.searchParams.set('inspect', 'prefix');
  try {
    const response = await environment.fetch(prefix, {
      cache: 'no-store',
      signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(8500)]),
    });
    const data = await response.json().catch(() => null);
    return {
      format: response.ok && formats.has(data?.format) ? data.format : 'desconocido',
      bytes:
        response.ok && Number.isInteger(data?.bytes) && data.bytes >= 0 && data.bytes <= 4096
          ? data.bytes
          : 0,
      http: httpStatus(response.status),
      upstreamStatus: httpStatus(data?.upstreamStatus),
    };
  } catch (error) {
    signal.throwIfAborted();
    return {
      format: 'desconocido',
      bytes: 0,
      http: 0,
      upstreamStatus: 0,
      failure: error?.name === 'TimeoutError' ? 'tiempo_agotado' : 'red',
    };
  }
}

export async function prepareVlcPlaylist(url, signal, environment) {
  const response = await environment.fetch('/api/vlc/prepare', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticket: url.searchParams.get('n') }),
    signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(12000)]),
  });
  if (!response.ok || !/mpegurl/i.test(response.headers.get('Content-Type') || ''))
    throw Error('No se pudo preparar la lista para VLC');
  return response.blob();
}

export function nuvePlaybackFailure(stage, provider = 'Nuve+') {
  switch (stage) {
    case 'lectura':
      return `No se pudieron leer los rangos de ${provider}.`;
    case 'mediasource_no_disponible':
      return 'Este navegador no permite preparar la reproducción de este archivo MKV.';
    case 'formato_no_admitido':
      return `Este navegador rechazó las combinaciones de video y audio de esta fuente de ${provider}.`;
    case 'preparar_video_compatible':
      return 'No se pudo iniciar la conversión del video HEVC en este navegador.';
    case 'audio_no_disponible':
      return `Este navegador no pudo conservar ni convertir el audio de esta fuente de ${provider}.`;
    default:
      return `No se pudo preparar el video y el audio de ${provider}.`;
  }
}
