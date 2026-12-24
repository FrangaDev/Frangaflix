// @ts-check
import { redirectMediaTarget } from './media-pass.js';

const publicInstances = new Set([
  'aiostreams.elfhosted.com',
  'aiostreams.fortheweak.cloud',
  'aiostreams-nightly.fortheweak.cloud',
  'aiostreamsfortheweebsstable.midnightignite.me',
  'aiostreamsfortheweebs.midnightignite.me',
  'aiostreams.viren070.me',
  'aiostreams.stremio.ru',
  'aiostreams-nightly.stremio.ru',
  'aio.atbphosting.com',
  'aiostreams.12312023.xyz',
]);
const latinoOrigin = 'https://latinobrid.stremx.net';
// El complemento puede entregar rutas opacas o resolver el archivo por parámetros.
function latinoPlayback(target) {
  const path = decodeURIComponent(target.pathname);
  if (
    /\.(?:json|html?)\/?$|\/(?:configure|manifest|catalog|meta|subtitles|admin|settings)(?:\/|$)/i.test(
      path,
    )
  )
    return false;
  return (
    path !== '/' &&
    (path.slice(1).includes('/') || target.search.length > 1 || /^\/[\w=-]{16,}$/.test(path))
  );
}

export function rejectedLatinoTarget(value) {
  const target = new URL(value);
  if (target.origin === latinoOrigin) return 'rutaLatinoBrid';
  if (target.hostname === 'api.torbox.app') return 'apiTorBox';
  if (target.hostname.includes('.tb-cdn.')) return 'cdnTorBox';
  if (target.hostname.endsWith('.stremx.net')) return 'otroStremx';
  return 'otroDominio';
}

const playbackPath = /^\/api\/v\d+\/(?:debrid\/playback\/|proxy\/)[^/]/;
const torBoxCdn = /\.(?:tb-cdn\.(?:cx|earth|io|pw|sh|st|to)|torbox\.app)$/;
const torrentioTorBoxPath =
  /^\/resolve\/torbox\/[^/]+\/[^/]+\/[^/]+\/(?:\d+|undefined)(?:\/[^/]+)?\/?$/;
const torBoxFilePath = /^\/v1\/api\/(torrents|usenet|webdl)\/requestdl$/;
const torBoxItemIds = { torrents: 'torrent_id', usenet: 'usenet_id', webdl: 'web_id' };

export function allowsAioStreamsHost(hostname, configured = '') {
  return (
    publicInstances.has(hostname) ||
    configured.split(',').some((host) => host.trim().toLowerCase() === hostname)
  );
}

function isTorBoxFileRequest(target) {
  const type = torBoxFilePath.exec(target.pathname)?.[1];
  if (!type) return false;
  const itemId = torBoxItemIds[type];
  const query = target.searchParams;
  const permitted = new Set(['token', itemId, 'file_id', 'redirect', 'user_ip']);
  return (
    [...query.keys()].every((key) => permitted.has(key) && query.getAll(key).length === 1) &&
    /^[\w.-]{16,256}$/.test(query.get('token') || '') &&
    /^\d{1,16}$/.test(query.get(itemId) || '') &&
    /^\d{1,16}$/.test(query.get('file_id') || '') &&
    query.get('redirect') === 'true'
  );
}

/** Las URLs opacas de reproducción pueden redirigir al CDN de TorBox. */
export function aioStreamsMediaTarget(value, origin) {
  const target = redirectMediaTarget(value);
  if (
    (target.origin === origin &&
      (origin === latinoOrigin ? latinoPlayback(target) : playbackPath.test(target.pathname))) ||
    (target.hostname === 'torrentio.strem.fun' &&
      !target.search &&
      torrentioTorBoxPath.test(target.pathname)) ||
    (target.hostname === 'api.torbox.app'
      ? isTorBoxFileRequest(target)
      : torBoxCdn.test(target.hostname))
  )
    return target;
  throw Error('Destino multimedia de AIOStreams no permitido');
}

export function aioStreamsMediaNotice(target, origin) {
  const path = target.pathname;
  if (target.origin === origin && /^\/static\/(?:\d{3}|[a-z_]+)\.mp4$/.test(path))
    return path === '/static/downloading.mp4'
      ? 'AIOSTREAMS_MEDIA_PENDING'
      : 'AIOSTREAMS_MEDIA_NOTICE';
  if (target.hostname === 'torrentio.strem.fun' && /^\/videos\/[a-z_]+_v\d+\.mp4$/.test(path))
    return path.startsWith('/videos/downloading_')
      ? 'AIOSTREAMS_MEDIA_PENDING'
      : 'AIOSTREAMS_MEDIA_NOTICE';
  return '';
}

export function aioStreamsMediaHop(target, origin) {
  if (target.origin === origin) return origin === latinoOrigin ? 'latinobrid' : 'aiostreams';
  if (target.hostname === 'torrentio.strem.fun') return 'torrentio';
  if (target.hostname === 'api.torbox.app') return 'torbox_api';
  if (torBoxCdn.test(target.hostname)) return 'torbox_cdn';
  return null;
}
