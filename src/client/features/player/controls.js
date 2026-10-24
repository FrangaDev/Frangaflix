// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Controls.
 * @param {{captions: any, cast: any, preferences: any, settings: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createControls(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const el = (id) => environment.document.getElementById(id),
    clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  let active = null;
  const clock = (seconds) => {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const h = Math.floor(seconds / 3600),
      m = Math.floor((seconds % 3600) / 60),
      s = String(Math.floor(seconds % 60)).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
  };
  function unmount() {
    active?.destroy();
    active = null;
    el('player-shell').classList.remove('custom-player', 'fx-idle', 'fx-keyboard-focus');
  }
  function mount(v, media, episode, resumeAt = 0) {
    unmount();
    const shell = el('player-shell'),
      stage = el('player');
    const root = environment.document.createElement('div');
    root.className = 'fx-chrome';
    root.innerHTML = `<div class="fx-surface" aria-hidden="true"></div><div class="fx-shade"></div><div class="fx-resume" hidden><span>▶ Reanudado en <strong class="fx-resume-time"></strong></span><span aria-hidden="true">•</span><button class="fx-restart">↻ Empezar desde el principio</button><button class="fx-resume-close" aria-label="Cerrar aviso de reanudación">×</button></div><div class="fx-top"><div><span class="fx-label">ESTÁS VIENDO</span><strong class="fx-title"></strong></div></div><div class="fx-center"><button class="fx-back" aria-label="Retroceder diez segundos">↶<small>10</small></button><button class="fx-toggle fx-main-play" aria-label="Reproducir">▶</button><button class="fx-forward" aria-label="Avanzar diez segundos">↷<small>10</small></button></div><div class="fx-busy" hidden><span class="fx-spinner"></span><span class="fx-busy-text">Cargando video…</span></div><div class="fx-feedback" role="status" hidden></div><div class="fx-bottom"><div class="fx-seek-row"><output class="fx-seek-preview" hidden></output><input class="fx-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Posición del video" disabled></div><div class="fx-button-row"><button class="fx-toggle fx-small-play" aria-label="Reproducir">▶</button><button class="fx-mute" aria-label="Silenciar">🔊</button><input class="fx-volume" type="range" min="0" max="100" step="1" aria-label="Volumen"><button class="fx-time" aria-label="Mostrar tiempo restante">0:00 / 0:00</button><span class="fx-flex"></span><button class="fx-next" aria-label="Siguiente episodio">⏭</button><button class="fx-menu" aria-label="Calidad, audio y subtítulos" aria-controls="player-settings-panel" aria-expanded="false">⚙</button><button class="fx-cinema" aria-label="Modo cine" title="Modo cine"><svg class="fx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M3 15h18"/></svg></button><button class="fx-cast" aria-label="Transmitir a TV" title="Transmitir a TV"><svg class="fx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 7V5h16v14h-5M3 11a10 10 0 0 1 10 10M3 16a5 5 0 0 1 5 5"/><circle cx="3.5" cy="20.5" r=".5" fill="currentColor" stroke="none"/></svg></button><button class="fx-pip" aria-label="Imagen en imagen" title="Imagen en imagen" hidden><svg class="fx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor" stroke="none"/></svg></button><button class="fx-fullscreen" aria-label="Pantalla completa" title="Pantalla completa"><svg class="fx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5"/></svg></button></div></div>`;
    stage.append(root);
    shell.classList.add('custom-player');
    v.controls = false;
    v.tabIndex = 0;
    const playback = () => dependencies.cast?.target?.(v) || v;
    const q = (selector) => root.querySelector(selector),
      controller = new environment.AbortController(),
      listen = (target, name, handler, options = {}) =>
        target.addEventListener(name, handler, { ...options, signal: controller.signal });
    let hideTimer = null,
      feedbackTimer = null,
      resumeTimer = null,
      seeking = false,
      remaining = false,
      gesture = null,
      lastTap = 0,
      brightness = 1,
      disposed = false,
      keyboardFocus = false;
    const title =
      media.title + (media.type === 'tv' ? ' · T' + episode.season + ' E' + episode.episode : '');
    q('.fx-title').textContent = title;
    q('.fx-next').hidden = media.type !== 'tv';
    const resume = Math.max(0, Number(resumeAt) || 0),
      resumeBox = q('.fx-resume');
    if (resume >= 5) {
      q('.fx-resume-time').textContent = clock(resume);
      resumeBox.hidden = false;
      resumeTimer = environment.setTimeout(() => {
        if (!disposed) resumeBox.hidden = true;
      }, 12000);
    }
    const announce = (message) => {
      q('.fx-feedback').textContent = message;
      q('.fx-feedback').hidden = false;
      environment.clearTimeout(feedbackTimer);
      feedbackTimer = environment.setTimeout(() => {
        if (!disposed) q('.fx-feedback').hidden = true;
      }, 1400);
    };
    function setFocusMode(value) {
      keyboardFocus = value;
      shell.classList.toggle('fx-keyboard-focus', value);
    }
    function show() {
      shell.classList.remove('fx-idle');
      layoutCaptions();
      environment.clearTimeout(hideTimer);
      if (!playback().paused && el('player-settings-panel').hidden)
        hideTimer = environment.setTimeout(() => {
          if (
            !seeking &&
            !(keyboardFocus && root.contains(environment.document.activeElement)) &&
            el('player-settings-panel').hidden &&
            el('server-toggle')?.getAttribute('aria-expanded') !== 'true' &&
            !playback().paused
          ) {
            shell.classList.add('fx-idle');
            layoutCaptions();
          }
        }, 3200);
    }
    function setBusy(message) {
      q('.fx-busy-text').textContent = message || '';
      q('.fx-busy').hidden = !message;
    }
    function seek(seconds) {
      const end = Number.isFinite(playback().duration) ? playback().duration : Infinity;
      playback().currentTime = clamp(playback().currentTime + seconds, 0, end);
      announce((seconds > 0 ? '+' : '') + seconds + ' s');
      show();
    }
    function toggle() {
      if (playback().paused) {
        if (playback().ended) playback().currentTime = 0;
        playback()
          .play()
          .catch(() => {
            setBusy('Tocá reproducir para iniciar el video.');
            show();
          });
      } else playback().pause();
      show();
    }
    function setVolume(volume) {
      const wanted = clamp(volume, 0, 1);
      try {
        playback().volume = wanted;
        playback().muted = wanted === 0;
        if (Math.abs(playback().volume - wanted) > 0.03) {
          announce('Usá los botones de volumen del teléfono.');
          return false;
        }
        dependencies.preferences.set('volume', wanted);
        dependencies.preferences.set('muted', playback().muted);
        updateVolume();
        return true;
      } catch {
        announce('Usá los botones de volumen del teléfono.');
        return false;
      }
    }
    function updateVolume() {
      q('.fx-volume').value = Math.round((playback().muted ? 0 : playback().volume) * 100);
      q('.fx-mute').textContent = playback().muted || playback().volume === 0 ? '🔇' : '🔊';
      q('.fx-mute').setAttribute('aria-label', playback().muted ? 'Activar sonido' : 'Silenciar');
    }
    function layoutCaptions() {
      const vertical = Number(dependencies.captions?.getVertical?.() ?? 84);
      for (const track of Array.from(v.textTracks || [])) {
        if (track.mode !== 'showing') continue;
        for (const cue of Array.from(track.cues || [])) {
          cue.snapToLines = false;
          cue.line = clamp(vertical, 8, 88);
          cue.lineAlign = vertical >= 70 ? 'end' : vertical <= 30 ? 'start' : 'center';
          cue.position = 50;
          cue.positionAlign = 'center';
          cue.size = 88;
          cue.align = 'center';
        }
      }
    }
    function update() {
      layoutCaptions();
      const duration =
          Number.isFinite(playback().duration) && playback().duration > 0 ? playback().duration : 0,
        time = Number.isFinite(playback().currentTime) ? playback().currentTime : 0;
      q('.fx-seek').disabled = !duration;
      q('.fx-seek').setAttribute('aria-valuetext', clock(time) + ' de ' + clock(duration));
      if (!seeking) q('.fx-seek').value = duration ? Math.round((time / duration) * 1000) : 0;
      let buffered = 0;
      for (let i = 0; i < playback().buffered.length; i++) {
        if (time >= playback().buffered.start(i) && time <= playback().buffered.end(i)) {
          buffered = playback().buffered.end(i);
          break;
        }
      }
      const played = duration ? clamp((time / duration) * 100, 0, 100) : 0,
        loaded = duration ? clamp((buffered / duration) * 100, played, 100) : 0;
      q('.fx-seek').style.background =
        `linear-gradient(to right,#e11d48 0%,#e11d48 ${played}%,#7c7c84 ${played}%,#7c7c84 ${loaded}%,#ffffff35 ${loaded}%,#ffffff35 100%)`;
      q('.fx-time').textContent =
        clock(time) +
        ' / ' +
        (remaining ? '-' + clock(Math.max(0, duration - time)) : clock(duration));
      for (const button of root.querySelectorAll('.fx-toggle')) {
        button.textContent = playback().paused ? '▶' : '❚❚';
        button.setAttribute('aria-label', playback().paused ? 'Reproducir' : 'Pausar');
      }
      q('.fx-pip').hidden =
        dependencies.cast?.isRemote?.(v) ||
        (!environment.document.pictureInPictureEnabled &&
          !v.webkitSupportsPresentationMode?.('picture-in-picture'));
    }
    function openSettings(section) {
      el('player-settings-panel').hidden = false;
      el('player-settings').setAttribute('aria-expanded', 'true');
      q('.fx-menu').setAttribute('aria-expanded', 'true');
      if (section === 'subtitle-tools') dependencies.settings?.showPane('subtitles');
      else if (dependencies.settings?.reopen) dependencies.settings.reopen();
      else dependencies.settings?.showHub();
      el('player-panel-close').focus();
      show();
    }
    if (!dependencies.cast?.isRemote?.(v)) v.muted = dependencies.preferences.get('muted') === true;
    const speed = Number(dependencies.preferences.get('speed'));
    el('playback-speed').value = String([0.75, 1, 1.25, 1.5, 2].includes(speed) ? speed : 1);
    v.playbackRate = [0.75, 1, 1.25, 1.5, 2].includes(speed) ? speed : 1;
    const volume = Number(dependencies.preferences.get('volume'));
    if (
      !dependencies.cast?.isRemote?.(v) &&
      Number.isFinite(volume) &&
      volume >= 0 &&
      volume <= 1
    ) {
      try {
        playback().volume = volume;
      } catch {
        // Conservar el volumen actual si el dispositivo no permite modificarlo.
      }
    }
    for (const button of root.querySelectorAll('.fx-toggle')) listen(button, 'click', toggle);
    listen(q('.fx-back'), 'click', () => seek(-10));
    listen(q('.fx-forward'), 'click', () => seek(10));
    listen(q('.fx-next'), 'click', () => el('next').click());
    listen(q('.fx-mute'), 'click', () => {
      playback().muted = !playback().muted;
      dependencies.preferences.set('muted', playback().muted);
      updateVolume();
      show();
    });
    listen(q('.fx-volume'), 'input', () => {
      setVolume(Number(q('.fx-volume').value) / 100);
      show();
    });
    listen(q('.fx-time'), 'click', () => {
      remaining = !remaining;
      q('.fx-time').setAttribute(
        'aria-label',
        remaining ? 'Mostrar duración total' : 'Mostrar tiempo restante',
      );
      update();
      show();
    });
    listen(q('.fx-restart'), 'click', () => {
      playback().currentTime = 0;
      resumeBox.hidden = true;
      environment.clearTimeout(resumeTimer);
      announce('Reproduciendo desde el inicio');
      update();
      show();
    });
    listen(q('.fx-resume-close'), 'click', () => {
      resumeBox.hidden = true;
      environment.clearTimeout(resumeTimer);
      show();
    });
    listen(q('.fx-menu'), 'click', () => {
      if (el('player-settings-panel').hidden) openSettings();
      else el('player-panel-close').click();
    });
    listen(q('.fx-cinema'), 'click', () => el('cinema-mode').click());
    listen(q('.fx-fullscreen'), 'click', () => el('player-fullscreen').click());
    listen(q('.fx-pip'), 'click', () => pip());
    listen(q('.fx-cast'), 'click', () => dependencies.cast?.cast?.());
    function commit() {
      if (!seeking) return;
      seeking = false;
      if (Number.isFinite(playback().duration))
        playback().currentTime = clamp(
          (Number(q('.fx-seek').value) / 1000) * playback().duration,
          0,
          playback().duration,
        );
      q('.fx-seek-preview').hidden = true;
      show();
    }
    listen(q('.fx-seek'), 'pointerdown', () => {
      seeking = true;
      show();
    });
    listen(q('.fx-seek'), 'input', () => {
      seeking = true;
      q('.fx-seek-preview').hidden = false;
      q('.fx-seek-preview').textContent = clock(
        (Number(q('.fx-seek').value) / 1000) * playback().duration,
      );
      show();
    });
    listen(q('.fx-seek'), 'change', commit);
    listen(q('.fx-seek'), 'pointercancel', () => {
      seeking = false;
      q('.fx-seek-preview').hidden = true;
      update();
    });
    const surface = q('.fx-surface'),
      tvMode = () => environment.document.body.classList.contains('tv-mode');
    listen(surface, 'pointerdown', (e) => {
      if (e.pointerType !== 'touch' && !tvMode()) return;
      const rect = surface.getBoundingClientRect();
      gesture = {
        x: e.clientX,
        y: e.clientY,
        height: rect.height,
        left: e.clientX < rect.left + rect.width / 2,
        volume: playback().volume,
        brightness,
        moved: false,
        tv: tvMode(),
      };
      if (!gesture.tv) surface.setPointerCapture?.(e.pointerId);
    });
    listen(surface, 'pointermove', (e) => {
      if (!gesture) return;
      const dx = e.clientX - gesture.x,
        dy = gesture.y - e.clientY;
      if (tvMode() || gesture.tv) {
        // El navegador de TV usa arrastres para desplazar la página.
        gesture.moved ||= Math.abs(dx) >= 20 || Math.abs(dy) >= 20;
        return;
      }
      if (!gesture.moved && (Math.abs(dy) < 20 || Math.abs(dy) < Math.abs(dx) * 1.5)) return;
      gesture.moved = true;
      e.preventDefault();
      if (gesture.left) {
        if (dependencies.cast?.isRemote?.(v)) {
          announce('El brillo se ajusta desde la TV.');
          return;
        }
        brightness = clamp(gesture.brightness + dy / gesture.height, 0.3, 1.5);
        v.style.filter = 'brightness(' + brightness + ')';
        announce('Brillo del video ' + Math.round(brightness * 100) + '%');
      } else if (setVolume(gesture.volume + dy / gesture.height)) {
        announce('Volumen ' + Math.round(playback().volume * 100) + '%');
      }
      show();
    });
    listen(surface, 'pointerup', (e) => {
      if (tvMode() || gesture?.tv) {
        const moved = gesture?.moved;
        gesture = null;
        lastTap = 0;
        // No devolver el foco al video ni interpretar el desplazamiento como un toque.
        if (!moved) show();
        return;
      }
      v.focus?.({ preventScroll: true });
      if (e.pointerType === 'touch') {
        const moved = gesture?.moved;
        gesture = null;
        if (moved) {
          lastTap = 0;
          return;
        }
        const now = environment.Date.now(),
          rect = surface.getBoundingClientRect();
        if (now - lastTap < 350 && now - lastTap > 50) {
          const x = (e.clientX - rect.left) / rect.width;
          if (x < 0.33) seek(-10);
          else if (x > 0.67) seek(10);
          else toggle();
          lastTap = 0;
        } else {
          lastTap = now;
          show();
        }
      } else toggle();
    });
    listen(surface, 'pointercancel', () => {
      gesture = null;
      lastTap = 0;
    });
    listen(stage, 'pointermove', (e) => {
      if (e.pointerType !== 'touch') {
        setFocusMode(false);
        show();
      }
    });
    listen(stage, 'focusin', show);
    listen(environment.document, 'pointerdown', () => setFocusMode(false));
    listen(stage, 'keydown', (event) => {
      if (
        [
          'AudioVolumeUp',
          'AudioVolumeDown',
          'AudioVolumeMute',
          'VolumeUp',
          'VolumeDown',
          'VolumeMute',
        ].includes(event.key) ||
        [173, 174, 175].includes(event.keyCode)
      )
        return;
      if (
        ['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' '].includes(event.key)
      )
        setFocusMode(true);
      show();
    });
    listen(el('player-settings-panel'), 'keydown', (e) => {
      if (e.key === 'Escape' && !el('player-settings-panel').hidden) {
        e.preventDefault();
        e.stopPropagation();
        el('player-panel-close').click();
      }
    });
    listen(environment.document, 'keydown', (e) => {
      if (e.key === 'Tab') setFocusMode(true);
    });
    for (const name of ['timeupdate', 'durationchange', 'loadedmetadata', 'progress', 'ratechange'])
      listen(v, name, update);
    listen(v, 'volumechange', updateVolume);
    listen(v, 'play', () => {
      update();
      show();
    });
    listen(v, 'pause', () => {
      update();
      show();
    });
    listen(v, 'playing', () => {
      setBusy('');
      update();
      show();
    });
    listen(v, 'waiting', () => setBusy('Cargando buffer…'));
    listen(v, 'seeking', () => setBusy('Buscando el minuto…'));
    listen(v, 'seeked', () => {
      if (v.readyState >= 3) setBusy('');
      update();
    });
    listen(v, 'ended', () => {
      setBusy('');
      update();
      show();
    });
    listen(environment.document, 'fullscreenchange', () => {
      q('.fx-fullscreen').setAttribute(
        'aria-label',
        environment.document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa',
      );
      show();
    });
    listen(v, 'enterpictureinpicture', () => announce('Imagen en imagen activada'));
    listen(v, 'leavepictureinpicture', show);
    async function pip() {
      try {
        if (environment.document.pictureInPictureElement)
          await environment.document.exitPictureInPicture();
        else if (v.requestPictureInPicture) await v.requestPictureInPicture();
        else if (v.webkitSetPresentationMode) v.webkitSetPresentationMode('picture-in-picture');
        else announce('Este navegador no admite imagen en imagen.');
      } catch {
        announce('Iniciá el video y volvé a probar imagen en imagen.');
      }
    }
    syncProvider();
    const api = {
      video: v,
      seek,
      toggle,
      focusRemote() {
        setFocusMode(true);
        show();
      },
      openSettings,
      setBusy,
      pip,
      setVolume,
      show,
      update,
      updateVolume,
      layoutCaptions,
      destroy() {
        disposed = true;
        controller.abort();
        environment.clearTimeout(hideTimer);
        environment.clearTimeout(feedbackTimer);
        environment.clearTimeout(resumeTimer);
        root.remove();
        v.style.filter = '';
      },
    };
    active = api;
    updateVolume();
    update();
    show();
    return api;
  }
  el('player-panel-close').onclick = () => {
    el('player-settings-panel').hidden = true;
    el('player-settings').setAttribute('aria-expanded', 'false');
    const menu = el('player').querySelector('.fx-menu');
    menu?.setAttribute('aria-expanded', 'false');
    menu?.focus();
    active?.show();
  };
  el('playback-speed').onchange = () => {
    const speed = Number(el('playback-speed').value);
    if (![0.75, 1, 1.25, 1.5, 2].includes(speed)) return;
    dependencies.preferences.set('speed', speed);
    if (active) {
      (dependencies.cast?.target?.(active.video) || active.video).playbackRate = speed;
      active.show();
    }
  };
  const syncProvider = () => {
    const original = el('provider-select'),
      copy = el('control-provider-select');
    copy.replaceChildren();
    for (const option of original.options) {
      const o = environment.document.createElement('option');
      o.value = option.value;
      o.textContent = option.textContent;
      copy.append(o);
    }
    copy.value = original.value;
  };
  if (environment.window.MutationObserver)
    new environment.MutationObserver(syncProvider).observe(el('provider-select'), {
      childList: true,
    });
  el('provider-select').addEventListener('change', syncProvider);
  el('control-provider-select').onchange = () => {
    el('provider-select').value = el('control-provider-select').value;
    el('provider-select').dispatchEvent(new environment.Event('change'));
  };
  syncProvider();
  return {
    mount,
    unmount,
    clock,
    get current() {
      return active;
    },
  };
}
