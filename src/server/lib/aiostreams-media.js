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
const playbackPath = /^\/api\/v\d+\/(?:debrid\/playback\/|proxy\/)[^/]/;
const torBoxCdn = /\.(?:tb-cdn\.(?:io|st)|torbox\.app)$/;

export function allowsAioStreamsHost(hostname, configured = '') {
  return (
    publicInstances.has(hostname) ||
    configured.split(',').some((host) => host.trim().toLowerCase() === hostname)
  );
}

/** Las URLs opacas de reproducción pueden redirigir al CDN de TorBox. */
export function aioStreamsMediaTarget(value, origin) {
  const target = redirectMediaTarget(value);
  if (
    (target.origin === origin && playbackPath.test(target.pathname)) ||
    (torBoxCdn.test(target.hostname) && target.hostname !== 'api.torbox.app')
  )
    return target;
  throw Error('Destino multimedia de AIOStreams no permitido');
}
