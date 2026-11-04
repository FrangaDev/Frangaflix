// @ts-check
import { sessionToken } from './auth.js';

// Una película larga pide segmentos durante horas con la misma lista firmada.
export const MEDIA_PASS_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_TOKEN_LENGTH = 1000;
const MAX_TARGET_LENGTH = 4096;
const encoder = new TextEncoder();

/**
 * @typedef {{origin: string, referer: string, requestOrigin: string, expires: number, redirects?: number}} MediaPass
 */

function base64url(text) {
  let binary = '';
  for (const byte of encoder.encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(value) {
  const padded = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  return new TextDecoder().decode(Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)));
}
const hex = (buffer) =>
  [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * Valida un destino de video: HTTPS, sin credenciales y con nombre de dominio público.
 * @param {string} value URL absoluta.
 * @returns {URL}
 */
export function mediaTarget(value) {
  if (typeof value !== 'string' || value.length > MAX_TARGET_LENGTH)
    throw Error('Destino multimedia no válido');
  const target = new URL(value);
  const host = target.hostname;
  if (
    target.protocol !== 'https:' ||
    target.username ||
    target.password ||
    !host.includes('.') ||
    host.startsWith('[') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    host.endsWith('.localhost')
  )
    throw Error('Destino multimedia no válido');
  return target;
}

/** Destino permitido para una cadena explícita de redirecciones de Nuve+. */
export function redirectMediaTarget(value) {
  const target = mediaTarget(value);
  if (
    target.port ||
    /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)\.?$/i.test(target.hostname)
  )
    throw Error('Destino multimedia no válido');
  return target;
}

const targetDigest = async (target) =>
  hex(await crypto.subtle.digest('SHA-256', encoder.encode(target.href)));

function httpsValue(value, originOnly) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    return originOnly ? url.origin : url.href;
  } catch {
    return '';
  }
}

async function signingKey(secret) {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/**
 * Prepara la firma de pases para la sesión del request. Sin sesión no hay capa firmada.
 * @param {Request} request Request autenticado.
 * @param {{now?: number}} [options]
 * @returns {Promise<null | {sign: (target: string, headers?: {referer?: string, origin?: string, redirects?: number}) => Promise<string>}>}
 */
export async function passSigner(request, { now = Date.now() } = {}) {
  const secret = sessionToken(request);
  if (!secret) return null;
  const key = await signingKey(secret);
  const issued = new Map();
  return {
    async sign(value, headers = {}) {
      const target = mediaTarget(value);
      const pass = {
        o: target.origin,
        r: httpsValue(headers.referer, false),
        g: httpsValue(headers.origin, true),
        e: now + MEDIA_PASS_TTL_MS,
        ...(headers.redirects === 3
          ? { d: 3, u: await targetDigest(redirectMediaTarget(target.href)) }
          : {}),
      };
      const cacheKey = JSON.stringify(pass);
      if (!issued.has(cacheKey)) {
        const body = base64url(cacheKey);
        // Las referencias de una lista se firman en paralelo: compartir también la firma pendiente.
        issued.set(
          cacheKey,
          crypto.subtle
            .sign('HMAC', key, encoder.encode(body))
            .then((signature) => body + '.' + hex(signature)),
        );
      }
      return (
        '/api/frame/direct?' +
        new URLSearchParams({ t: await issued.get(cacheKey), u: target.href })
      );
    },
  };
}

/**
 * Verifica un pase contra la sesión del request y el destino pedido.
 * @param {Request} request Request autenticado.
 * @param {string} token Pase recibido.
 * @param {URL} target Destino validado.
 * @param {{now?: number}} [options]
 * @returns {Promise<MediaPass>}
 */
export async function verifyPass(request, token, target, { now = Date.now() } = {}) {
  const secret = sessionToken(request);
  const [body, signature, ...extra] = String(token || '').split('.');
  if (
    !secret ||
    extra.length ||
    !body ||
    token.length > MAX_TOKEN_LENGTH ||
    !/^[a-f0-9]{64}$/.test(signature || '')
  )
    throw Error('Pase no válido');
  const valid = await crypto.subtle.verify(
    'HMAC',
    await signingKey(secret),
    Uint8Array.from(signature.match(/../g), (pair) => parseInt(pair, 16)),
    encoder.encode(body),
  );
  if (!valid) throw Error('Pase no válido');
  const pass = JSON.parse(fromBase64url(body));
  if (!Number.isFinite(pass.e) || pass.e <= now) throw Error('Pase vencido');
  if (pass.o !== target.origin) throw Error('Destino fuera del pase');
  if (
    pass.d !== undefined &&
    (pass.d !== 3 || pass.u !== (await targetDigest(redirectMediaTarget(target.href))))
  )
    throw Error('Destino fuera del pase');
  return {
    origin: pass.o,
    referer: pass.r || '',
    requestOrigin: pass.g || '',
    expires: pass.e,
    ...(pass.d === 3 ? { redirects: 3 } : {}),
  };
}
