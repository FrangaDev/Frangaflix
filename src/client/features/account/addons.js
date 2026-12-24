// @ts-check
import { personalAddons, visibleProvider } from '../../../shared/personal-addons.js';

export function mountAddons(dialog, { api, owner, changed }) {
  const document = dialog.ownerDocument;
  const toggle = dialog.querySelector('[data-account-addons]');
  const panel = document.createElement('section');
  panel.id = 'account-addons';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Administrar complementos');
  toggle.setAttribute('aria-controls', panel.id);
  toggle.setAttribute('aria-expanded', 'false');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.className = 'fine';
  panel.append(status);
  toggle.after(panel);

  let generation = 0,
    busy = false,
    loaded = false;
  const connected = new Set(),
    shared = new Set(),
    forms = [];
  function render() {
    for (const { id, state, input, submit, remove } of forms) {
      const inherited = shared.has(id);
      const active = connected.has(id) && !inherited;
      state.textContent = inherited
        ? 'Compartido por administración'
        : active
          ? 'Conectado'
          : 'Sin conectar';
      input.disabled = !loaded || busy;
      submit.disabled = !loaded || busy;
      submit.textContent = inherited ? 'Usar mi enlace' : active ? 'Actualizar enlace' : 'Conectar';
      remove.hidden = !active;
      remove.disabled = busy;
    }
  }
  async function request(input) {
    const user = owner(),
      attempt = ++generation;
    if (!user) return;
    busy = true;
    render();
    status.textContent = input ? 'Guardando…' : 'Cargando complementos…';
    try {
      const response = await api(
        'addons',
        input
          ? {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(input),
            }
          : {},
      );
      if (owner() !== user) return;
      if (input) changed();
      if (attempt !== generation) return;
      connected.clear();
      shared.clear();
      for (const id of response.shared || []) shared.add(id);
      for (const id of response.connected) connected.add(id);
      loaded = true;
      if (input) forms.find((form) => form.id === input.provider).input.value = '';
      status.textContent = input
        ? input.url === null
          ? 'Complemento desconectado.'
          : 'Complemento conectado.'
        : '';
    } catch (error) {
      if (attempt === generation && owner() === user) status.textContent = error.message;
    } finally {
      if (attempt === generation) {
        busy = false;
        render();
      }
    }
  }
  for (const [id, addon] of Object.entries(personalAddons)) {
    if (!visibleProvider(id)) continue;
    const form = document.createElement('form');
    form.className = 'account-addon';
    const top = document.createElement('div');
    top.className = 'account-addon-heading';
    const heading = document.createElement('strong');
    heading.textContent = addon.name;
    const state = document.createElement('span');
    state.className = 'fine';
    top.append(heading, state);
    const label = document.createElement('label');
    label.textContent = 'Enlace personal de ' + addon.name;
    const input = document.createElement('input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.required = true;
    input.maxLength = 3000;
    input.placeholder = 'Enlace de instalación';
    label.append(input);
    const actions = document.createElement('div');
    actions.className = 'account-addon-actions';
    const submit = document.createElement('button');
    submit.type = 'submit';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Desconectar';
    const website = document.createElement('a');
    website.href = addon.website;
    website.target = '_blank';
    website.rel = 'noopener noreferrer';
    website.textContent = 'Obtener enlace';
    actions.append(submit, remove, website);
    form.append(top, label, actions);
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!busy) void request({ provider: id, url: input.value.trim() });
    };
    remove.onclick = () => {
      if (!busy) void request({ provider: id, url: null });
    };
    forms.push({ id, state, input, submit, remove });
    panel.append(form);
  }

  function close() {
    generation++;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    connected.clear();
    shared.clear();
    loaded = busy = false;
    for (const { input } of forms) input.value = '';
    status.textContent = '';
  }
  toggle.onclick = () => {
    if (!panel.hidden) return close();
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    void request();
  };
  return { close };
}
