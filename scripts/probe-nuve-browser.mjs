// @ts-check
import { fetchSignedMedia } from '../src/server/lib/signed-media.js';
import { safeMediaInspection } from '../src/shared/media-inspection.js';
import { extractionText } from '../src/server/lib/extracted-sources.js';

/** Prueba remota acotada de una fuente ya resuelta; no exporta destinos ni bytes. */
export async function probeNuveBrowser(source, env) {
  const token = env.NUVE_PROBE_BROWSER_TOKEN || env.MOVY_BROWSER_TOKEN;
  if (!/^[a-f0-9]{32}$/.test(env.MOVY_BROWSER_ACCOUNT || '') || !token)
    return { codigo: 'PROBE_BROWSER_NOT_CONFIGURED' };
  try {
    const { response, target } = await fetchSignedMedia(new URL(source.url), {
      headers: { Range: 'bytes=0-4095', 'Accept-Encoding': 'identity', ...(source.headers || {}) },
      pass: { redirects: 3 },
      signal: AbortSignal.timeout(15000),
    });
    await response.body?.cancel();
    const script = `(async () => {
      const packet = {};
      try {
        const response = await fetch(${JSON.stringify(target.href)}, {
          headers: {Range: 'bytes=0-4095'}, redirect: 'error', cache: 'no-store',
          credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000)
        });
        packet.http = response.status; packet.ok = response.ok; packet.type = response.type;
        const bytes = new Uint8Array(4096), reader = response.body?.getReader();
        let size = 0, reads = 0;
        try {
          while (reader && size < 4096 && response.status >= 200 && response.status < 300) {
            const part = await reader.read(); reads++;
            if (part.done) break;
            const length = Math.min(part.value.byteLength,4096-size);
            bytes.set(part.value.subarray(0,length),size); size += length;
          }
        } finally { await reader?.cancel(); }
        packet.bytes = size; packet.reads = reads;
        packet.mkv = bytes[0]===26 && bytes[1]===69 && bytes[2]===223 && bytes[3]===163;
      } catch { packet.failed = true; }
      async function observe(address) {
        const video = document.createElement('video');
        video.muted = true; video.preload = 'auto';
        packet.h264 = video.canPlayType('video/mp4; codecs="avc1.42E01E"');
        packet.eac3 = video.canPlayType('audio/mp4; codecs="ec-3"');
        video.src = address; document.body.append(video);
        video.play().catch(() => { packet.playRejected = true; });
        for (let i = 0; i < 80 && !video.error && video.currentTime < 0.3; i++)
          await new Promise(resolve => setTimeout(resolve, 100));
        const result = {ancho:video.videoWidth,alto:video.videoHeight,segundo:video.currentTime,
          cuadros:video.getVideoPlaybackQuality?.().totalVideoFrames||0,error:video.error?.code||0};
        video.pause(); video.removeAttribute('src'); video.load(); video.remove();
        return result;
      }
      packet.video = await observe(${JSON.stringify(target.href)});
      packet.videoOriginal = await observe(${JSON.stringify(source.url)});
      const meta = document.createElement('meta'); meta.name = 'fgx-nuve-browser';
      meta.content = encodeURIComponent(JSON.stringify(packet)); document.head.append(meta);
    })();`;
    const result = await fetch(
      'https://api.cloudflare.com/client/v4/accounts/' +
        env.MOVY_BROWSER_ACCOUNT +
        '/browser-rendering/content',
      {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(50000),
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: 'https://experimental-nuve-plus.frangaflix.pages.dev/',
          gotoOptions: { waitUntil: 'domcontentloaded', timeout: 10000 },
          addScriptTag: [{ content: script }],
          waitForSelector: { selector: 'meta[name="fgx-nuve-browser"]', timeout: 38000 },
        }),
      },
    );
    if (!result.ok) {
      await result.body?.cancel();
      return { codigo: 'PROBE_BROWSER_API_FAILED', http: result.status };
    }
    const data = JSON.parse(await extractionText(result, 2000000));
    const match =
      typeof data.result === 'string' &&
      data.result.match(/name="fgx-nuve-browser" content="([^"]*)"/);
    if (!match) return { codigo: 'PROBE_BROWSER_FAILED' };
    const value = JSON.parse(decodeURIComponent(match[1]));
    const videoStats = (input) =>
      Object.fromEntries(
        ['ancho', 'alto', 'segundo', 'cuadros', 'error']
          .filter(
            (key) => Number.isFinite(input?.[key]) && input[key] >= 0 && input[key] <= 1000000000,
          )
          .map((key) => [key, Math.round(input[key] * 1000) / 1000]),
      );
    const video = videoStats(value.video),
      original = videoStats(value.videoOriginal);
    const inspection = safeMediaInspection({
      http: value.http,
      bytesInspeccionados: value.bytes,
      formato: value.mkv === true ? 'mkv' : 'desconocido',
      mime: 'application/octet-stream',
    });
    return inspection
      ? {
          ...inspection,
          ok: value.ok === true,
          tipoRespuesta: ['basic', 'cors', 'default', 'opaque', 'opaqueredirect', 'error'].includes(
            value.type,
          )
            ? value.type
            : 'otra',
          ...(Number.isInteger(value.reads) && value.reads >= 0 && value.reads <= 10000
            ? { lecturas: value.reads }
            : {}),
          ...(Object.keys(video).length ? { video } : {}),
          ...(Object.keys(original).length ? { videoOriginal: original } : {}),
          ...(value.playRejected === true ? { playRechazado: true } : {}),
          h264: ['maybe', 'probably'].includes(value.h264) ? value.h264 : '',
          eac3: ['maybe', 'probably'].includes(value.eac3) ? value.eac3 : '',
        }
      : { codigo: 'PROBE_BROWSER_FETCH_FAILED' };
  } catch {
    return { codigo: 'PROBE_BROWSER_FAILED' };
  }
}
