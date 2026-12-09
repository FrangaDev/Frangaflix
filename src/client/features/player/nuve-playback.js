// @ts-check
import { createNuveAudio } from './nuve-audio.js';
import { createNuveRanges } from './nuve-ranges.js';
import { openNuveSubtitles } from './nuve-subtitles.js';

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

function containsTime(video, time) {
  for (let i = 0; i < video.buffered.length; i++)
    if (time >= video.buffered.start(i) && time < video.buffered.end(i)) return true;
  return false;
}

export function mountNuve(video, address, initialTime, callbacks) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const ranges = createNuveRanges(address, signal);
  const audio = createNuveAudio(ranges);
  const remotePlaybackDisabled = video.disableRemotePlayback;
  if (!globalThis.MediaSource && globalThis.ManagedMediaSource) video.disableRemotePlayback = true;
  let playing, subtitles, captionJob, activeCaption, selectedAudio, preferredFormat;
  let preparing = false;
  let destination = initialTime;

  function selectSubtitle(track) {
    captionJob?.abort();
    activeCaption = track;
    if (!track) return;
    if (!track.supported) {
      callbacks.subtitleStatus(
        'El formato de este subtítulo integrado todavía no se puede mostrar.',
        true,
      );
      return;
    }
    const job = new AbortController();
    captionJob = job;
    const at = preparing ? destination : video.currentTime;
    callbacks.replaceCues([]);
    void (async () => {
      let cues = [];
      let dirty = false;
      const publish = () => {
        const now = video.currentTime || at;
        cues = cues.filter((cue) => cue.end >= now - 30);
        if (dirty) callbacks.replaceCues([...cues]);
        dirty = false;
      };
      try {
        for await (const cue of subtitles.cues(track, at, job.signal)) {
          job.signal.throwIfAborted();
          if ('time' in cue) {
            publish();
            while (cue.time > (video.currentTime || at) + 35) await waitForTime(video, job.signal);
          } else {
            cues.push(cue);
            dirty = true;
            if (cue.start <= (video.currentTime || at) + 4) publish();
          }
        }
        publish();
      } catch {
        if (!job.signal.aborted)
          callbacks.subtitleStatus('No se pudo leer esta pista de subtítulos integrada.', true);
      }
    })();
  }

  function run(at, autoplay, audioTrack = selectedAudio) {
    playing?.abort();
    const job = new AbortController();
    playing = job;
    destination = at;
    preparing = true;
    callbacks.preparing(at);
    if (activeCaption?.supported) selectSubtitle(activeCaption);
    void audio
      .play(video, at, job.signal, {
        audioTrack,
        language: callbacks.language(),
        preferredFormat,
        onTracks(available, selected) {
          if (job.signal.aborted) return;
          selectedAudio = selected.number;
          callbacks.audioTracks(available, selected);
        },
        onEvent(event, values) {
          if (event === 'nuve_audio_bufer_listo') preferredFormat = values.formato;
          if (!job.signal.aborted) callbacks.diagnostic?.(event, values);
        },
        onReady(time) {
          if (job.signal.aborted) return;
          video.currentTime = time;
          preparing = false;
          callbacks.ready(autoplay);
        },
        onFailure(detail) {
          if (!job.signal.aborted) callbacks.failed(detail.etapa);
        },
      })
      .catch(() => {
        if (!job.signal.aborted) callbacks.failed('lectura');
      });
  }

  video.addEventListener(
    'seeking',
    () => {
      if (preparing) return;
      if (!containsTime(video, video.currentTime)) run(video.currentTime, !video.paused);
      else if (activeCaption?.supported) selectSubtitle(activeCaption);
    },
    { signal },
  );
  run(initialTime, true);
  void openNuveSubtitles(ranges, signal)
    .then((result) => {
      if (signal.aborted) return;
      subtitles = result;
      callbacks.subtitleTracks(result.tracks);
    })
    .catch(() => {
      if (!signal.aborted)
        callbacks.subtitleStatus('No se pudieron identificar los subtítulos integrados.', true);
    });

  return {
    rangeStats: ranges.stats,
    audio(number) {
      if (number === selectedAudio) return;
      run(preparing ? destination : video.currentTime, !video.paused, number);
    },
    subtitle(number) {
      selectSubtitle(subtitles?.tracks.find((track) => track.number === number));
    },
    dispose() {
      lifetime.abort();
      playing?.abort();
      captionJob?.abort();
      audio.dispose();
      video.disableRemotePlayback = remotePlaybackDisabled;
    },
  };
}
