import {
  aioStreamsMediaTarget,
  allowsAioStreamsHost,
} from '../../src/server/lib/aiostreams-media.js';

const requestHeaders = [
  'Accept',
  'Accept-Encoding',
  'Accept-Language',
  'Origin',
  'Range',
  'Referer',
  'User-Agent',
];
const responseHeaders = [
  'Accept-Ranges',
  'Content-Encoding',
  'Content-Length',
  'Content-Range',
  'Content-Type',
  'Location',
  'Retry-After',
];

function unavailable(status) {
  return new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function proxyMedia(request, env, fetchMedia = fetch) {
  if (request.method !== 'POST') return unavailable(405);
  const secret = env.get('AIOSTREAMS_NETLIFY_SECRET');
  if (!secret || request.headers.get('Authorization') !== 'Bearer ' + secret)
    return unavailable(401);

  let target, headers;
  try {
    const input = await request.json();
    const origin = new URL(input.origin);
    if (
      origin.protocol !== 'https:' ||
      origin.origin !== input.origin ||
      origin.port ||
      !allowsAioStreamsHost(origin.hostname, env.get('AIOSTREAMS_HOSTS') || '')
    )
      return unavailable(400);
    target = aioStreamsMediaTarget(input.target, origin.origin);
    if (target.port) return unavailable(400);
    const provided = new Headers(input.headers);
    headers = new Headers({ 'Accept-Encoding': 'identity' });
    for (const name of requestHeaders) {
      const value = provided.get(name);
      if (value !== null && name !== 'Accept-Encoding') headers.set(name, value);
    }
  } catch {
    return unavailable(400);
  }

  try {
    const response = await fetchMedia(target, {
      headers,
      redirect: 'manual',
      signal: request.signal,
    });
    const forwarded = new Headers({ 'Cache-Control': 'private, no-store' });
    for (const name of responseHeaders) {
      const value = response.headers.get(name);
      if (value !== null) forwarded.set(name, value);
    }
    return new Response(response.body, { status: response.status, headers: forwarded });
  } catch {
    return unavailable(502);
  }
}

export default function handler(request) {
  return proxyMedia(request, globalThis.Netlify.env);
}
