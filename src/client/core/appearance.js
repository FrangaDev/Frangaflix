const colors = {
  rojo: '#ff3155',
  violeta: '#aa83ff',
  azul: '#54b2ff',
  menta: '#43dcb4',
  oro: '#ffc15e',
};
const defaults = {
  color: 'rojo',
  size: 'normal',
  columns: 'auto',
  motion: 'normal',
  ambient: true,
  fast: false,
};
export function appearance(value) {
  const data = { ...defaults };
  for (const [key, choices] of Object.entries({
    color: Object.keys(colors),
    size: ['small', 'normal', 'large'],
    columns: ['auto', '4', '5', '6', '7', '8'],
    motion: ['off', 'soft', 'normal'],
  })) {
    if (choices.includes(value?.[key])) data[key] = value[key];
  }
  for (const key of ['ambient', 'fast'])
    if (typeof value?.[key] === 'boolean') data[key] = value[key];
  return data;
}
export function mountAppearance(account, win = window) {
  const doc = win.document,
    body = doc.body;
  win.setTimeout(() => body.classList.add('appearance-ready'), 850);
  const menu = doc.getElementById('account-dialog'),
    panel = doc.getElementById('appearance');
  const form = panel.querySelector('form');
  const open = doc.createElement('button');
  open.type = 'button';
  open.textContent = 'Apariencia';
  open.id = 'appearance-open';
  menu.querySelector('[data-account-logout]').before(open);
  let key;
  function apply(data) {
    for (const name of Object.keys(defaults)) {
      const field = form.elements.namedItem(name);
      if (field.type === 'checkbox') field.checked = data[name];
      else field.value = data[name];
    }
    body.style.setProperty('--cine', colors[data.color]);
    body.dataset.motion = data.fast ? 'off' : data.motion;
    body.dataset.size = data.size;
    body.dataset.columns = data.columns;
    body.style.setProperty('--columns', data.columns);
    body.classList.toggle('no-light', !data.ambient || data.fast);
    body.classList.toggle('lite', data.fast);
    form.elements.motion.disabled = form.elements.ambient.disabled = data.fast;
    win.dispatchEvent(new win.Event('frangaflix:appearance'));
  }
  function sync() {
    const id =
      account.mode === 'account' ? account.user?.id : account.mode === 'local' ? 'local' : null;
    open.hidden = !id;
    const next = id ? 'frangaflix-style:' + id : '';
    if (next === key) return;
    key = next;
    if (panel.open) panel.close();
    let saved;
    try {
      if (key) saved = JSON.parse(win.localStorage.getItem(key));
    } catch {
      saved = null;
    }
    apply(appearance(saved));
  }
  function save(data) {
    apply(data);
    try {
      if (key) win.localStorage.setItem(key, JSON.stringify(data));
      panel.querySelector('output').textContent = 'Guardado en este navegador.';
    } catch {
      panel.querySelector('output').textContent =
        'Cambios temporales. El navegador bloqueó el guardado.';
    }
  }
  form.onchange = () =>
    save(
      appearance(
        Object.fromEntries(
          Object.keys(defaults).map((name) => {
            const field = form.elements.namedItem(name);
            return [name, field.type === 'checkbox' ? field.checked : field.value];
          }),
        ),
      ),
    );
  form.querySelector('[data-defaults]').onclick = () => save(defaults);
  open.onclick = () => {
    menu.querySelector('[data-account-close]').click();
    panel.showModal();
  };
  win.addEventListener('frangaflix:library-updated', sync);
  account.ready.then(sync);
  sync();
  const scroll = () => body.classList.toggle('past-top', win.scrollY > 50);
  win.addEventListener('scroll', scroll, { passive: true });
  scroll();
  const halo = doc.createElement('canvas');
  halo.className = 'poster-halo';
  halo.width = 8;
  halo.height = 10;
  halo.setAttribute('aria-hidden', 'true');
  doc.addEventListener('pointerover', (event) => {
    if (
      event.pointerType !== 'mouse' ||
      body.classList.contains('no-light') ||
      body.classList.contains('tv-mode')
    )
      return;
    const wrap = event.target.closest?.('.card-wrap');
    if (!wrap || wrap.contains(halo)) return;
    const img = wrap.querySelector('.poster img');
    if (!img?.naturalWidth) return;
    halo.getContext('2d')?.drawImage(img, 0, 0, 8, 10);
    wrap.append(halo);
  });
  doc.addEventListener('pointerout', (event) => {
    const wrap = halo.parentElement;
    if (wrap && !wrap.contains(event.relatedTarget)) halo.remove();
  });
}
