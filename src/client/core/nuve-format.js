// @ts-check
import { aioStreamsMediaErrors, usesAddonRanges } from '../../shared/personal-addons.js';
import { retryAfterMs } from '../../shared/seed-request.js';

const formats = new Set(['mkv', 'webm', 'mp4', 'hls', 'html', 'desconocido']);
const httpStatus = (value) => (Number.isInteger(value) && value >= 100 && value <= 599 ? value : 0);

const languageNames = new Intl.DisplayNames('es-AR', { type: 'language', fallback: 'none' });

export function describeMediaTrack(number, code = '', name = '') {
  const tag = (code || '').toLowerCase();
  const title = name?.normalize('NFD').replace(/[\u0300-\u036f]/g, '') || '';
  const language = tag.length <= 35 && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(tag) ? tag : 'und';
  if (
    /^es-(?:419|mx|ar|cl|co|pe|uy|ve|ec|bo|py|cr|gt|do|pa|sv|hn|ni|pr|cu)$/.test(tag) ||
    /\b(?:latin[oa]|latinoamericano|latin america|latam)\b/i.test(title)
  )
    return { number: number, language: 'es-419', label: 'Español latino' };
  if (tag === 'es-es' || /\bcastellano\b|\bespana\b/i.test(title))
    return { number: number, language: 'es-es', label: 'Español de España' };
  if (/^(?:eng|en)(?:-|$)/.test(tag) || /\bingles\b|\benglish\b/i.test(title))
    return { number: number, language: 'en', label: 'Inglés' };
  const translated = language !== 'und' ? languageNames.of(language.split('-')[0]) : null;
  return {
    number: number,
    language,
    label: translated ? translated[0].toUpperCase() + translated.slice(1) : `Pista ${number}`,
  };
}

export function preferredNuveSubtitle(tracks, preference = 'es-419') {
  if (preference === 'off') return null;
  const language = (track) =>
    (track.lang || '')
      .toLowerCase()
      .replaceAll('_', '-')
      .replace(/^spa\b/, 'es')
      .replace(/^eng\b/, 'en');
  const base = preference.split('-')[0];
  const rank = (track) => {
    const tag = language(track);
    return (
      (tag === preference
        ? 0
        : preference === 'es-419' && /^es-(mx|ar|co|cl|pe|uy|ve|ec|bo|py|us)$/.test(tag)
          ? 1.25
          : tag.split('-')[0] === base
            ? 2.5
            : 8) +
      (track.forced ? 4 : 0) +
      Number(!track.default)
    );
  };
  return tracks.filter(({ supported }) => supported).sort((a, b) => rank(a) - rank(b))[0] || null;
}

export function signedAddonFile(source, transport, environment) {
  if (!usesAddonRanges(source.provider) || source.type === 'hls' || transport?.kind !== 'signed')
    return null;
  return signedRangeAddress(transport.url, environment);
}

function signedRangeAddress(value, environment) {
  if (typeof value !== 'string') return null;
  try {
    const url = new environment.URL(value, environment.location.href);
    return url.origin === environment.location.origin &&
      url.pathname === '/api/frame/direct' &&
      url.searchParams.has('n')
      ? url
      : null;
  } catch {
    return null;
  }
}

export async function inspectNuveFile(url, signal, environment, timeout = 8500) {
  const prefix = new environment.URL(url);
  prefix.searchParams.set('inspect', 'prefix');
  try {
    const response = await environment.fetch(prefix, {
      cache: 'no-store',
      signal: environment.AbortSignal.any([signal, environment.AbortSignal.timeout(timeout)]),
    });
    const data = await response.json().catch(() => null);
    const signedUrl = response.ok && signedRangeAddress(data?.signedUrl, environment);
    const delayedResponse = [429, 503].some(
      (status) => response.status === status || data?.upstreamStatus === status,
    );
    const code = Object.hasOwn(aioStreamsMediaErrors, data?.code || '') ? data.code : '';
    return {
      format: response.ok && formats.has(data?.format) ? data.format : 'desconocido',
      bytes:
        response.ok && Number.isInteger(data?.bytes) && data.bytes >= 0 && data.bytes <= 4096
          ? data.bytes
          : 0,
      http: httpStatus(response.status),
      upstreamStatus: httpStatus(data?.upstreamStatus),
      ...(code ? { code } : {}),
      ...(signedUrl ? { signedUrl: signedUrl.href } : {}),
      ...(response.ok && data?.rangeMode === 'stream' ? { rangeMode: 'stream' } : {}),
      ...(delayedResponse
        ? { retryAfter: retryAfterMs(response.headers.get('Retry-After'), environment.Date.now()) }
        : {}),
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

export function aioStreamsProbeFailure(format) {
  const detail =
    Object.hasOwn(aioStreamsMediaErrors, format.code || '') && aioStreamsMediaErrors[format.code];
  if (detail) return detail;
  const status = format.upstreamStatus >= 400 ? format.upstreamStatus : format.http;
  if (status >= 400) return `La fuente de AIOStreams respondió HTTP ${status}.`;
  if (format.format === 'html')
    return 'La fuente de AIOStreams devolvió una página en lugar del video.';
  if (format.failure === 'tiempo_agotado') return aioStreamsMediaErrors.AIOSTREAMS_MEDIA_TIMEOUT;
  if (format.failure) return aioStreamsMediaErrors.AIOSTREAMS_MEDIA_NETWORK;
  return '';
}

export function nuveReadUnavailable(provider, range) {
  if (range?.falloFrangaflix === 'sesion')
    return 'Frangaflix no pudo verificar tu sesión durante la lectura del video (HTTP 503).';
  if (range?.httpFrangaflix === 503)
    return 'La conexión de Frangaflix para leer el video sigue sin responder (HTTP 503).';
  return `El servidor de ${provider} sigue sin responder a la lectura (HTTP 503).`;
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
