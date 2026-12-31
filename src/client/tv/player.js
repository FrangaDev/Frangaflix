let library;
function load() {
  if (!library)
    library = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/vendor/hls.min.js';
      script.onload = () => resolve(window.Hls);
      script.onerror = () => {
        library = null;
        reject(Error('No se pudo cargar el reproductor HLS.'));
      };
      document.head.append(script);
    });
  return library;
}
export function makePlayer(api, started, prefix = '', ended = () => {}) {
  const get = (id) => document.getElementById(prefix + id),
    video = get('video'),
    status = get('video-status');
  let hls,
    serial = 0,
    current;
  function message(text) {
    status.hidden = !text;
    status.textContent = text;
  }
  function stop() {
    serial++;
    video.onerror = video.onplaying = null;
    hls?.destroy();
    hls = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.hidden = true;
    get('standby').hidden = false;
    get('playing').hidden = true;
    message('');
    current = null;
    ended();
  }
  async function play(item) {
    if (current === item && !video.hidden && !video.error && status.hidden) {
      if (video.paused)
        video.play().catch(() => message('Usá el control del video para continuar.'));
      else
        get('screen')
          .requestFullscreen?.()
          .catch(() => {});
      return;
    }
    stop();
    const id = serial;
    current = item;
    message('Conectando con ' + item.name + '…');
    try {
      const { url } = await api(null, '?play=' + item.id + (prefix ? '&dual=1' : ''));
      if (id !== serial) return;
      const native = video.canPlayType('application/vnd.apple.mpegurl'),
        file = /\.(mp4|webm|ogg)(\?|$)/i.test(url);
      const Hls = !native && !file ? await load() : null;
      if (id !== serial) return;
      get('standby').hidden = true;
      video.hidden = false;
      let confirmed = false;
      const failed = () => {
        if (id === serial) {
          stop();
          message('Señal no disponible. Revisá el formato y los permisos de reproducción web.');
        }
      };
      video.onerror = failed;
      video.onplaying = () => {
        if (id !== serial) return;
        message('');
        get('playing').textContent = '●  ' + item.name;
        get('playing').hidden = false;
        if (!confirmed) {
          confirmed = true;
          started(item);
        }
      };
      const begin = () => {
        if (id === serial)
          video.play().catch(() => {
            if (id === serial) message('Presioná ▶ en el video para comenzar.');
          });
      };
      if (Hls?.isSupported()) {
        hls = new Hls({ maxBufferLength: 20, backBufferLength: 30 });
        hls.on(Hls.Events.ERROR, (_, e) => {
          if (e.fatal) failed();
        });
        hls.on(Hls.Events.MANIFEST_PARSED, begin);
        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        video.src = url;
        begin();
      }
    } catch (e) {
      if (id === serial) {
        stop();
        message(e.message);
      }
    }
  }
  window.addEventListener('pagehide', stop);
  return { play, stop };
}
