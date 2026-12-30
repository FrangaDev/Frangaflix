// El PiP de video puede omitir las pistas WebVTT al componer la imagen.
export function floatingPlayer(host, video, layout) {
  const api = host.documentPictureInPicture;
  let close,
    pending = false,
    disposed = false;
  async function toggle() {
    if (close) {
      close();
      return true;
    }
    if (!api?.requestWindow || !video.parentNode) return false;
    if (pending) return true;
    pending = true;
    try {
      const win = await api.requestWindow({ width: 480, height: 270 });
      if (disposed || !video.parentNode) {
        win.close();
        return true;
      }
      const original = video.ownerDocument;
      const marker = original.createComment('Minirreproductor');
      const controls = video.controls;
      const doc = win.document;
      const appearance = original.getElementById('native-caption-appearance');
      const style = doc.createElement('style');
      const update = () => {
        style.textContent =
          'html,body,video{width:100%;height:100%;margin:0;background:black;display:block;object-fit:contain}body{container-type:inline-size}video::cue{color:white;background:#000b;font-size:clamp(14px,3.5vw,28px)}' +
          (appearance?.textContent || '');
      };
      const observer = appearance && new host.MutationObserver(update);
      function restore() {
        if (!close) return;
        close = null;
        observer?.disconnect();
        win.removeEventListener('pagehide', restore);
        video.controls = controls;
        marker.replaceWith(video);
        if (!disposed) layout();
      }
      close = () => {
        restore();
        win.close();
      };
      try {
        doc.body.id = 'player';
        doc.head.append(style);
        update();
        observer?.observe(appearance, { childList: true, subtree: true, characterData: true });
        video.before(marker);
        win.addEventListener('pagehide', restore);
        doc.body.append(video);
        video.controls = true;
        layout();
        return true;
      } catch (error) {
        close?.();
        throw error;
      }
    } finally {
      pending = false;
    }
  }
  return {
    toggle,
    destroy() {
      disposed = true;
      close?.();
    },
  };
}
