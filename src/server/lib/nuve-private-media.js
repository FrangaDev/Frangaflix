// @ts-check
import { sessionToken } from './auth.js';
import { MEDIA_PASS_TTL_MS, redirectMediaTarget } from './media-pass.js';
import { aioStreamsMediaTarget } from './aiostreams-media.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAX_TICKET_LENGTH = 14000;

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decode(text) {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

async function ticketKey(request, secret) {
  const session = sessionToken(request);
  if (!session || !/^[a-f0-9]{64}$/i.test(secret || '')) throw Error('Pase no válido');
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode('nuve-private-media:' + secret + ':' + session),
  );
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function nuveTicketSigner(request, secret, grantId = undefined) {
  const key = await ticketKey(request, secret);
  const expires = Date.now() + MEDIA_PASS_TTL_MS;
  return async (url, headers, ranges = false, aioOrigin = '') => {
    const target = aioOrigin ? aioStreamsMediaTarget(url, aioOrigin) : redirectMediaTarget(url);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const payload = encoder.encode(
      JSON.stringify({
        url: target.href,
        headers,
        ranges,
        expires,
        grantId,
        ...(aioOrigin ? { aioOrigin } : {}),
      }),
    );
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload),
    );
    const ticket = encode(iv) + '.' + encode(ciphertext);
    if (ticket.length > MAX_TICKET_LENGTH) throw Error('Pase no válido');
    return '/api/frame/direct?n=' + ticket;
  };
}

export async function readNuveTicket(request, ticket, secret) {
  if (ticket.length > MAX_TICKET_LENGTH || !/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(ticket))
    throw Error('Pase no válido');
  const [iv, ciphertext] = ticket.split('.');
  const key = await ticketKey(request, secret);
  const clear = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(iv) },
    key,
    decode(ciphertext),
  );
  const { url, headers, ranges, expires, aioOrigin, grantId } = JSON.parse(decoder.decode(clear));
  if (!Number.isFinite(expires) || expires <= Date.now()) throw Error('Pase vencido');
  const target = aioOrigin ? aioStreamsMediaTarget(url, aioOrigin) : redirectMediaTarget(url);
  return { target, headers, ranges, aioOrigin, grantId };
}
