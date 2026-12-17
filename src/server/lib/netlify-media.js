/** Mantiene la autorización de la sesión en Pages y delega solo la lectura. */
export function netlifyMediaFetcher(env, origin) {
  const secret = env.AIOSTREAMS_NETLIFY_SECRET;
  if (!origin || !env.AIOSTREAMS_NETLIFY_URL || !secret) return fetch;
  const endpoint = new URL(env.AIOSTREAMS_NETLIFY_URL);
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.pathname !== '/api/aiostreams-media' ||
    endpoint.search ||
    endpoint.hash
  )
    throw Error('Configuración del proxy de Netlify no válida');

  return (target, { headers, signal }) =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + secret,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ target: target.href, origin, headers }),
      redirect: 'manual',
      signal,
    });
}
