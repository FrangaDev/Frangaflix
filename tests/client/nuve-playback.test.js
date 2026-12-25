// @ts-check
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNuveAudio } from '../../src/client/features/player/nuve-audio.js';
import { mountNuve } from '../../src/client/features/player/nuve-playback.js';
import { createNuveRanges } from '../../src/client/features/player/nuve-ranges.js';
import { openNuveSubtitles } from '../../src/client/features/player/nuve-subtitles.js';

vi.mock('../../src/client/features/player/nuve-audio.js', () => ({ createNuveAudio: vi.fn() }));
vi.mock('../../src/client/features/player/nuve-ranges.js', () => ({
  createNuveRanges: vi.fn(),
}));
vi.mock('../../src/client/features/player/nuve-subtitles.js', () => ({
  openNuveSubtitles: vi.fn(),
}));

function fixture(subtitles = { tracks: [] }, deferSeek = false, provider = undefined) {
  let last = 28;
  const video = Object.assign(new EventTarget(), {
    currentTime: 24,
    duration: 120,
    paused: false,
    buffered: { length: 1, start: () => 10, end: () => last },
  });
  const play = vi.fn((_video, at, _signal, events) => {
    events.onTracks([], { number: 2 });
    if (!deferSeek || !events.seeking) events.onReady(at);
    return Promise.resolve();
  });
  vi.mocked(createNuveAudio).mockReturnValue({ play, dispose: vi.fn() });
  const cancelPrefetches = vi.fn();
  vi.mocked(createNuveRanges).mockReturnValue({
    cancelPrefetches,
    stats: () => ({ esperaServicio: { agotado: true } }),
  });
  vi.mocked(openNuveSubtitles).mockResolvedValue(subtitles);
  const diagnostic = vi.fn();
  const replaceCues = vi.fn();
  const ready = vi.fn();
  const failed = vi.fn();
  const playback = mountNuve(video, '/api/frame/direct?n=fixture', 24, {
    provider,
    language: () => 'es-419',
    preparing: vi.fn(),
    ready,
    failed,
    audioTracks: vi.fn(),
    subtitleTracks: vi.fn(),
    subtitleStatus: vi.fn(),
    replaceCues,
    diagnostic,
  });
  return {
    video,
    playback,
    play,
    cancelPrefetches,
    diagnostic,
    replaceCues,
    ready,
    failed,
    readySeek() {
      const [, at, , events] = play.mock.lastCall;
      events.onReady(at);
    },
    seek(at) {
      video.currentTime = at;
      video.dispatchEvent(new Event('seeking'));
    },
    complete(end) {
      last = end;
      video.dispatchEvent(new Event('seeked'));
    },
  };
}

afterEach(() => vi.useRealTimers());

describe('saltos de Nuve+', () => {
  it.each(['timeupdate', 'waiting'])(
    'reproduce la reserva de AIOStreams hasta %s tras un 503 persistente',
    (event) => {
      const { video, playback, play, diagnostic, failed } = fixture(
        { tracks: [] },
        false,
        'aiostreams',
      );
      play.mock.lastCall[3].onFailure({ etapa: 'lectura' });
      expect(diagnostic).toHaveBeenCalledWith('nuve_bufer_restante_tras_503', {
        bufferSegundos: 4,
      });
      video.currentTime = 26;
      video.dispatchEvent(new Event('timeupdate'));
      expect(failed).not.toHaveBeenCalled();
      video.currentTime = 28;
      video.dispatchEvent(new Event(event));
      video.dispatchEvent(new Event('waiting'));
      expect(failed).toHaveBeenCalledExactlyOnceWith('lectura');
      playback.dispose();
    },
  );

  it.each(['aiostreams', 'latinobrid'])(
    'cancela el aviso pendiente del 503 de %s al cerrar el reproductor',
    (provider) => {
      const { video, playback, play, failed } = fixture({ tracks: [] }, false, provider);
      play.mock.lastCall[3].onFailure({ etapa: 'lectura' });
      playback.dispose();
      video.dispatchEvent(new Event('waiting'));
      expect(failed).not.toHaveBeenCalled();
    },
  );

  it('conserva el avance si se reproduce antes de completar la reserva', () => {
    const { video, playback, play, seek, readySeek, ready } = fixture({ tracks: [] }, true);
    video.paused = true;
    seek(78);
    const events = play.mock.lastCall[3];
    expect(events.seeking).toBe(true);
    events.onPosition(78);
    video.paused = false;
    video.currentTime = 85;
    readySeek();

    expect(video.currentTime).toBe(85);
    expect(ready).toHaveBeenLastCalledWith(true);
    playback.dispose();
  });

  it('reanuda los subtítulos en el destino una vez preparado el video', async () => {
    const track = { number: 3, supported: true };
    const cues = vi.fn(async function* (_track, _at, signal) {
      await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    });
    const { playback, seek, readySeek } = fixture({ tracks: [track], cues }, true);
    await Promise.resolve();
    playback.subtitle(3);
    expect(cues).toHaveBeenCalledTimes(1);
    seek(78);
    expect(cues.mock.calls[0][2].aborted).toBe(true);
    expect(cues).toHaveBeenCalledTimes(1);
    readySeek();
    expect(cues).toHaveBeenLastCalledWith(track, 78, expect.anything());
    playback.dispose();
  });

  it('publica un texto disponible sin tener que esperar al próximo cluster', async () => {
    const track = { number: 3, supported: true };
    const cue = { start: 30, end: 35, text: 'Subtítulo integrado' };
    const { playback, replaceCues } = fixture({
      tracks: [track],
      async *cues(_track, _at, signal) {
        yield cue;
        await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
      },
    });
    await Promise.resolve();
    playback.subtitle(3);
    await vi.waitFor(() => expect(replaceCues).toHaveBeenLastCalledWith([cue]));
    playback.dispose();
  });

  it('reutiliza el búfer anterior y espera un salto cercano por delante sin reiniciar', () => {
    vi.useFakeTimers();
    const { playback, play, diagnostic, seek, complete, cancelPrefetches } = fixture();
    seek(14);
    expect(play).toHaveBeenCalledTimes(1);
    seek(34);
    expect(diagnostic).toHaveBeenCalledWith('nuve_salto', {
      modo: 'esperar_conversion',
      destino: 34,
      finBufer: 28,
    });
    vi.advanceTimersByTime(1000);
    complete(36);
    vi.advanceTimersByTime(9000);
    expect(play).toHaveBeenCalledTimes(1);
    expect(cancelPrefetches).not.toHaveBeenCalled();
    playback.dispose();
  });

  it('reinicia la conversión si el destino cercano no llega a tiempo', () => {
    vi.useFakeTimers();
    const { playback, play, seek, cancelPrefetches } = fixture();
    seek(34);
    vi.advanceTimersByTime(8999);
    expect(play).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(play).toHaveBeenLastCalledWith(
      expect.anything(),
      34,
      expect.anything(),
      expect.objectContaining({ seeking: true, audioTrack: 2 }),
    );
    expect(cancelPrefetches).not.toHaveBeenCalled();
    playback.dispose();
  });

  it('reemplaza el salto pendiente cuando se elige un destino lejano', () => {
    vi.useFakeTimers();
    const { playback, play, seek, cancelPrefetches } = fixture();
    seek(34);
    seek(78);
    expect(play).toHaveBeenLastCalledWith(
      expect.anything(),
      78,
      expect.anything(),
      expect.objectContaining({ seeking: true, audioTrack: 2 }),
    );
    expect(cancelPrefetches).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10000);
    expect(play).toHaveBeenCalledTimes(2);
    playback.dispose();
  });
});

it.each(['aiostreams', 'latinobrid'])(
  'agrupa destinos de %s y permite corregir el salto en curso',
  (provider) => {
    vi.useFakeTimers();
    const { playback, seek, play, readySeek, video } = fixture(undefined, true, provider);
    seek(60);
    seek(75);
    seek(90);
    vi.advanceTimersByTime(149);
    expect(play).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(play.mock.lastCall[1]).toBe(90);
    const signal = play.mock.lastCall[2];
    playback.redirectSeek(100);
    expect(signal.aborted).toBe(true);
    readySeek();
    vi.advanceTimersByTime(150);
    readySeek();
    expect(video.currentTime).toBe(100);
    expect(play).toHaveBeenCalledTimes(3);
    playback.dispose();
  },
);
it('aprovecha la reserva y limita la espera de un salto cercano sin datos', () => {
  vi.useFakeTimers();
  const { playback, seek, play, complete } = fixture(undefined, false, 'aiostreams');
  seek(19);
  seek(31);
  complete(35);
  vi.advanceTimersByTime(4000);
  expect(play).toHaveBeenCalledTimes(1);
  seek(41);
  vi.advanceTimersByTime(3000);
  expect(play.mock.lastCall[1]).toBe(41);
  seek(80);
  playback.dispose();
  vi.advanceTimersByTime(10000);
  expect(play).toHaveBeenCalledTimes(2);
});
it('acorta la espera del salto cercano cuando sobra ancho de banda', () => {
  vi.useFakeTimers();
  const { playback, seek, play } = fixture(undefined, false, 'latinobrid');
  vi.mocked(createNuveRanges).mock.results.at(-1).value.bytesPerSecond = () => 1000;
  play.mock.lastCall[3].onBitrate(100);
  seek(32);
  vi.advanceTimersByTime(999);
  expect(play).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  expect(play.mock.lastCall[1]).toBe(32);
  playback.dispose();
});

it('suspende las lecturas de TorBox durante la pausa y permite volver a reproducir', () => {
  const { video, playback } = fixture(undefined, false, 'aiostreams');
  const ranges = vi.mocked(createNuveRanges).mock.results.at(-1).value;
  ranges.setPaused = vi.fn();
  video.paused = true;
  video.dispatchEvent(new Event('pause'));
  expect(ranges.setPaused).toHaveBeenCalledWith(true);
  video.paused = false;
  video.dispatchEvent(new Event('play'));
  expect(ranges.setPaused).toHaveBeenLastCalledWith(false);
  playback.dispose();
});

it('agrupa sin esperar cuatro segundos si el caudal no alcanza para el salto', () => {
  vi.useFakeTimers();
  const { playback, seek, play } = fixture(undefined, false, 'aiostreams');
  vi.mocked(createNuveRanges).mock.results.at(-1).value.bytesPerSecond = () => 100;
  play.mock.lastCall[3].onBitrate(200);
  seek(33);
  seek(36);
  vi.advanceTimersByTime(150);
  expect(play).toHaveBeenCalledTimes(2);
  expect(play.mock.lastCall[1]).toBe(36);
  playback.dispose();
});
