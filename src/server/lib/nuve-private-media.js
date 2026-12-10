// @ts-check
import { hash, sessionToken } from './auth.js';
import { MEDIA_PASS_TTL_MS, redirectMediaTarget } from './media-pass.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAX_TICKET_LENGTH = 14000;
const VLC_PASS_TTL_MS = 30 * 60 * 1000;

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decode(text) {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

async function mediaKey(context, secret, binding) {
  if (!binding || !/^[a-f0-9]{64}$/i.test(secret || '')) throw Error('Pase no válido');
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(context + ':' + secret + ':' + binding),
  );
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function seal(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = encoder.encode(JSON.stringify(data));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload),
  );
  const ticket = encode(iv) + '.' + encode(ciphertext);
  if (ticket.length > MAX_TICKET_LENGTH) throw Error('Pase no válido');
  return ticket;
}

async function unseal(ticket, key) {
  if (
    typeof ticket !== 'string' ||
    ticket.length > MAX_TICKET_LENGTH ||
    !/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(ticket)
  )
    throw Error('Pase no válido');
  const [iv, ciphertext] = ticket.split('.');
  const clear = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(iv) },
    key,
    decode(ciphertext),
  );
  const data = JSON.parse(decoder.decode(clear));
  if (!Number.isFinite(data.expires) || data.expires <= Date.now()) throw Error('Pase vencido');
  return data;
}

export async function nuveTicketSigner(request, secret) {
  const key = await mediaKey('nuve-private-media', secret, sessionToken(request));
  const expires = Date.now() + MEDIA_PASS_TTL_MS;
  return async (url, headers, ranges = false) => {
    const target = redirectMediaTarget(url);
    return (
      '/api/frame/direct?n=' + (await seal({ url: target.href, headers, ranges, expires }, key))
    );
  };
}

export async function readNuveTicket(request, ticket, secret) {
  const key = await mediaKey('nuve-private-media', secret, sessionToken(request));
  const { url, headers, ranges, expires } = await unseal(ticket, key);
  return { target: redirectMediaTarget(url), headers, ranges, expires };
}

export async function issueVlcTicket(request, ticket, secret, origin) {
  const { target, headers, ranges, expires } = await readNuveTicket(request, ticket, secret);
  if (ranges !== true) throw Error('La fuente no es un archivo');
  const key = await mediaKey('frangaflix-vlc-v1', secret, origin);
  return seal(
    {
      url: target.href,
      headers,
      sessionHash: await hash(sessionToken(request)),
      expires: Math.min(expires, Date.now() + VLC_PASS_TTL_MS),
    },
    key,
  );
}

export async function readVlcTicket(ticket, secret, origin) {
  const key = await mediaKey('frangaflix-vlc-v1', secret, origin);
  const { url, headers, sessionHash } = await unseal(ticket, key);
  return { target: redirectMediaTarget(url), headers, sessionHash };
}
