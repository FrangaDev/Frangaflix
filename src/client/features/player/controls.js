import { floatingPlayer } from './floating.js';
import { skipAt, createChapterLookup } from './chapters.js';
// @ts-check
import { createSeekPreview } from './seek-preview.js';
import { browserEnvironment } from '../../core/environment.js';

import { captionFontSize } from './caption-wrap.js';
import { playerIcon as icon } from './player-icons.js';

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
  const lookup = createChapterLookup(environment);
  let active = null,
    sleepTimer,
    deadline = 0;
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
  function mount(v, media, episode, resumeAt = 0, { native = false } = {}) {
    unmount();
    const shell = el('player-shell'),
      stage = el('player');
    const root = environment.document.createElement('div');
    root.className = 'fx-chrome';
    const playIcons = icon('play') + icon('pause');
    root.innerHTML = `
      <div class="fx-surface" aria-hidden="true"></div>
      <div class="fx-shade"></div>
      <div class="fx-resume" hidden>
        <span>Reanudado en <strong class="fx-resume-time"></strong></span>
        <span aria-hidden="true">•</span>
        <button class="fx-restart">Empezar desde el principio</button>
        <button class="fx-resume-close" aria-label="Cerrar aviso de reanudación">${icon('close')}</button>
      </div>
      <div class="fx-top"><strong class="fx-title"></strong></div>
      <div class="fx-center">
        <button class="fx-back" aria-label="Retroceder diez segundos">${icon('back')}<small aria-hidden="true">10</small></button>
        <button class="fx-toggle fx-main-play" aria-label="Reproducir">${playIcons}</button>
        <button class="fx-forward" aria-label="Avanzar diez segundos">${icon('forward')}<small aria-hidden="true">10</small></button>
      </div>
      <div class="fx-busy" hidden><span class="fx-spinner"></span><span class="fx-busy-text">Cargando video…</span></div>
      <div class="fx-feedback" role="status" hidden></div>
      <button class="fx-skip" hidden></button><div class="fx-bottom"><div class="fx-finish"></div>
        <div class="fx-seek-row">
          <div class="fx-track"><output class="fx-seek-preview" hidden></output><input class="fx-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Posición del video" disabled></div>
          <span class="fx-reserve" hidden></span><button class="fx-time" aria-label="Mostrar tiempo restante">0:00 / 0:00</button>
        </div>
        <div class="fx-button-row">
          <div class="fx-transport">
            <button class="fx-toggle fx-small-play" aria-label="Reproducir">${playIcons}</button>
            <button class="fx-mute" aria-label="Silenciar">${icon('volume')}${icon('mute')}</button>
            <input class="fx-volume" type="range" min="0" max="100" step="1" aria-label="Volumen">
          </div>
          <div class="fx-tools">
            <button class="fx-previous" aria-label="Episodio anterior" title="Episodio anterior">${icon('next')}</button>
            <button class="fx-next"  aria-label="Siguiente episodio" title="Siguiente episodio">${icon('next')}</button>
            <button class="fx-menu" aria-label="Calidad, audio y subtítulos" title="Ajustes" aria-controls="player-settings-panel" aria-expanded="false">${icon('settings')}</button>
            <button class="fx-cinema" aria-label="Modo cine" title="Modo cine">${icon('cinema')}</button>
            <button class="fx-cast" aria-label="Transmitir a TV" title="Transmitir a TV">${icon('cast')}</button>
            <button class="fx-pip" aria-label="Imagen en imagen" title="Imagen en imagen" hidden>${icon('pip')}</button>
            <button class="fx-fullscreen" aria-label="Pantalla completa" title="Pantalla completa">${icon('fullscreen')}</button>
          </div>
        </div>
      </div>`;
    stage.append(root);
    shell.classList.add('custom-player');
    v.controls = false;
    v.tabIndex = 0;
    const playback = () => dependencies.cast?.target?.(v) || v;
    const q = (selector) => root.querySelector(selector),
      controller = new environment.AbortController(),
      listen = (target, name, handler, options = {}) =>
        target.addEventListener(name, handler, { ...options, signal: controller.signal });
    if (!native && media.backdrop) {
      const art = environment.document.createElement('img');
      art.className = 'fx-loading-art';
      art.alt = '';
      art.src = media.backdrop;
      art.onerror = () => art.remove();
      root.prepend(art);
      listen(v, 'playing', () => art.remove(), { once: true });
      if (v.readyState >= 2 && !v.paused) art.remove();
    }
    const preview = createSeekPreview(v, q('.fx-seek-preview'), clock);
    if (!native)
      listen(v, 'timeupdate', () => {
        if (playback() === v) preview.sample();
      });
    const skip = q('.fx-skip'),
      finish = q('.fx-finish'),
      sleep = el('fx-sleep');
    if (sleep) {
      for (const option of sleep.querySelectorAll('option[value^="episodes"]'))
        option.hidden = media.type !== 'tv';
      if (media.type !== 'tv' && sleep.dataset.duration?.startsWith('episodes'))
        sleep.dataset.duration = '0';
      sleep.value =
        deadline ||
        sleep.dataset.duration === 'end' ||
        sleep.dataset.duration?.startsWith('episodes')
          ? String(sleep.dataset.duration)
          : '0';
      listen(sleep, 'change', () => {
        environment.clearTimeout(sleepTimer);
        sleep.dataset.duration = sleep.value;
        deadline = Number(sleep.value) ? environment.Date.now() + Number(sleep.value) * 60000 : 0;
        if (deadline)
          sleepTimer = environment.setTimeout(
            () => {
              deadline = 0;
              sleep.value = '0';
              if (!el('next-episode-prompt')?.hidden) el('next-episode-cancel')?.click();
              active?.sleep();
            },
            Number(sleep.value) * 60000,
          );
        update();
      });
    }
    const toolbar = q('.fx-bottom'),
      center = q('.fx-center');
    if (native) {
      q('.fx-transport').prepend(q('.fx-back'), q('.fx-forward'));
      q('.fx-cast').hidden = true;
    }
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
    q('.fx-previous').hidden =
      media.type !== 'tv' || (episode?.season === 1 && episode?.episode === 1);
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
    const countdown = environment.document.createElement('span');
    countdown.className = 'fx-skip-countdown';
    countdown.setAttribute('aria-hidden', 'true');
    const skipDelay = 4000;
    let countdownAnimation;
    let skipTimer,
      skipKey = '';
    function positionSkip() {
      if (!root.clientWidth || !toolbar.offsetHeight) return;
      const edge = root.clientWidth - toolbar.offsetLeft - toolbar.offsetWidth;
      skip.style.setProperty('--skip-edge', edge + 'px');
      skip.style.setProperty('--skip-above', root.clientHeight - toolbar.offsetTop + 12 + 'px');
    }
    function cancelCountdown() {
      if (!countdownAnimation) return;
      // Cambiar de tramo o recuperar los controles interrumpe la animación.
      countdownAnimation.finished?.catch(() => {});
      countdownAnimation.cancel();
      countdownAnimation = null;
    }
    function revealSkip(idle) {
      environment.clearTimeout(skipTimer);
      cancelCountdown();
      skip.classList.remove('skip-resting');
      if (idle && skipKey) {
        if (!environment.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
          countdownAnimation = countdown.animate?.(
            [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
            { duration: skipDelay, easing: 'linear', fill: 'forwards' },
          );
        skipTimer = environment.setTimeout(() => {
          if (!disposed && shell.classList.contains('fx-idle')) skip.classList.add('skip-resting');
        }, skipDelay);
      }
    }
    function show() {
      if (shell.classList.contains('fx-idle')) revealSkip(false);
      shell.classList.remove('fx-idle');
      layoutCaptions();
      environment.clearTimeout(hideTimer);
      if (!native && !playback().paused && el('player-settings-panel').hidden)
        hideTimer = environment.setTimeout(() => {
          if (
            !seeking &&
            !(keyboardFocus && root.contains(environment.document.activeElement)) &&
            el('player-settings-panel').hidden &&
            el('server-toggle')?.getAttribute('aria-expanded') !== 'true' &&
            !playback().paused
          ) {
            shell.classList.add('fx-idle');
            revealSkip(true);
            layoutCaptions();
          }
        }, 3200);
    }
    function setBusy(message) {
      q('.fx-busy-text').textContent = message || '';
      q('.fx-busy').hidden = !message;
    }
    let pendingSeek = null;
    function jump(at) {
      if (pendingSeek && playback() === v) {
        pendingSeek.time = at;
        pendingSeek.redirect(at);
        update();
      } else playback().currentTime = at;
    }
    function seek(seconds) {
      const pending = playback() === v && pendingSeek;
      const end =
        pending?.duration ||
        (Number.isFinite(playback().duration) ? playback().duration : Infinity);
      jump(clamp((pending?.time ?? playback().currentTime) + seconds, 0, end));
      if (!environment.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        q(seconds > 0 ? '.fx-forward' : '.fx-back').animate?.(
          [{ scale: '1' }, { scale: '1.22' }, { scale: '1' }],
          { duration: 260 },
        );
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
      q('.fx-volume').style.setProperty('--volume-fill', q('.fx-volume').value + '%');
      const muted = playback().muted || playback().volume === 0;
      q('.fx-mute').toggleAttribute('data-muted', muted);
      q('.fx-mute').setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
    }
    function layoutCaptions() {
      const tracks = Array.from(v.textTracks || []).filter(
        (track) => track.mode === 'showing' && track.cues?.length,
      );
      if (!tracks.length) {
        root.classList.remove('fx-caption-over-center');
        return;
      }
      const vertical = Number(dependencies.captions?.getVertical?.() ?? 84);
      const preferredLine = clamp(vertical, 8, 88);
      const preferredAlign = vertical >= 70 ? 'end' : vertical <= 30 ? 'start' : 'center';
      let safeLine = Infinity;
      let lineHeight = 0;
      let centerTop = Infinity;
      let centerBottom = -Infinity;
      const videoBox = v.getBoundingClientRect();
      if (videoBox.height > 0 && videoBox.width > 0) {
        const size = dependencies.captions?.getAppearance?.().size ?? 26;
        const font = Math.max(16, captionFontSize(videoBox.width, size));
        lineHeight = ((font * 1.4) / videoBox.height) * 100;
        safeLine = 100 - (4 / videoBox.height) * 100;
        if (v.ownerDocument === environment.document && !shell.classList.contains('fx-idle')) {
          const barBox = toolbar.getBoundingClientRect();
          if (barBox.height > 0 && barBox.top < videoBox.bottom) {
            safeLine = Math.min(
              safeLine,
              ((barBox.top - 8 - videoBox.top) / videoBox.height) * 100,
            );
            const centerBox = center.getBoundingClientRect();
            centerTop = ((centerBox.top - videoBox.top) / videoBox.height) * 100;
            centerBottom = ((centerBox.bottom - videoBox.top) / videoBox.height) * 100;
          }
        }
      }
      let captionsOverCenter = false;
      for (const track of tracks) {
        const activeCues = Array.from(track.activeCues || []);
        let relayoutActiveCues = false;
        for (const cue of Array.from(track.cues)) {
          // Chromium puede usar la línea porcentual como borde superior aun con lineAlign=end.
          const height = lineHeight ? lineHeight * (cue.text?.split('\n').length ?? 1) : 0;
          const line = Math.min(preferredLine, Math.max(0, safeLine - height));
          const lineAlign = line === preferredLine ? preferredAlign : 'start';
          if (activeCues.includes(cue)) {
            if (line !== cue.line || lineAlign !== cue.lineAlign) relayoutActiveCues = true;
            if (line < preferredLine && line < centerBottom && line + height > centerTop)
              captionsOverCenter = true;
          }
          cue.snapToLines = false;
          cue.line = line;
          cue.lineAlign = lineAlign;
          cue.position = 50;
          cue.positionAlign = 'center';
          cue.size = 88;
          cue.align = 'center';
        }
        // Chromium puede conservar la posición anterior de un subtítulo que ya está en pantalla.
        if (relayoutActiveCues) {
          track.mode = 'hidden';
          track.mode = 'showing';
        }
      }
      root.classList.toggle('fx-caption-over-center', captionsOverCenter);
    }
    let extra;
    function updateSkip(time, duration) {
      const chapter =
        skipAt(v, episode, time, duration) || (extra && skipAt({}, extra, time, duration));
      const nextKey = chapter ? chapter.label + ':' + chapter.end : '';
      if (nextKey === skipKey) return;
      skipKey = nextKey;
      skip.hidden = !chapter;
      if (chapter) {
        positionSkip();
        skip.textContent = chapter.label;
        skip.append(countdown);
        skip.onclick = () => jump(chapter.end);
      } else skip.onclick = null;
      revealSkip(shell.classList.contains('fx-idle'));
    }
    function update() {
      layoutCaptions();
      const pending = playback() === v && pendingSeek;
      const duration =
          pending?.duration ||
          (Number.isFinite(playback().duration) && playback().duration > 0
            ? playback().duration
            : 0),
        time =
          pending?.time ?? (Number.isFinite(playback().currentTime) ? playback().currentTime : 0);
      updateSkip(time, duration);
      const ends = duration
        ? new environment.Date(
            environment.Date.now() +
              (Math.max(0, duration - time) * 1000) / (playback().playbackRate || 1),
          ).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
        : '';
      finish.textContent =
        (ends ? 'Termina a las ' + ends : '') +
        (deadline
          ? ' · Pausa en ' +
            Math.max(1, Math.ceil((deadline - environment.Date.now()) / 60000)) +
            ' min'
          : sleep?.value?.startsWith('episodes')
            ? ' · Pausa tras ' + sleep.value.slice(-1) + ' episodios'
            : sleep?.value === 'end'
              ? ' · Pausa al finalizar'
              : '');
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
      q('.fx-seek').style.setProperty('--fx-played', played + '%');
      q('.fx-seek').style.setProperty('--fx-loaded', loaded + '%');
      const reserve = q('.fx-reserve');
      reserve.hidden = !(buffered > time);
      reserve.textContent = 'Búfer ' + Math.floor(Math.max(0, buffered - time)) + ' s';
      q('.fx-time').textContent =
        clock(time) +
        ' / ' +
        (remaining ? '-' + clock(Math.max(0, duration - time)) : clock(duration));
      for (const button of root.querySelectorAll('.fx-toggle')) {
        button.toggleAttribute('data-playing', !playback().paused);
        button.setAttribute('aria-label', playback().paused ? 'Reproducir' : 'Pausar');
      }
      q('.fx-pip').hidden =
        native ||
        dependencies.cast?.isRemote?.(v) ||
        (!environment.window.documentPictureInPicture?.requestWindow &&
          !environment.document.pictureInPictureEnabled &&
          !v.webkitSupportsPresentationMode?.('picture-in-picture'));
    }
    function alignSettings() {
      const panel = el('player-settings-panel');
      if (panel.hidden || !shell.clientHeight) return;
      const frame = shell.getBoundingClientRect();
      const bar = toolbar.getBoundingClientRect();
      if (!bar.height) return;
      const bottom = frame.top + shell.clientTop + shell.clientHeight - bar.top;
      const right = frame.left + shell.clientLeft + shell.clientWidth - bar.right;
      panel.style.setProperty('--toolbar-top', Math.round(bottom) + 'px');
      panel.style.setProperty('--toolbar-right', Math.round(right) + 'px');
    }
    function openSettings(section) {
      el('player-settings-panel').hidden = false;
      el('player-settings').setAttribute('aria-expanded', 'true');
      q('.fx-menu').setAttribute('aria-expanded', 'true');
      if (section === 'subtitle-tools') dependencies.settings?.showPane('subtitles');
      else if (dependencies.settings?.reopen) dependencies.settings.reopen();
      else dependencies.settings?.showHub();
      alignSettings();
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
    listen(q('.fx-previous'), 'click', () => el('previous-episode')?.click());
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
      jump(0);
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
      const duration = pendingSeek?.duration || playback().duration;
      if (Number.isFinite(duration))
        jump(clamp((Number(q('.fx-seek').value) / 1000) * duration, 0, duration));
      q('.fx-seek-preview').hidden = true;
      show();
    }
    listen(q('.fx-seek'), 'pointermove', (event) => {
      const range = event.currentTarget;
      if (seeking || range.disabled || event.pointerType === 'touch') return;
      const rect = range.getBoundingClientRect();
      if (rect.width)
        preview.show(
          clamp((event.clientX - rect.left) / rect.width, 0, 1),
          pendingSeek?.duration || playback().duration,
        );
    });
    listen(q('.fx-seek'), 'pointerleave', () => {
      if (!seeking) q('.fx-seek-preview').hidden = true;
    });
    listen(q('.fx-seek'), 'pointerdown', () => {
      seeking = true;
      show();
    });
    listen(q('.fx-seek'), 'input', () => {
      seeking = true;
      preview.show(
        Number(q('.fx-seek').value) / 1000,
        pendingSeek?.duration || playback().duration,
      );
      show();
    });
    listen(q('.fx-seek'), 'change', commit);
    listen(q('.fx-seek'), 'pointercancel', () => {
      seeking = false;
      q('.fx-seek-preview').hidden = true;
      update();
    });
    const surface = q('.fx-surface');
    listen(surface, 'pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      const rect = surface.getBoundingClientRect();
      gesture = {
        x: e.clientX,
        y: e.clientY,
        height: rect.height,
        left: e.clientX < rect.left + rect.width / 2,
        volume: playback().volume,
        brightness,
        moved: false,
      };
      surface.setPointerCapture?.(e.pointerId);
    });
    listen(surface, 'pointermove', (e) => {
      if (!gesture) return;
      const dx = e.clientX - gesture.x,
        dy = gesture.y - e.clientY;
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
      positionSkip();
      q('.fx-fullscreen').setAttribute(
        'aria-label',
        environment.document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa',
      );
      show();
    });
    listen(v, 'enterpictureinpicture', () => announce('Imagen en imagen activada'));
    listen(v, 'leavepictureinpicture', show);
    const floating = floatingPlayer(environment.window, v, layoutCaptions);
    async function pip() {
      try {
        if (environment.document.pictureInPictureElement)
          await environment.document.exitPictureInPicture();
        else if (await floating.toggle()) return;
        else if (v.requestPictureInPicture) await v.requestPictureInPicture();
        else if (v.webkitSetPresentationMode) v.webkitSetPresentationMode('picture-in-picture');
        else announce('Este navegador no admite imagen en imagen.');
      } catch {
        announce('Iniciá el video y volvé a probar imagen en imagen.');
      }
    }
    const captionResize = environment.ResizeObserver
      ? new environment.ResizeObserver(() => {
          layoutCaptions();
          alignSettings();
          positionSkip();
        })
      : null;
    captionResize?.observe(v);
    captionResize?.observe(toolbar);
    captionResize?.observe(shell);
    syncProvider();
    const api = {
      video: v,
      setPendingSeek(time, redirect) {
        pendingSeek =
          time === null
            ? null
            : {
                time,
                redirect,
                duration: pendingSeek?.duration || (Number.isFinite(v.duration) ? v.duration : 0),
              };
        update();
      },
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
      sleep() {
        playback().pause();
        announce('Temporizador finalizado');
        show();
        update();
      },
      destroy() {
        floating.destroy();
        preview.destroy();
        disposed = true;
        controller.abort();
        captionResize?.disconnect();
        environment.clearTimeout(skipTimer);
        cancelCountdown();
        environment.clearTimeout(hideTimer);
        environment.clearTimeout(feedbackTimer);
        environment.clearTimeout(resumeTimer);
        root.remove();
        v.style.filter = '';
      },
    };
    active = api;
    const summary = el('episode-marks');
    if (summary) {
      summary.hidden = media.type !== 'tv' || native || !episode;
      summary.open = false;
    }
    const report = (message) => {
      const p = summary?.querySelector('p');
      if (p) p.textContent = message;
    };
    if (media.type === 'tv' && episode && !native) {
      let requested = false;
      function loadMarks() {
        if (disposed || requested) return;
        const valid = (id) => /^tt\d{5,12}$/.test(id || '');
        const imdb =
          [dependencies.metadata?.get?.(media)?.imdb, media.imdb].find(valid) ||
          dependencies.seriesId?.(media);
        if (!valid(imdb)) {
          report('Falta identificar la serie en IMDb.');
          return;
        }
        requested = true;
        report('Buscando marcas de IntroDB…');
        void lookup(imdb, Number(episode.season), Number(episode.episode), controller.signal).then(
          (marks) => {
            if (disposed) return;
            if (!marks) {
              report('No se pudo consultar IntroDB.');
              return;
            }
            const spans = Object.entries({ recap: 'Resumen', intro: 'Intro', credits: 'Créditos' })
              .filter(([type]) => marks[type])
              .map(
                ([type, label]) =>
                  label + ' ' + clock(marks[type].start) + ' – ' + clock(marks[type].end),
              );
            report(spans.join(' · ') || 'IntroDB no tiene marcas para este episodio.');
            extra = marks;
            const target = playback();
            updateSkip(
              target === v && pendingSeek ? pendingSeek.time : target.currentTime,
              target === v && pendingSeek ? pendingSeek.duration : target.duration,
            );
          },
        );
      }
      loadMarks();
      if (!requested) {
        listen(v, 'loadedmetadata', loadMarks);
        listen(v, 'playing', loadMarks);
      }
    }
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
