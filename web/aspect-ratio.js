'use strict';
window.FxAspectRatio = (() => {
  const options = [
    ['auto', 'Auto (original)', 0],
    ['16:9', '16:9 (panorámico)', 16 / 9],
    ['4:3', '4:3 (estándar)', 4 / 3],
    ['21:9', '21:9 (ultrapanorámico)', 21 / 9],
    ['1:1', '1:1 (cuadrado)', 1],
  ];
  let video = null,
    observer = null;
  const value = () =>
    options.some(([id]) => id === window.FxPreferences.get('aspectRatio'))
      ? window.FxPreferences.get('aspectRatio')
      : 'auto';
  function dimensions(width, height, ratio) {
    if (!(width > 0 && height > 0 && ratio > 0)) return null;
    const w = Math.min(width, height * ratio);
    return { width: w, height: w / ratio };
  }
  function apply() {
    if (!video) return;
    const ratio = options.find(([id]) => id === value())[2],
      size = dimensions(video.parentElement?.clientWidth, video.parentElement?.clientHeight, ratio);
    if (!size) {
      for (const property of [
        'width',
        'height',
        'position',
        'left',
        'top',
        'transform',
        'object-fit',
      ])
        video.style.removeProperty(property);
      return;
    }
    Object.assign(video.style, {
      width: size.width + 'px',
      height: size.height + 'px',
      position: 'absolute',
      left: '50%',
      top: '50%',
      transform: 'translate(-50%, -50%)',
      objectFit: 'fill',
    });
  }
  function detach() {
    observer?.disconnect();
    observer = null;
    video = null;
  }
  function attach(target) {
    detach();
    video = target;
    if (window.ResizeObserver) {
      observer = new ResizeObserver(apply);
      observer.observe(target.parentElement);
    }
    apply();
  }
  function set(next) {
    window.FxPreferences.set('aspectRatio', options.some(([id]) => id === next) ? next : 'auto');
    apply();
    window.FxSettingsMenu?.refresh();
  }
  function render(container) {
    const current = value();
    container.replaceChildren();
    for (const [id, label] of options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'aspect-choice';
      button.setAttribute('role', 'menuitemradio');
      button.setAttribute('aria-checked', String(id === current));
      const text = document.createElement('span');
      text.textContent = label;
      const check = document.createElement('span');
      check.textContent = id === current ? '✓' : '';
      check.setAttribute('aria-hidden', 'true');
      button.append(text, check);
      button.onclick = () => {
        set(id);
        container.querySelector('[data-aspect=\"' + id + '\"]')?.focus();
      };
      button.dataset.aspect = id;
      container.append(button);
    }
    const hint = document.createElement('p');
    hint.className = 'quality-hint';
    hint.textContent =
      'Auto conserva las proporciones del video. Las otras opciones ajustan la imagen al formato elegido. Se aplica en este dispositivo; la TV administra el formato al transmitir.';
    container.append(hint);
  }
  return {
    attach,
    detach,
    set,
    value,
    render,
    dimensions,
    label: () => options.find(([id]) => id === value())[1],
  };
})();
