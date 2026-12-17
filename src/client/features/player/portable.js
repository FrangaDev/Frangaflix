// @ts-check
import { describeMediaTrack } from '../../core/nuve-format.js';

const ratios = { auto: -1, '16:9': 16 / 9, '4:3': 4 / 3, '21:9': 21 / 9, '1:1': 1 };
const empty = { area: [0, 0, 0, 0], clip: [0, 0, 0, 0], cuts: [] };

function videoGeometry(surface, document, window) {
  if (document.hidden || !surface.clientWidth || !surface.clientHeight) return empty;
  const frame = surface.getBoundingClientRect();
  const dialog = surface.closest('dialog')?.getBoundingClientRect();
  const pixel = (value) => Math.round(value * window.devicePixelRatio);
  const intersect = (left, top, right, bottom) => {
    const x = Math.max(frame.left, left);
    const y = Math.max(frame.top, top);
    const end = Math.min(frame.right, right);
    const base = Math.min(frame.bottom, bottom);
    return end > x && base > y
      ? [x - frame.left, y - frame.top, end - frame.left, base - frame.top].map(pixel)
      : null;
  };
  const clip = intersect(
    Math.max(0, dialog?.left ?? 0),
    Math.max(0, dialog?.top ?? 0),
    Math.min(window.innerWidth, dialog?.right ?? Infinity),
    Math.min(window.innerHeight, dialog?.bottom ?? Infinity),
  );
  if (!clip) return empty;
  const cuts = [
    'player-settings-panel',
    'server-popup',
    'next-episode-prompt',
    'diagnostics',
    'portable-torbox-dialog',
  ]
    .map((id) => document.getElementById(id))
    .filter((element) => element && !element.hidden && element.getClientRects().length)
    .map((element) => element.getBoundingClientRect())
    .map(({ left, top, right, bottom }) => intersect(left, top, right, bottom))
    .filter(Boolean);
  return {
    area: [frame.left, frame.top, frame.right, frame.bottom].map(pixel),
    clip,
    cuts,
  };
}

export function portableTrack(track) {
  const detail = describeMediaTrack(track.id, track.lang, track.title);
  return {
    ...detail,
    lang: detail.language,
    label: detail.language === 'und' ? track.title || detail.label : detail.label,
    supported: true,
  };
}

/** Presenta el mismo contrato multimedia de Controles sobre el proceso nativo. */
export function createPortablePlayback(environment, bridge, values, callbacks) {
  const { document, window } = environment;
  const surface = document.createElement('div');
  surface.className = 'portable-video';
  surface.setAttribute('aria-label', 'Video de Frangaflix');
  const state = {
    position: values.start,
    duration: NaN,
    width: 0,
    height: 0,
    paused: true,
    muted: false,
    volume: 100,
    speed: 1,
    ended: false,
  };
  const initial = new Map();
  const events = new environment.AbortController();
  let id,
    timer,
    requested,
    layout,
    ready = false,
    closed = false;
  let appearance = '',
    aspect;
  const emit = (name) => surface.dispatchEvent(new environment.Event(name));
  function command(name, value) {
    if (closed) return;
    if (id) void bridge.command(id, name, value).catch(() => {});
    else initial.set(name, value);
  }
  function geometry() {
    if (!id || closed) return;
    const value = videoGeometry(surface, document, window);
    const signature = JSON.stringify(value);
    if (layout === signature) return;
    layout = signature;
    void bridge.geometry(id, value).catch(() => {});
  }
  function setPause(value) {
    state.paused = value;
    command('pause', value);
    emit(value ? 'pause' : 'play');
  }
  Object.defineProperties(surface, {
    currentTime: {
      get: () => requested?.position ?? state.position,
      set(position) {
        if (!Number.isFinite(position)) return;
        if (state.ended) {
          callbacks.restart(position);
          return;
        }
        requested = {
          position: Math.max(0, Math.min(position, state.duration || Infinity)),
          at: environment.Date.now(),
        };
        command('seek', requested.position);
        emit('seeking');
        emit('timeupdate');
      },
    },
    duration: { get: () => state.duration },
    videoWidth: { get: () => state.width },
    videoHeight: { get: () => state.height },
    ended: { get: () => state.ended },
    paused: { get: () => state.paused },
    seeking: { get: () => Boolean(requested || state.seeking) },
    readyState: { get: () => (ready && !requested && !state.waiting ? 4 : 0) },
    volume: {
      get: () => state.volume / 100,
      set(value) {
        state.volume = value * 100;
        command('volume', state.volume);
        emit('volumechange');
      },
    },
    muted: {
      get: () => state.muted,
      set(value) {
        state.muted = value;
        command('mute', value);
        emit('volumechange');
      },
    },
    playbackRate: {
      get: () => state.speed,
      set(value) {
        state.speed = value;
        command('speed', value);
        emit('ratechange');
      },
    },
    buffered: {
      get: () => ({
        length: !requested && state.bufferEnd > surface.currentTime ? 1 : 0,
        start: () => surface.currentTime,
        end: () => state.bufferEnd,
      }),
    },
  });
  surface.play = async () => setPause(false);
  surface.pause = () => setPause(true);
  surface.load = () => {};
  const listen = (target, name) =>
    target.addEventListener(name, geometry, { capture: true, signal: events.signal });
  listen(window, 'resize');
  listen(window, 'scroll');
  listen(document, 'fullscreenchange');
  listen(document, 'visibilitychange');

  function syncPreferences() {
    const style = callbacks.appearance();
    const signature = JSON.stringify(style);
    if (appearance !== signature) {
      appearance = signature;
      command('appearance', style);
    }
    const selected = ratios[callbacks.aspect()] ?? ratios.auto;
    if (aspect !== selected) {
      aspect = selected;
      command('aspect', selected);
    }
  }

  async function update() {
    const incoming = await bridge.status(id).catch(() => ({ phase: 'error' }));
    if (closed) return;
    const previous = { ...state };
    const { phase, tracks, audio, subtitle, lectura, ...media } = incoming;
    Object.assign(state, media);
    callbacks.diagnostic?.({
      phase,
      position: state.position,
      width: state.width,
      height: state.height,
      buffer: Math.max(0, (state.bufferEnd || 0) - state.position),
      stalled:
        ready &&
        !state.paused &&
        !state.seeking &&
        !requested &&
        state.waiting &&
        !previous.waiting,
      lectura,
    });
    if (phase === 'error' || phase === 'closed' || phase === 'ended') {
      state.ended = phase === 'ended';
      state.paused = true;
      if (state.ended) emit('ended');
      callbacks.finish(phase, state.duration);
      return;
    }
    if (phase === 'ready' && !ready) {
      ready = true;
      emit('loadedmetadata');
      if (!state.paused) emit('playing');
      callbacks.ready();
    }
    if (requested) {
      if (
        (!state.seeking && Math.abs(requested.position - state.position) < 0.8) ||
        environment.Date.now() - requested.at > 25000
      ) {
        requested = null;
        emit('seeked');
      }
    } else if (previous.seeking && !state.seeking) emit('seeked');
    if (previous.paused !== state.paused) emit(state.paused ? 'pause' : 'play');
    if (previous.waiting !== state.waiting) emit(state.waiting ? 'waiting' : 'playing');
    if (previous.duration !== state.duration) emit('durationchange');
    if (previous.volume !== state.volume || previous.muted !== state.muted) emit('volumechange');
    emit('timeupdate');
    callbacks.tracks(tracks || [], audio, subtitle);
    if (state.duration > 0 && !requested) callbacks.progress(state.position, state.duration);
    syncPreferences();
    geometry();
    timer = environment.setTimeout(update, 250);
  }

  return {
    surface,
    start() {
      void bridge
        .open(values)
        .then((opened) => {
          id = opened;
          if (closed) {
            void bridge.close(id).catch(() => {});
            return;
          }
          for (const [name, value] of initial) command(name, value);
          initial.clear();
          geometry();
          void update();
        })
        .catch(() => {
          if (!closed) callbacks.finish('error');
        });
    },
    audio: (number) => command('audio', number),
    subtitle: (number) => command('subtitle', number),
    cues: (cues) => id && void bridge.subtitles(id, cues).catch(() => {}),
    dispose() {
      if (closed) return;
      closed = true;
      events.abort();
      environment.clearTimeout(timer);
      if (id) void bridge.close(id).catch(() => {});
    },
  };
}
