// @ts-check
/*! Mediabunny y FFmpeg: licencias y fuentes en /vendor/NUVE-AUDIO-LICENSES.txt */
import {
  AppendOnlyStreamTarget,
  canEncodeAudio,
  canEncodeVideo,
  Conversion,
  CustomSource,
  EncodedPacketSink,
  Input,
  MATROSKA,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  WEBM,
} from 'mediabunny';

const BUFFER_AHEAD = 45;
const CONVERTED_START_BUFFER = 6;
const CONVERTED_SEEK_BUFFER = 2;
const STREAM_CLUSTER_SECONDS = 2;
const STREAM_START_BUFFER = 4;
const STREAM_SEEK_BUFFER = 3;
const SLOW_MP4_SEEK_BUFFER = 12;
const BUFFER_BEHIND = 30;
const BUFFER_TARGET_BYTES = 48 * 1024 * 1024;
const VIDEO_CODEC = /^(?:av01|avc1|avc3|hvc1|hev1|vp09|vp08|vp8)(?:\.[0-9A-Za-z]{1,12}){0,10}$/;
const STEREO = { numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 };
const AUDIO_PARAMETER = /^[a-z0-9-]{1,16}(?:\.[a-z0-9]{1,12}){0,6}$/i;
const ENCODED_AUDIO = { opus: 'opus', aac: 'mp4a.40.2' };
const languageNames = new Intl.DisplayNames('es-AR', { type: 'language', fallback: 'none' });
let ac3Decoder;
let hevcDecoder;

class NuveWebMOutput extends WebMOutputFormat {
  constructor() {
    super({ appendOnly: true, minimumClusterDuration: STREAM_CLUSTER_SECONDS });
  }

  _createMuxer(output) {
    const muxer = super._createMuxer(output);
    // MediaSource conserva las referencias entre clusters consecutivos. El primero
    // empieza en un fotograma clave; los siguientes pueden comenzar con un delta.
    // Estos métodos pertenecen a la versión de Mediabunny fijada en package.json.
    const { addBlock, startNewCluster } = muxer;
    if (typeof addBlock !== 'function' || typeof startNewCluster !== 'function')
      throw Error('El muxer WebM no permite la salida continua');
    muxer.addBlock = function (track, chunk) {
      const time = Math.round(chunk.timestamp * 1000);
      if (
        this.currentClusterStartMsTimestamp !== null &&
        time > this.currentClusterMaxMsTimestamp &&
        time - this.currentClusterStartMsTimestamp >= STREAM_CLUSTER_SECONDS * 1000
      ) {
        startNewCluster.call(this, time);
      }
      return addBlock.call(this, track, chunk);
    };
    return muxer;
  }
}

/** Devuelve las combinaciones que el navegador admite con el códec emitido por el muxer. */
export function nuveOutputFormats(videoCodec, parameter, audioCodec, audioParameter, supported) {
  const containers = [
    {
      name: 'webm',
      format:
        videoCodec === 'av1' ? new NuveWebMOutput() : new WebMOutputFormat({ appendOnly: true }),
    },
    { name: 'mp4', format: new Mp4OutputFormat({ fastStart: 'fragmented' }) },
  ];
  return containers.flatMap((container) => {
    if (!container.format.getSupportedVideoCodecs().includes(videoCodec)) return [];
    // El demuxer indica hev1 en Matroska. El muxer MP4 de Mediabunny escribe hvc1.
    const outputVideo =
      container.name === 'mp4' ? parameter.replace(/^hev1\./, 'hvc1.') : parameter;
    const supportedAudio = container.format.getSupportedAudioCodecs();
    const audio = [
      ...(AUDIO_PARAMETER.test(audioParameter || '') && supportedAudio.includes(audioCodec)
        ? [{ outputAudio: audioParameter, encodeAudio: null }]
        : []),
      ...Object.entries(ENCODED_AUDIO)
        .filter(([codec]) => supportedAudio.includes(codec))
        .map(([encodeAudio, outputAudio]) => ({ outputAudio, encodeAudio })),
    ];
    return audio.map((choice) => {
      const mime = `video/${container.name}; codecs="${outputVideo},${choice.outputAudio}"`;
      return { ...container, ...choice, mime, outputVideo, supported: supported(mime) };
    });
  });
}

async function describeAudio(track) {
  const tag = (await track.getLanguageCode()).toLowerCase();
  const title = (await track.getName())?.normalize('NFD').replace(/[\u0300-\u036f]/g, '') || '';
  const language = tag.length <= 35 && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(tag) ? tag : 'und';
  if (
    /^es-(?:419|mx|ar|cl|co|pe|uy|ve|ec|bo|py|cr|gt|do|pa|sv|hn|ni|pr|cu)$/.test(tag) ||
    /\b(?:latin[oa]|latinoamericano|latin america|latam)\b/i.test(title)
  )
    return { number: track.number, language: 'es-419', label: 'Español latino' };
  if (tag === 'es-es' || /\bcastellano\b|\bespana\b/i.test(title))
    return { number: track.number, language: 'es-es', label: 'Español de España' };
  if (/^(?:eng|en)(?:-|$)/.test(tag) || /\bingles\b|\benglish\b/i.test(title))
    return { number: track.number, language: 'en', label: 'Inglés' };
  const name = language !== 'und' ? languageNames.of(language.split('-')[0]) : null;
  return {
    number: track.number,
    language,
    label: name ? name[0].toUpperCase() + name.slice(1) : `Pista ${track.number}`,
  };
}

function waitFor(target, event, signal, action = () => {}) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      target.removeEventListener(event, ready);
      target.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
      if (error) reject(error);
      else resolve(undefined);
    };
    const ready = () => finish(null);
    const failed = () => finish(Error('Falló el búfer de audio y video'));
    const aborted = () => finish(signal.reason);
    target.addEventListener(event, ready, { once: true });
    target.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', aborted, { once: true });
    try {
      action();
    } catch (error) {
      finish(error);
    }
  });
}

function failureStage(error, stage) {
  const message = typeof error?.message === 'string' ? error.message : '';
  if (/^(?:Error fetching |Range response ended |Failed to fetch)/.test(message)) return 'lectura';
  if (
    /^(?:Decode failed |Decoder flush failed |Failed to (?:initialize AC3 decoder|configure decode packet)|Unsupported AVSampleFormat)/.test(
      message,
    )
  )
    return 'decodificar_ac3';
  if (error?.name === 'EncodingError' || message.includes('AudioEncoder')) return 'codificar_audio';
  return stage;
}

async function playContainer(video, tracks, container, timing, signal, events) {
  const { input, videoTrack, audioTrack, isReadError, MediaPipeline } = tracks;
  const { start, offset, duration, bufferAhead, seeking } = timing;
  const media = new MediaPipeline();
  const objectUrl = URL.createObjectURL(media);
  let conversion;
  let cancellation;
  const cancel = () => {
    // El cierre también puede iniciarse al propagar un error de la conversión.
    if (conversion) cancellation ??= conversion.cancel().catch(() => {});
    return cancellation;
  };
  signal.addEventListener('abort', cancel, { once: true });
  let buffered = false;
  let stage = 'iniciar_bufer';
  let appendFailed = false;
  let buffer;
  let conversionStarted = 0;
  let firstFragment = false;
  let mp4Reserve;
  const mp4Seek = seeking && container.name === 'mp4' && /^av01\./.test(container.outputVideo);
  function startWhenBuffered(complete = false) {
    if (buffered) return;
    let target = 0;
    if (!complete && container.convertVideo)
      target = seeking ? CONVERTED_SEEK_BUFFER : CONVERTED_START_BUFFER;
    if (!complete && container.format instanceof NuveWebMOutput)
      target = seeking ? STREAM_SEEK_BUFFER : STREAM_START_BUFFER;
    for (let i = 0; i < buffer.buffered.length; i++) {
      const first = buffer.buffered.start(i);
      const end = buffer.buffered.end(i);
      const position = Math.max(first, start);
      if (position >= end) continue;
      if (mp4Seek && !complete && mp4Reserve === undefined) {
        const elapsed = (performance.now() - conversionStarted) / 1000;
        mp4Reserve = elapsed >= end - first ? SLOW_MP4_SEEK_BUFFER : STREAM_START_BUFFER;
        if (end - position < mp4Reserve) {
          events.onPosition(position);
          events.onEvent('nuve_salto_reserva', { objetivoSegundos: mp4Reserve });
        }
      }
      if (end - position < (complete ? 0 : (mp4Reserve ?? target))) continue;
      buffered = true;
      events.onEvent('nuve_audio_bufer_listo', {
        formato: container.name,
        objetivoSegundos: Math.round(bufferAhead),
        reservaInicialSegundos: Math.round((end - position) * 10) / 10,
      });
      events.onReady(position);
      return;
    }
  }
  try {
    await waitFor(media, 'sourceopen', signal, () => (video.src = objectUrl));
    buffer = media.addSourceBuffer(container.mime);
    if (duration > 0) media.duration = duration;
    buffer.timestampOffset = offset;
    const output = new Output({
      format: container.format,
      target: new AppendOnlyStreamTarget(
        new WritableStream({
          async write(data) {
            const mediaTime = () => Math.max(video.currentTime, start);
            while (
              buffer.buffered.length &&
              buffer.buffered.end(buffer.buffered.length - 1) - mediaTime() > bufferAhead
            )
              await waitFor(video, 'timeupdate', signal);
            const removeBefore = mediaTime() - Math.min(BUFFER_BEHIND, bufferAhead);
            if (buffer.buffered.length && removeBefore - buffer.buffered.start(0) > 10) {
              await waitFor(buffer, 'updateend', signal, () => buffer.remove(0, removeBefore));
            }
            try {
              await waitFor(buffer, 'updateend', signal, () => buffer.appendBuffer(data));
            } catch (error) {
              appendFailed = true;
              throw error;
            }
            if (seeking && !firstFragment && buffer.buffered.length) {
              firstFragment = true;
              events.onEvent('nuve_salto_primer_fragmento', {
                ms: Math.round(performance.now() - conversionStarted),
                inicio: Math.round(buffer.buffered.start(0) * 10) / 10,
                fin: Math.round(buffer.buffered.end(0) * 10) / 10,
              });
            }
            startWhenBuffered();
          },
        }),
      ),
    });
    stage = 'preparar_pistas';
    conversion = await Conversion.init({
      input,
      output,
      tracks: 'all',
      video: (track) => (track === videoTrack ? container.convertVideo || {} : { discard: true }),
      ...(offset ? { trim: { start: offset } } : {}),
      audio: (track) =>
        track === audioTrack
          ? container.encodeAudio
            ? { codec: container.encodeAudio, ...STEREO }
            : {}
          : { discard: true },
      tags: {},
      showWarnings: false,
    });
    signal.throwIfAborted();
    if (
      !conversion.isValid ||
      !conversion.utilizedTracks.includes(audioTrack) ||
      !conversion.utilizedTracks.includes(videoTrack)
    )
      throw Error('No se pudieron preparar las dos pistas');

    events.onEvent('nuve_audio_preparado', {
      formato: container.name,
      codecVideo: container.outputVideo,
      codecAudio: container.outputAudio,
      audioConvertido: Boolean(container.encodeAudio),
      videoConvertido: Boolean(container.convertVideo),
      ...(container.convertVideo
        ? { ancho: container.convertVideo.width, alto: container.convertVideo.height }
        : {}),
    });
    stage = 'convertir';
    conversionStarted = performance.now();
    events.onStream(!container.convertVideo);
    await conversion.execute();
    signal.throwIfAborted();
    if (media.readyState === 'open') media.endOfStream();
    startWhenBuffered(true);
    if (!buffered) return { etapa: 'sin_muestras', probarOtroFormato: true };
    return null;
  } catch (error) {
    await cancel();
    signal.throwIfAborted();
    const etapa = isReadError(error)
      ? 'lectura'
      : appendFailed
        ? 'agregar_al_bufer'
        : failureStage(error, stage);
    return {
      etapa,
      probarOtroFormato:
        !buffered &&
        [
          'agregar_al_bufer',
          'iniciar_bufer',
          'preparar_pistas',
          'codificar_audio',
          'convertir',
        ].includes(etapa),
    };
  } finally {
    signal.removeEventListener('abort', cancel);
    URL.revokeObjectURL(objectUrl);
  }
}

export function createNuveAudio(ranges, { maxBufferAhead = BUFFER_AHEAD } = {}) {
  let activeRead;
  async function readFromRanges(operation) {
    const job = activeRead;
    try {
      return await operation(job);
    } catch (error) {
      if (job) job.error = error;
      throw error;
    }
  }
  const input = new Input({
    formats: [MATROSKA, WEBM],
    source: new CustomSource({
      getSize: () => readFromRanges(() => ranges.size()),
      read(start, end) {
        return readFromRanges((job) => ranges.read(start, end, job?.signal, job?.streaming));
      },
      maxCacheSize: 8 * 1024 * 1024,
      handleUnhandledError: () => {
        // El lector activo informa el fallo de transporte.
      },
    }),
  });
  let previous = Promise.resolve();
  return {
    play(video, start, signal, events) {
      const queuedAt = performance.now();
      const next = previous.then(async () => {
        signal.throwIfAborted();
        const reads = new AbortController();
        const job = { signal: reads.signal, error: null, streaming: false };
        activeRead = job;
        let ready = false;
        const cancelReads = () => {
          // El demuxer conserva los metadatos iniciales. Se interrumpen solo las lecturas
          // de una conversión que ya estaba lista, manteniendo los bloques en el caché.
          if (ready) reads.abort(signal.reason);
        };
        signal.addEventListener('abort', cancelReads, { once: true });
        try {
          if (events.seeking)
            events.onEvent('nuve_salto_cola', { ms: Math.round(performance.now() - queuedAt) });
          await playNuveAudio(video, input, (error) => job.error === error, start, signal, {
            ...events,
            maxBufferAhead,
            onStream(streaming) {
              job.streaming = streaming;
            },
            onReady(time) {
              ready = true;
              events.onReady(time);
            },
          });
        } finally {
          signal.removeEventListener('abort', cancelReads);
        }
      });
      previous = next.catch(() => {});
      return next;
    },
    dispose: () => input.dispose(),
  };
}

async function compatibleVideoOptions(videoTrack, audio, supported, signal, events) {
  const [width, height] = await Promise.all([
    videoTrack.getDisplayWidth(),
    videoTrack.getDisplayHeight(),
  ]);
  if (!width || !height) return [];
  const profiles = [
    { maxWidth: 1920, maxHeight: 1080, bitrate: 4000000, avc: 'avc1.640028' },
    { maxWidth: 1280, maxHeight: 720, bitrate: 2400000, avc: 'avc1.64001f' },
  ];
  const accepted = [];
  let previousSize;
  for (const profile of profiles) {
    const ratio = Math.min(1, profile.maxWidth / width, profile.maxHeight / height);
    const size = {
      width: Math.max(2, Math.floor((width * ratio) / 2) * 2),
      height: Math.max(2, Math.floor((height * ratio) / 2) * 2),
      frameRate: 24,
      bitrate: profile.bitrate,
    };
    if (previousSize?.width === size.width && previousSize.height === size.height) continue;
    previousSize = size;
    const plans = [
      {
        codec: 'avc',
        parameter: size.width > 1280 || size.height > 720 ? profile.avc : profiles[1].avc,
      },
      { codec: 'vp8', parameter: 'vp8' },
    ];
    for (const plan of plans) {
      const formats = audio.map((item) =>
        nuveOutputFormats(plan.codec, plan.parameter, item.codec, item.parameter, supported),
      );
      if (!formats.some((list) => list.some((format) => format.supported))) continue;
      if (!(await canEncodeVideo(plan.codec, size))) continue;
      accepted.push({ ...plan, formats, size });
    }
  }
  if (!accepted.length) return [];
  signal.throwIfAborted();
  const native = !hevcDecoder && (await videoTrack.canDecode());
  if (!native) {
    if (!globalThis.Worker || !globalThis.WebAssembly || !globalThis.VideoFrame) return [];
    hevcDecoder ??= import('./nuve-hevc-decoder.js')
      .then(({ enableNuveHevcDecoder }) => enableNuveHevcDecoder())
      .catch((error) => {
        hevcDecoder = null;
        throw error;
      });
    await hevcDecoder;
    if (!(await videoTrack.canDecode())) return [];
  }
  signal.throwIfAborted();
  events.onEvent('nuve_video_compatible', {
    decodificador: native ? 'nativo' : 'wasm',
    ancho: accepted[0].size.width,
    alto: accepted[0].size.height,
    fps: accepted[0].size.frameRate,
    codecs: [...new Set(accepted.map(({ codec }) => codec))],
  });
  return audio.map((item, index) => ({
    ...item,
    formats: accepted.flatMap(({ codec, formats, size }) =>
      formats[index].map((format) => ({
        ...format,
        convertVideo: { ...size, codec, fit: 'contain', keyFrameInterval: 1, forceTranscode: true },
        format:
          format.name === 'mp4'
            ? new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 1 })
            : new WebMOutputFormat({ appendOnly: true, minimumClusterDuration: 1 }),
      })),
    ),
  }));
}

async function playNuveAudio(video, input, isReadError, start, signal, events) {
  const MediaPipeline = globalThis.MediaSource ?? globalThis.ManagedMediaSource;
  let stage = 'leer_pistas';
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    const primaryAudio = await input.getPrimaryAudioTrack();
    const allAudio = await input.getAudioTracks();
    const inputVideo = await videoTrack?.getCodecParameterString();
    const codec = VIDEO_CODEC.test(inputVideo || '') ? inputVideo : '';
    const videoCodec = await videoTrack?.getCodec();
    const audio = await Promise.all(
      allAudio.map(async (track) => ({
        track,
        detail: await describeAudio(track),
        codec: await track.getCodec(),
        parameter: await track.getCodecParameterString(),
      })),
    );
    signal.throwIfAborted();
    events.onEvent('nuve_codecs_entrada', {
      codecVideo: codec || videoCodec || 'desconocido',
      codecsAudio: [...new Set(audio.map((item) => item.codec || 'desconocido'))],
      mediaSource: globalThis.MediaSource ? 'estandar' : MediaPipeline ? 'administrado' : 'ausente',
    });
    if (!MediaPipeline) {
      events.onFailure({ etapa: 'mediasource_no_disponible' });
      return;
    }
    if (!codec || !audio.length) {
      events.onFailure({ etapa: 'pistas_incompatibles' });
      return;
    }
    const supported = (mime) => MediaPipeline.isTypeSupported(mime);
    const choices = audio.map((item) => ({
      ...item,
      formats: nuveOutputFormats(videoCodec, codec, item.codec, item.parameter, supported),
    }));
    const checked = new Map();
    for (const { formats } of choices) for (const item of formats) checked.set(item.mime, item);
    events.onEvent('nuve_formatos_salida', {
      opciones: [...checked.values()].map((item) => ({
        contenedor: item.name,
        codecVideo: item.outputVideo,
        codecAudio: item.outputAudio,
        admitido: item.supported,
      })),
    });

    const encode = new Map();
    async function isPlayable(item, format) {
      if (!format.supported) return false;
      if (!format.encodeAudio) return true;
      if (!encode.has(format.encodeAudio))
        encode.set(format.encodeAudio, canEncodeAudio(format.encodeAudio, STEREO));
      if (!(await encode.get(format.encodeAudio))) return false;
      if (item.codec === 'ac3' || item.codec === 'eac3')
        await (ac3Decoder ??= import('@mediabunny/ac3').then(({ registerAc3Decoder }) =>
          registerAc3Decoder(),
        ));
      item.decodes ??= item.track.canDecode();
      return item.decodes;
    }
    async function playableTracks(items) {
      const candidates = await Promise.all(
        items.map(async (item) => {
          const playable = await Promise.all(
            item.formats.map((format) => isPlayable(item, format)),
          );
          return { ...item, formats: item.formats.filter((_, index) => playable[index]) };
        }),
      );
      signal.throwIfAborted();
      return candidates.filter((item) => item.formats.length);
    }
    let audioTracks = await playableTracks(choices);
    if (!audioTracks.length && videoCodec === 'hevc') {
      stage = 'preparar_video_compatible';
      const converted = await compatibleVideoOptions(videoTrack, audio, supported, signal, events);
      audioTracks = await playableTracks(converted);
    }
    const selected =
      audioTracks.find(({ detail }) => detail.number === events.audioTrack) ||
      audioTracks.find(({ detail }) => detail.language === events.language) ||
      audioTracks.find(({ detail }) => detail.language === 'en') ||
      audioTracks.find(({ track }) => track === primaryAudio) ||
      audioTracks[0];
    if (!selected) {
      events.onFailure({
        etapa: [...checked.values()].some((item) => item.supported)
          ? 'audio_no_disponible'
          : 'formato_no_admitido',
      });
      return;
    }
    const { track: audioTrack, formats } = selected;
    events.onTracks(
      audioTracks.map(({ detail }) => detail),
      selected.detail,
    );
    const preferredFormat = events.preferredFormat || formats[0].name;
    formats.sort(
      (a, b) =>
        (a.convertVideo && b.convertVideo
          ? b.convertVideo.height - a.convertVideo.height ||
            b.convertVideo.width - a.convertVideo.width ||
            Number(b.convertVideo.codec === 'avc') - Number(a.convertVideo.codec === 'avc')
          : 0) ||
        Number(Boolean(a.encodeAudio)) - Number(Boolean(b.encodeAudio)) ||
        Number(b.name === preferredFormat) - Number(a.name === preferredFormat),
    );
    const duration = await input.getDurationFromMetadata([videoTrack, audioTrack]);
    const size = await input.source.getSizeOrNull();
    const bufferAhead = Math.min(
      events.maxBufferAhead,
      duration > 0 && size ? Math.max(12, (BUFFER_TARGET_BYTES * duration) / size) : 24,
    );
    const tracks = { input, videoTrack, audioTrack, isReadError, MediaPipeline };
    let keyTime;
    stage = 'convertir';
    for (const [index, container] of formats.entries()) {
      signal.throwIfAborted();
      let offset = start;
      if (start && (!container.convertVideo || !container.encodeAudio) && keyTime === undefined) {
        const lookupStarted = performance.now();
        const sink = new EncodedPacketSink(videoTrack);
        const key = await sink.getKeyPacket(start, { verifyKeyPackets: true });
        keyTime = Math.max(0, key?.timestamp || 0);
        if (events.seeking) {
          events.onEvent('nuve_salto_fotograma', {
            ms: Math.round(performance.now() - lookupStarted),
            fotograma: Math.round(keyTime * 10) / 10,
          });
        }
      }
      if (!container.convertVideo || !container.encodeAudio) offset = keyTime ?? 0;
      // Cuando se convierten ambas pistas, Mediabunny decodifica desde el fotograma clave
      // y entrega al codificador solo las muestras a partir del destino.
      const timing = { start, offset, duration, bufferAhead, seeking: events.seeking };
      const error = await playContainer(video, tracks, container, timing, signal, events);
      if (!error) return;
      const details = { formato: container.name, etapa: error.etapa };
      if (error.probarOtroFormato && formats[index + 1]) {
        events.onEvent('nuve_audio_respaldo', details);
      } else {
        events.onFailure(details);
        return;
      }
    }
  } catch (error) {
    if (!signal.aborted)
      events.onFailure({ etapa: isReadError(error) ? 'lectura' : failureStage(error, stage) });
  }
}
