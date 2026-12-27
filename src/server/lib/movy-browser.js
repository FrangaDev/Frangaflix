import { movieOptions } from './movy-action.js';
export { MOVY_BROWSER_SCRIPT } from './movy-action.js';
// @ts-check
import { decryptMovy } from '../../shared/movy-codec.js';
import { normalizeMovyData, MovySourceError } from '../../shared/movy-sources.js';
import { extractionText } from './extracted-sources.js';

export function decodeBrowserSources(html, id) {
  const match = html.match(/name="fgx-movy-source" content="([^"]*)"/);
  if (!match) throw new MovySourceError('MOVY_BROWSER_FAILED');
  try {
    const packet = JSON.parse(decodeURIComponent(match[1]));
    if (packet.http === 429) throw new MovySourceError('MOVY_RATE_LIMITED', 429);
    if (Number.isInteger(packet.http) && packet.http >= 100 && packet.http <= 599)
      throw new MovySourceError('MOVY_SOURCES_FAILED', packet.http);
    if (
      packet.id !== id ||
      typeof packet.seed !== 'string' ||
      !packet.seed ||
      packet.seed.length > 4096 ||
      typeof packet.body !== 'string' ||
      packet.body.length > 1000000
    )
      throw new MovySourceError('MOVY_BROWSER_FAILED');
    const data = JSON.parse(decryptMovy(packet.body, packet.seed, id));
    const normalized = normalizeMovyData(data, 'miami', '');
    if (!normalized.sources.length) throw new MovySourceError('MOVY_NO_SOURCES');
    return { success: true, provider: 'movy', ...normalized, partial: true };
  } catch (error) {
    if (error instanceof MovySourceError) throw error;
    throw new MovySourceError('MOVY_BROWSER_FAILED');
  }
}

function browserToken(env) {
  return typeof env.MOVY_BROWSER_TOKEN === 'string'
    ? env.MOVY_BROWSER_TOKEN.trim().replace(/^(?:Authorization:[ \t]*)?Bearer[ \t]+/i, '')
    : '';
}

// Solo ante rechazo de Browser Run en una consulta administrativa de preview.
export async function verifyBrowserToken(env, parent) {
  const token = browserToken(env);
  const account = env.MOVY_BROWSER_ACCOUNT;
  if (!token || !/^[a-f0-9]{32}$/.test(account)) return 'indeterminado';
  const signal = AbortSignal.any([parent, AbortSignal.timeout(3000)]);
  let rejected = 0;
  for (const scope of ['user', 'accounts/' + account]) {
    try {
      const response = await fetch(
        'https://api.cloudflare.com/client/v4/' + scope + '/tokens/verify',
        {
          headers: { Authorization: 'Bearer ' + token },
          redirect: 'manual',
          signal,
          cache: 'no-store',
        },
      );
      const body = JSON.parse(await extractionText(response, 16384));
      if (response.ok && body?.success === true) {
        if (body.result?.status === 'active')
          return scope === 'user' ? 'usuario_activo' : 'cuenta_activa';
        if (body.result?.status === 'expired') return 'vencido';
        if (body.result?.status === 'disabled') return 'deshabilitado';
      }
      if ([400, 401, 403].includes(response.status) && body?.success === false) rejected++;
      if (response.status === 429) break;
    } catch {
      if (signal.aborted) break;
    }
  }
  return rejected === 2 ? 'rechazado_en_ambos' : 'indeterminado';
}

/** Recuperación experimental de películas: navegador remoto, sin iframe ni URLs del cliente. */
export async function resolveMovyBrowser(params, parent, env) {
  const id = params.get('id') || '';
  if (!/^\d{1,12}$/.test(id) || params.get('type') !== 'movie')
    throw new MovySourceError('MOVY_BROWSER_FAILED');
  const token = browserToken(env);
  const service = env.MOVY_PREVIEW;
  if (
    !service &&
    (!/^[a-f0-9]{32}$/.test(env.MOVY_BROWSER_ACCOUNT || '') || !token || /\s/.test(token))
  )
    throw new MovySourceError('MOVY_BROWSER_CONFIG');
  parent.throwIfAborted();
  try {
    const signal = AbortSignal.any([parent, AbortSignal.timeout(35000)]);
    const response = service
      ? await service.fetch('https://movy.internal/movie/' + id, {
          method: 'POST',
          signal,
          redirect: 'manual',
        })
      : await fetch(
          'https://api.cloudflare.com/client/v4/accounts/' +
            env.MOVY_BROWSER_ACCOUNT +
            '/browser-rendering/content',
          {
            method: 'POST',
            redirect: 'manual',
            signal,
            headers: {
              Authorization: 'Bearer ' + token,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(movieOptions(id)),
          },
        );
    if (!response.ok) {
      if (!service && [401, 403].includes(response.status)) {
        const failure = new MovySourceError('MOVY_BROWSER_AUTH', response.status);
        try {
          const payload = JSON.parse(await extractionText(response, 16384));
          const code = payload?.errors?.[0]?.code;
          if (Number.isInteger(code) && code > 0 && code <= 999999) failure.cloudflareCode = code;
        } catch {
          // Conservar el estado HTTP incluso ante HTML o una respuesta vacía.
        }
        throw failure;
      }
      await response.body?.cancel();
      throw new MovySourceError(
        response.status === 429 ? 'MOVY_BROWSER_LIMITED' : 'MOVY_BROWSER_FAILED',
        response.status,
      );
    }
    const result = JSON.parse(await extractionText(response, 2_000_000));
    parent.throwIfAborted();
    if (!result.success || typeof result.result !== 'string')
      throw new MovySourceError('MOVY_BROWSER_FAILED');
    return decodeBrowserSources(result.result, id);
  } catch (error) {
    if (parent.aborted) throw parent.reason;
    if (error instanceof MovySourceError) throw error;
    throw new MovySourceError(
      error?.name === 'TimeoutError' ? 'MOVY_BROWSER_TIMEOUT' : 'MOVY_BROWSER_FAILED',
    );
  }
}
