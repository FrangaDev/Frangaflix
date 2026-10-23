// @ts-check
const MAX_WAIT_MS = 5000;

/** Reintenta sólo la clave temporal, respetando el límite y la cancelación. */
export async function requestSeed(request, signal, environment = globalThis) {
  signal.throwIfAborted();
  const response = await request();
  if (response.status !== 429) return response;
  const raw = response.headers.get('Retry-After');
  const seconds = raw === null ? 1 : /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
  const wait = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(raw || '') - environment.Date.now();
  // Una espera larga o inválida no autoriza una consulta anticipada.
  if (!Number.isFinite(wait) || wait > MAX_WAIT_MS) return response;
  await response.body?.cancel();
  signal.throwIfAborted();
  await new Promise((resolve, reject) => {
    const abort = () => {
      environment.clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = environment.setTimeout(
      () => {
        signal.removeEventListener('abort', abort);
        resolve(undefined);
      },
      Math.max(1000, wait),
    );
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  signal.throwIfAborted();
  return request();
}
