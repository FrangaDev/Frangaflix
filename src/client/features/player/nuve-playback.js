// @ts-check
import { usesTorBoxTransport } from '../../../shared/personal-addons.js';
import { createNuveAudio } from './nuve-audio.js';
import { createNuveRanges } from './nuve-ranges.js';
import { openNuveSubtitles } from './nuve-subtitles.js';

const NEARBY_SEEK_SECONDS = 12;
const NEARBY_SEEK_TIMEOUT_MS = 9000;
const AIOSTREAMS_BUFFER = 24;
const BUFFER_END_TOLERANCE = 0.1;

function waitForTime(video, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const done = () => {
      video.removeEventListener('timeupdate', changed);
      signal.removeEventListener('abort', canceled);
    };
    const changed = () => {
      done();
      resolve(undefined);
    };
    const canceled = () => {
      done();
      reject(signal.reason);
    };
    video.addEventListener('timeupdate', changed, { once: true });
    signal.addEventListener('abort', canceled, { once: true });
  });
}

function bufferAhead(video, time) {
  for (let i = 0; i < video.buffered.length; i++)
    if (time >= video.buffered.start(i) && time < video.buffered.end(i))
      return video.buffered.end(i) - time;
  return 0;
}

export function mountNuve(video, address, initialTime, callbacks) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const aioStreams = usesTorBoxTransport(callbacks.provider);
  const saveData = aioStreams && globalThis.navigator?.connection?.saveData === true;
  const captionAhead = saveData ? 12 : aioStreams ? AIOSTREAMS_BUFFER : 15;
  let bitrate = 0;
  let preparing = false;
  const ranges = createNuveRanges(address, signal, callbacks.rateLimited, {
    sequential: aioStreams,
    stream: aioStreams && callbacks.rangeMode === 'stream',
    bufferedSeconds: () =>
      preparing || video.paused
        ? 0
        : bufferAhead(video, video.currentTime) / (Math.abs(video.playbackRate) || 1),
  });
  const audio = createNuveAudio(ranges, {
    maxBufferAhead: aioStreams ? 32 : undefined,
  });
  const remotePlaybackDisabled = video.disableRemotePlayback;
  if (!globalThis.MediaSource && globalThis.ManagedMediaSource) video.disableRemotePlayback = true;
  let playing, subtitles, captionJob, activeCaption, selectedAudio, preferredFormat;
  let loadingSubtitles = false;
  let prioritizingDestination = false;
  let internalPosition = null;
  let destination = initialTime;
  let seekTimer;
  let restartTimer;
  let resumeAfterSeek;
  function cancelRestart() {
    clearTimeout(restartTimer);
    restartTimer = undefined;
  }
  function scheduleRestart(at, autoplay) {
    cancelRestart();
    restartTimer = setTimeout(() => {
      restartTimer = undefined;
      if (!preparing && bufferAhead(video, at) > 0) {
        updateSubtitles(at);
        return;
      }
      ranges.cancelPrefetches();
      run(at, autoplay, selectedAudio, true);
    }, 150);
  }
  let captionFrom = 0;
  let captionThrough = 0;
  const captionTime = () => (preparing ? destination : video.currentTime);

  function cancelNearbySeek() {
    if (seekTimer === undefined) return;
    clearTimeout(seekTimer);
    seekTimer = undefined;
  }

  function selectSubtitle(track) {
    captionJob?.abort();
    captionJob = null;
    activeCaption = track;
    callbacks.replaceCues?.([]);
    if (!track) return;
    if (!track.supported) {
      callbacks.subtitleStatus(
        'El formato de este subtítulo integrado todavía no se puede mostrar.',
        true,
      );
      return;
    }
    if (prioritizingDestination) return;
    const job = new AbortController();
    captionJob = job;
    const at = captionTime();
    captionFrom = Math.max(0, at - 2);
    captionThrough = at;
    callbacks.subtitleStatus('Cargando subtítulos integrados…');
    void (async () => {
      let cues = [];
      let first = true;
      try {
        for await (const cue of subtitles.cues(track, at, job.signal)) {
          job.signal.throwIfAborted();
          if ('time' in cue) {
            captionThrough = cue.time;
            while (cue.time > captionTime() + captionAhead) await waitForTime(video, job.signal);
          } else {
            captionFrom = Math.max(captionFrom, captionTime() - 30);
            cues = cues.filter((entry) => entry.end >= captionFrom);
            cues.push(cue);
            callbacks.replaceCues([...cues]);
            if (first) {
              callbacks.subtitleStatus('Subtítulos integrados listos.');
              first = false;
            }
          }
        }
        if (!job.signal.aborted) {
          captionThrough = Infinity;
          if (first) callbacks.subtitleStatus('Esta pista no contiene texto en este tramo.');
        }
      } catch {
        if (!job.signal.aborted) {
          captionJob = null;
          callbacks.subtitleStatus('No se pudo leer esta pista de subtítulos integrada.', true);
        }
      }
    })();
  }

  function updateSubtitles(at) {
    if (
      activeCaption?.supported &&
      (!captionJob || at < captionFrom || at > captionThrough + captionAhead)
    )
      selectSubtitle(activeCaption);
  }

  if (aioStreams) {
    video.addEventListener(
      'pause',
      () => {
        if (!preparing) ranges.setPaused?.(true);
      },
      { signal },
    );
    video.addEventListener('play', () => ranges.setPaused?.(false), { signal });
  }
  function run(at, autoplay, audioTrack = selectedAudio, seeking = false) {
    cancelNearbySeek();
    cancelRestart();
    resumeAfterSeek = autoplay;
    playing?.abort();
    ranges.setPaused?.(false);
    const job = new AbortController();
    let positioned = false;
    let reportingFailure = false;
    playing = job;
    destination = at;
    preparing = true;
    prioritizingDestination = seeking;
    callbacks.preparing(at, seeking);
    if (seeking && activeCaption?.supported) selectSubtitle(activeCaption);
    else updateSubtitles(at);
    function moveTo(time) {
      if (job.signal.aborted || video.currentTime === time) return;
      internalPosition = time;
      video.currentTime = time;
    }
    function reportFailure(stage) {
      if (job.signal.aborted || reportingFailure) return;
      reportingFailure = true;
      const remaining = () => bufferAhead(video, video.currentTime);
      if (
        !aioStreams ||
        stage !== 'lectura' ||
        !ranges.stats()?.esperaServicio?.agotado ||
        preparing ||
        video.paused ||
        remaining() <= BUFFER_END_TOLERANCE
      ) {
        callbacks.failed(stage);
        return;
      }
      callbacks.diagnostic?.('nuve_bufer_restante_tras_503', {
        bufferSegundos: Math.round(remaining() * 10) / 10,
      });
      const drain = new AbortController();
      const signal = AbortSignal.any([job.signal, drain.signal]);
      const finish = () => {
        if (signal.aborted) return;
        drain.abort();
        callbacks.failed(stage);
      };
      video.addEventListener(
        'timeupdate',
        () => {
          if (remaining() <= BUFFER_END_TOLERANCE) finish();
        },
        { signal },
      );
      for (const event of ['waiting', 'pause', 'ended', 'error'])
        video.addEventListener(event, finish, { signal });
    }
    void audio
      .play(video, at, job.signal, {
        audioTrack,
        adaptive: aioStreams,
        saveData,
        onBitrate: (value) => {
          if (Number.isFinite(value) && value > 0) bitrate = value;
        },
        language: callbacks.language(),
        preferredFormat,
        seeking,
        onTracks(available, selected) {
          if (job.signal.aborted) return;
          selectedAudio = selected.number;
          callbacks.audioTracks(available, selected);
        },
        onEvent(event, values) {
          if (event === 'nuve_audio_bufer_listo') preferredFormat = values.formato;
          if (!job.signal.aborted) callbacks.diagnostic?.(event, values);
        },
        onPosition(time) {
          moveTo(time);
          positioned = true;
        },
        onReady(time) {
          if (job.signal.aborted) return;
          // La reproducción manual puede haber avanzado mientras se llenaba el búfer.
          if (!positioned) moveTo(time);
          preparing = false;
          prioritizingDestination = false;
          if (seeking) updateSubtitles(positioned ? video.currentTime : time);
          if (aioStreams) loadSubtitles();
          callbacks.ready(autoplay || (positioned && !video.paused));
          if (video.paused) ranges.setPaused?.(true);
        },
        onFailure(detail) {
          reportFailure(detail.etapa);
        },
      })
      .catch(() => reportFailure('lectura'));
  }

  video.addEventListener(
    'seeking',
    () => {
      const at = video.currentTime;
      const internal = internalPosition !== null && Math.abs(internalPosition - at) < 0.05;
      internalPosition = null;
      if (internal) return;
      cancelNearbySeek();
      if (preparing) return;
      cancelRestart();
      const end = video.buffered.length ? video.buffered.end(video.buffered.length - 1) : null;
      const diagnostic = (modo) =>
        callbacks.diagnostic?.('nuve_salto', {
          modo,
          destino: Math.round(at * 10) / 10,
          finBufer: end === null ? null : Math.round(end * 10) / 10,
        });
      if (bufferAhead(video, at) > 0) {
        diagnostic('en_bufer');
        updateSubtitles(at);
        return;
      }
      const restart = () => {
        diagnostic('reiniciar_conversion');
        run(at, !video.paused, selectedAudio, true);
      };
      if (end === null || at < end || at - end > NEARBY_SEEK_SECONDS || at >= video.duration) {
        // Las lecturas anticipadas de la posición anterior pueden ocupar la conexión.
        if (aioStreams) {
          diagnostic('agrupar_saltos');
          scheduleRestart(at, !video.paused);
        } else {
          ranges.cancelPrefetches();
          restart();
        }
        return;
      }
      if (video.paused && aioStreams) {
        scheduleRestart(at, false);
        return;
      }
      diagnostic('esperar_conversion');
      // Al llegar los fragmentos al destino, el navegador completa el salto sobre este búfer.
      const speed = aioStreams ? ranges.bytesPerSecond?.() : 0;
      const estimate =
        bitrate > 0 && speed > 0
          ? Math.max(900, 600 + ((at - end) * 1000 * bitrate) / speed)
          : 1500 + (at - end) * 250;
      if (aioStreams && speed > 0 && bitrate > 0 && estimate > 4000) {
        diagnostic('salto_por_velocidad');
        scheduleRestart(at, !video.paused);
        return;
      }
      seekTimer = setTimeout(
        () => {
          cancelNearbySeek();
          if (!bufferAhead(video, at)) restart();
        },
        aioStreams ? Math.min(4000, estimate) : NEARBY_SEEK_TIMEOUT_MS,
      );
    },
    { signal },
  );
  video.addEventListener(
    'seeked',
    () => {
      if (seekTimer === undefined || !bufferAhead(video, video.currentTime)) return;
      cancelNearbySeek();
      updateSubtitles(video.currentTime);
    },
    { signal },
  );
  function loadSubtitles() {
    if (loadingSubtitles) return;
    loadingSubtitles = true;
    void openNuveSubtitles(aioStreams ? ranges.subtitles : ranges, signal)
      .then((result) => {
        if (signal.aborted) return;
        subtitles = result;
        callbacks.subtitleTracks(result.tracks);
      })
      .catch(() => {
        if (!signal.aborted) {
          callbacks.subtitleStatus('No se pudieron identificar los subtítulos integrados.', true);
          callbacks.subtitleTracks([]);
        }
      });
  }
  run(initialTime, true);
  if (!aioStreams) loadSubtitles();

  return {
    rangeStats: ranges.stats,
    redirectSeek(at) {
      playing?.abort();
      destination = at;
      scheduleRestart(at, resumeAfterSeek);
    },
    audio(number) {
      if (number === selectedAudio) return;
      run(preparing ? destination : video.currentTime, !video.paused, number);
    },
    subtitle(number) {
      selectSubtitle(subtitles?.tracks.find((track) => track.number === number));
    },
    dispose() {
      cancelNearbySeek();
      cancelRestart();
      lifetime.abort();
      playing?.abort();
      captionJob?.abort();
      audio.dispose();
      video.disableRemotePlayback = remotePlaybackDisabled;
    },
  };
}
