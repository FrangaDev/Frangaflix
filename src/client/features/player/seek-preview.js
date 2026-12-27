// Muestreo acotado del video ya decodificado. Nunca busca ni abre otra conexión.
export function createSeekPreview(video, output, clock) {
  const frames = new Map();
  const limit = output.ownerDocument.defaultView?.navigator?.deviceMemory <= 4 ? 32 : 96;
  let disabled = false,
    shown,
    previousLabel;
  function sample() {
    if (
      disabled ||
      output.ownerDocument.hidden ||
      video.paused ||
      video.seeking ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight
    )
      return;
    const slot = Math.floor(video.currentTime / 10);
    if (frames.has(slot)) return;
    try {
      const oldest = frames.size >= limit ? frames.keys().next().value : undefined;
      const canvas = frames.get(oldest)?.canvas ?? output.ownerDocument.createElement('canvas');
      if (oldest !== undefined) frames.delete(oldest);
      canvas.width = 160;
      canvas.height = Math.min(
        100,
        Math.max(1, Math.round((160 * video.videoHeight) / video.videoWidth)),
      );
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

      frames.set(slot, { canvas, time: video.currentTime });
    } catch {
      disabled = true;
    }
  }
  function show(ratio, duration) {
    const time = ratio * duration;
    output.hidden = false;
    const width = output.parentElement?.clientWidth || 0;
    const half = width ? Math.min(50, 9000 / width) : 25;
    output.style.left = 'clamp(' + half + '%, ' + ratio * 100 + '%, ' + (100 - half) + '%)';
    const label = clock(time);
    const slot = Math.floor(time / 10);
    const near = [frames.get(slot), frames.get(slot - 1), frames.get(slot + 1)]
      .filter((f) => f && Math.abs(f.time - time) <= 5)
      .sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))[0];
    if (label === previousLabel && near === shown) return;
    previousLabel = label;
    shown = near;
    output.textContent = label;
    if (near) output.prepend(near.canvas);
  }
  return {
    sample,
    show,
    destroy() {
      for (const { canvas } of frames.values()) canvas.width = 0;
      frames.clear();
      shown = undefined;
      output.textContent = '';
    },
  };
}
