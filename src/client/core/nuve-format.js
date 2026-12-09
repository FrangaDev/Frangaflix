// @ts-check
const formats = new Set(['mkv', 'webm', 'mp4', 'hls', 'html', 'desconocido']);
const httpStatus = (value) => (Number.isInteger(value) && value >= 100 && value <= 599 ? value : 0);

export function signedNuveFile(source, transport, environment) {
  if (source.provider !== 'nuve' || source.type === 'hls' || transport?.kind !== 'signed')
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
