// Delegar en el documento también cubre las filas que llegan después de la primera carga.
const rails =
  '.discovery-track,.rail,.cast-rail,.platform-selector,.phrase-chips,#episode-viewport[data-layout="grid"]';

export function mountRailDrag(doc) {
  const win = doc.defaultView;
  let gesture, frame, sliding, suppress;
  function stop() {
    if (frame) win.cancelAnimationFrame(frame);
    sliding?.classList.remove('rail-dragging');
    sliding = frame = null;
  }
  function cancel() {
    gesture = null;
    stop();
  }
  doc.addEventListener(
    'pointerdown',
    (e) => {
      cancel();
      suppress = null;
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.isPrimary === false) return;
      const row = e.target.closest?.(rails);
      if (!row || row.scrollWidth <= row.clientWidth || e.target.closest('input,select,textarea'))
        return;
      gesture = {
        row,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        left: row.scrollLeft,
        last: e.clientX,
        time: e.timeStamp,
        speed: 0,
      };
    },
    true,
  );
  doc.addEventListener(
    'dragstart',
    (e) => {
      if (gesture?.row.contains(e.target)) e.preventDefault();
    },
    true,
  );
  doc.addEventListener(
    'pointermove',
    (e) => {
      const g = gesture;
      if (!g || g.id !== e.pointerId) return;
      if (!(e.buttons & 1) || !g.row.isConnected) return cancel();
      const dx = e.clientX - g.x;
      if (!sliding) {
        if (Math.abs(dx) < 6) return;
        if (Math.abs(dx) < Math.abs(e.clientY - g.y)) return cancel();
        sliding = g.row;
        sliding.classList.add('rail-dragging');
        sliding.setPointerCapture?.(g.id);
      }
      g.row.scrollLeft = g.left - dx;
      g.speed = (g.last - e.clientX) / Math.max(8, e.timeStamp - g.time);
      g.last = e.clientX;
      g.time = e.timeStamp;
    },
    true,
  );
  doc.addEventListener(
    'pointerup',
    (e) => {
      const g = gesture;
      if (!g || g.id !== e.pointerId) return;
      gesture = null;
      if (!sliding) return;
      suppress = g.row;
      if (
        e.timeStamp - g.time > 80 ||
        doc.body.dataset.motion === 'off' ||
        win.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      )
        return stop();
      let speed = Math.max(-2, Math.min(2, g.speed));
      let last = win.performance.now();
      function coast(now) {
        const dt = Math.min(32, Math.max(1, now - last));
        last = now;
        speed *= Math.exp(-dt / 135);
        if (!g.row.isConnected || Math.abs(speed) < 0.05) return stop();
        g.row.scrollLeft += speed * dt;
        frame = win.requestAnimationFrame(coast);
      }
      frame = win.requestAnimationFrame(coast);
    },
    true,
  );
  doc.addEventListener(
    'click',
    (e) => {
      if (e.detail && suppress?.contains(e.target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      suppress = null;
    },
    true,
  );
  doc.addEventListener('pointercancel', cancel, true);
  win.addEventListener('blur', cancel);
}
