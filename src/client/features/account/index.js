import { mountUsage } from './usage.js';
// @ts-check
import { browserEnvironment } from '../../core/environment.js';
import { mountViewings } from './viewings.js';
import { mountAddons } from './addons.js';

/**
 * Crea una instancia aislada de Account.
 * @param {{passwords: any, onSettings?: (settings: {frameProxy: boolean}) => void}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createAccount(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const names = {
    'fran-cinema-favorites': 'favorites',
    'fran-cinema-history': 'history',
    'frangaflix-watched': 'watched',
  };
  const state = {
    mode: 'loading',
    user: null,
    records: {},
    pending: {},
    settings: { frameProxy: true },
    message: 'Comprobando sesión…',
  };
  const USER_ICON =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  let syncing = null,
    timer = null,
    retryTimer = null,
    generation = 0;
  const recordId = (collection, key) => collection + '|' + key;
  const load = (key) => {
    try {
      return JSON.parse(environment.localStorage.getItem(key));
    } catch {
      return null;
    }
  };
  const cacheKey = () => 'frangaflix-account-v1:' + state.user.id;
  const notify = () => {
    environment.window.dispatchEvent(new environment.Event('frangaflix:library-updated'));
    renderAccount();
  };
  function persist() {
    try {
      environment.localStorage.setItem(
        cacheKey(),
        JSON.stringify({ records: state.records, pending: state.pending }),
      );
      return true;
    } catch {
      state.message = 'Sin espacio local. Mantené esta pestaña abierta hasta sincronizar.';
      return false;
    }
  }
  function read(name, fallback = {}) {
    if (!names[name]) return load(name) || fallback;
    if (state.mode === 'local') return load(name) || fallback;
    if (state.mode !== 'account') return fallback;
    const collection = names[name],
      out = {};
    for (const record of Object.values(state.records))
      if (record.collection === collection && record.value !== null) out[record.key] = record.value;
    for (const operation of Object.values(state.pending))
      if (operation.collection === collection) {
        if (operation.value === null) delete out[operation.key];
        else out[operation.key] = operation.value;
      }
    // Return detached values: playback updates its history objects in place.
    return JSON.parse(JSON.stringify(out));
  }
  /** Ajustes globales que llegan con la sesión o que cambia un administrador. */
  function applySettings(settings) {
    if (typeof settings?.frameProxy !== 'boolean') return { ...state.settings };
    state.settings = { frameProxy: settings.frameProxy };
    dependencies.onSettings?.({ ...state.settings });
    return { ...state.settings };
  }
  function counts() {
    const history = Object.values(read('fran-cinema-history'));
    return {
      favorites: Object.keys(read('fran-cinema-favorites')).length,
      history: history.filter((item) => !item?.completed && !item?.dismissed).length,
      watched: Object.keys(read('frangaflix-watched')).length,
    };
  }
  function schedule(delay = 1000) {
    if (!timer)
      timer = environment.setTimeout(() => {
        timer = null;
        flush();
      }, delay);
  }
  function save(name, value) {
    if (!names[name]) {
      environment.localStorage.setItem(name, JSON.stringify(value));
      return;
    }
    if (state.mode === 'local') {
      environment.localStorage.setItem(name, JSON.stringify(value));
      return;
    }
    if (state.mode !== 'account') throw Error('Iniciá sesión antes de modificar tu biblioteca.');
    const collection = names[name],
      before = read(name),
      keys = new Set([...Object.keys(before), ...Object.keys(value)]);
    for (const key of keys) {
      const previous = before[key] ?? null,
        next = value[key] ?? null;
      if (JSON.stringify(previous) === JSON.stringify(next)) continue;
      const id = recordId(collection, key),
        old = state.pending[id];
      state.pending[id] = {
        collection,
        key,
        value: JSON.parse(JSON.stringify(next)),
        baseVersion: old?.baseVersion ?? state.records[id]?.version ?? 0,
        id: environment.crypto.randomUUID(),
      };
    }
    persist();
    renderAccount();
    schedule(collection === 'history' ? 15000 : 1000);
  }
  async function api(path, options = {}) {
    const response = await environment.fetch('/api/account/' + path, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      ...options,
      signal: environment.AbortSignal.timeout(12000),
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw Error('La sesión no respondió. Volvé a ingresar.');
    }
    if (!response.ok)
      throw Object.assign(Error(data.error || 'No se pudo sincronizar.'), {
        status: response.status,
        code: data.code,
      });
    return data;
  }
  function accept(records) {
    state.records = Object.fromEntries(
      records.map((record) => [recordId(record.collection, record.key), record]),
    );
  }
  let currentNotice = null;
  function showNotice(notice) {
    currentNotice = notice || null;
    const center = dialog?.querySelector('[data-notice-center]');
    if (center) {
      center.hidden = !notice || !state.user;
      center.querySelector('p').textContent = notice?.message || '';
      if (!notice) center.open = false;
    }
    const box = environment.document.querySelector?.('#global-notice');
    if (!box) return;
    box.hidden = true;
    if (!notice || !state.user) return;
    const key = 'fgx-notice:' + state.user.id;
    const revision = String(notice.revision);
    try {
      if (environment.localStorage.getItem(key) === revision) return;
    } catch {
      /* El cierre dura hasta recargar si no hay almacenamiento. */
    }
    box.querySelector('span').textContent = notice.message;
    box.querySelector('button').onclick = () => {
      box.hidden = true;
      try {
        environment.localStorage.setItem(key, revision);
      } catch {
        /* El cierre dura hasta recargar si no hay almacenamiento. */
      }
    };
    box.hidden = false;
  }
  function lock() {
    showNotice(null);
    generation++;
    state.mode = 'locked';
    state.sessionUnavailable = false;
    state.user = null;
    state.records = {};
    state.pending = {};
    state.message = 'Volvé a tu lista y seguí donde quedaste.';
    addons?.close();
    providersChanged();
    notify();
  }
  let lastSync = 0;
  async function sync(keepalive = false, presence = false) {
    if (state.mode !== 'account') return;
    const owner = state.user.id,
      epoch = generation;
    const current = () =>
      state.mode === 'account' && state.user?.id === owner && generation === epoch;
    const batch = [];
    let size = 0;
    for (const operation of Object.values(state.pending)) {
      const bytes = new environment.TextEncoder().encode(JSON.stringify(operation)).length;
      if (batch.length >= 20 || size + bytes > 45000) break;
      batch.push(operation);
      size += bytes;
    }
    try {
      const data = batch.length
        ? await api('library', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ operations: batch }),
            keepalive,
          })
        : await api(presence ? 'library?presence=1' : 'library');
      if (!current()) return;
      if ('announcement' in data && currentNotice?.revision !== data.announcement?.revision)
        showNotice(data.announcement);
      lastSync = environment.Date.now();
      accept(data.records);
      for (const operation of batch) {
        const id = recordId(operation.collection, operation.key);
        if (state.pending[id]?.id === operation.id) delete state.pending[id];
        else if (state.pending[id]) state.pending[id].baseVersion = state.records[id]?.version || 0;
      }
      state.message = data.conflicts?.length
        ? 'Se recuperaron cambios más recientes de otro dispositivo.'
        : Object.keys(state.pending).length
          ? 'Guardando cambios…'
          : 'Sincronizado';
      persist();
      notify();
      if (Object.keys(state.pending).length) schedule();
    } catch (error) {
      if (!current()) return;
      if (error.status === 401 || error.status === 403) {
        lock();
        return;
      }
      if (error.status >= 400 && error.status < 500) {
        state.message =
          'No se pudieron guardar algunos datos. Conservá el respaldo local y reintentá.';
        persist();
        renderAccount();
        return;
      }
      state.message =
        'Sin conexión a tu biblioteca. Los cambios quedan pendientes en este dispositivo.';
      persist();
      renderAccount();
      environment.clearTimeout(retryTimer);
      retryTimer = environment.setTimeout(() => flush(), 30000);
    }
  }
  function flush(keepalive = false, presence = false) {
    environment.clearTimeout(timer);
    timer = null;
    if (syncing) return syncing;
    syncing = sync(keepalive, presence).finally(() => {
      syncing = null;
    });
    return syncing;
  }
  async function initialize() {
    const attempt = ++generation;
    state.mode = 'loading';
    try {
      const { user, settings } = await api('session');
      if (attempt !== generation) return state.mode;
      state.user = user;
      applySettings(settings);
      showNotice(settings?.announcement);
      const cached = load(cacheKey());
      state.records = cached?.records || {};
      state.pending = cached?.pending || {};
      state.mode = 'account';
      providersChanged();
      state.message = 'Recuperando biblioteca…';
      await flush();
    } catch (error) {
      if (attempt !== generation) return state.mode;
      if (error.code === 'NOT_CONFIGURED') {
        state.mode = 'local';
        state.message = 'Sincronización pendiente de configurar. Datos solo en este navegador.';
      } else {
        state.mode = 'locked';
        state.sessionUnavailable = error.status !== 401;
        state.message =
          error.status === 401
            ? 'Volvé a tu lista y seguí donde quedaste.'
            : 'No se pudo comprobar la sesión. Reintentá antes de reproducir.';
      }
    }
    if (attempt !== generation) return state.mode;
    notify();
    if (state.mode === 'locked' && !dialog.open) openAccount();
    return state.mode;
  }
  let dialog, button, addons, viewings, usage;
  const providersChanged = () =>
    environment.window.dispatchEvent(new environment.Event('frangaflix:providers-updated'));
  function positionAccount() {
    if (!dialog.open) return;
    const rect = button.getBoundingClientRect(),
      gap = 8,
      edge = 12;
    const viewport = environment.window.visualViewport,
      width = viewport?.width || environment.window.innerWidth,
      height = viewport?.height || environment.window.innerHeight;
    const left = viewport?.offsetLeft || 0,
      top = viewport?.offsetTop || 0;
    const mobileDock =
      environment.document.defaultView
        .getComputedStyle(environment.document.body)
        .getPropertyValue('--mobile-dock-active')
        .trim() === '1';
    const anchorTop = mobileDock
      ? (button.closest('.header-controls')?.getBoundingClientRect().top ?? rect.top)
      : rect.top;
    if (dialog.classList.contains('login-panel')) {
      dialog.style.maxHeight = Math.max(120, height - edge * 2) + 'px';
      dialog.style.left = left + Math.max(edge, (width - dialog.offsetWidth) / 2) + 'px';
      dialog.style.top = top + Math.max(edge, (height - dialog.offsetHeight) / 2) + 'px';
      return;
    }
    dialog.style.maxHeight =
      (mobileDock
        ? Math.max(80, Math.min(height - edge * 2, anchorTop - top - edge - gap))
        : Math.max(120, height - edge * 2)) + 'px';
    dialog.style.left =
      Math.max(
        left + edge,
        Math.min(rect.right - dialog.offsetWidth, left + width - dialog.offsetWidth - edge),
      ) + 'px';
    dialog.style.top =
      Math.max(
        top + edge,
        Math.min(
          mobileDock ? anchorTop - gap - dialog.offsetHeight : rect.bottom + gap,
          top + height - dialog.offsetHeight - edge,
        ),
      ) + 'px';
  }
  function resetPasswordForm() {
    const form = dialog.querySelector('[data-account-password]');
    form.reset();
    form.hidden = true;
    dialog.querySelector('[data-account-password-status]').textContent = '';
  }
  function openAccount() {
    renderAccount();
    if (dialog.classList.contains('login-panel') && dialog.showModal) dialog.showModal();
    else dialog.show();
    button.setAttribute('aria-expanded', 'true');
    positionAccount();
    environment.window.dispatchEvent(new environment.Event('frangaflix:account-opened'));
  }
  function closeAccount(focus = false) {
    resetPasswordForm();
    const login = dialog.querySelector('[data-account-login]');
    login.elements.password.value = '';
    dependencies.passwords.resetVisibility?.(login);
    addons.close();
    viewings.close();
    usage.close();
    dialog.close();
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus();
  }

  function renderAccount() {
    if (!button) return;
    viewings?.refresh();
    usage?.refresh();
    const signedIn = state.mode === 'account',
      name = state.user?.username || '';
    button.setAttribute('aria-label', signedIn ? 'Tu cuenta: ' + name : 'Cuenta');
    button.title = signedIn ? name : 'Cuenta';
    button.classList.toggle('signed-in', signedIn);
    const login =
      state.mode === 'locked' && !environment.document.body.classList.contains('tv-mode');
    if (
      !login &&
      dialog.open &&
      dialog.classList.contains('login-panel') &&
      state.mode === 'account'
    )
      closeAccount(true);
    dialog.classList.toggle('login-panel', login);
    const heading = dialog.querySelector('h2');
    heading.tabIndex = -1;
    heading.toggleAttribute('autofocus', login);
    heading.textContent = login ? 'Iniciar sesión' : 'Tu cuenta';
    const status = dialog.querySelector('[data-account-status]');
    status.textContent = state.message;
    dialog.querySelector('[data-account-username]').textContent = name;
    dialog.querySelector('[data-account-avatar]').textContent = name.slice(0, 1).toUpperCase();
    dialog.querySelector('[data-account-role]').textContent = signedIn
      ? state.user?.isAdmin
        ? 'Administrador'
        : 'Usuario'
      : '';
    dialog.querySelector('[data-account-profile]').hidden = !signedIn;
    dialog.querySelector('[data-account-addons]').hidden = !signedIn;
    const stats = dialog.querySelector('[data-account-stats]');
    stats.hidden = !(signedIn || state.mode === 'local');
    if (!stats.hidden)
      for (const [key, value] of Object.entries(counts()))
        stats.querySelector('[data-stat="' + key + '"]').textContent = String(value);
    dialog.querySelector('[data-account-change-password]').hidden = state.mode !== 'account';
    if (state.mode !== 'account') resetPasswordForm();
    dialog.querySelector('[data-account-logout]').hidden = state.mode !== 'account';
    dialog.querySelector('[data-account-retry]').hidden = login && !state.sessionUnavailable;
    dialog.querySelector('[data-account-retry]').disabled = state.mode === 'loading';
    dialog.querySelector('[data-account-login]').hidden = state.mode !== 'locked';
  }
  function mount() {
    button = environment.document.createElement('button');
    button.id = 'account-button';
    button.type = 'button';
    button.className = 'account-icon-button';
    button.innerHTML = USER_ICON;
    button.setAttribute('aria-label', 'Cuenta');
    (
      environment.document.querySelector('.header-controls') ||
      environment.document.querySelector('header')
    ).append(button);
    dialog = environment.document.createElement('dialog');
    dialog.id = 'account-dialog';
    dialog.innerHTML =
      '<div class="modal-head"><h2>Tu cuenta</h2><button type="button" data-account-close aria-label="Cerrar cuenta">×</button></div><div class="account-profile" data-account-profile hidden><span class="account-avatar" data-account-avatar aria-hidden="true"></span><div><p data-account-username></p><p class="account-role" data-account-role></p></div></div><dl class="account-stats" data-account-stats hidden><div><dt>Mi lista</dt><dd data-stat="favorites">0</dd></div><div><dt>Seguir viendo</dt><dd data-stat="history">0</dd></div><div><dt>Vistos</dt><dd data-stat="watched">0</dd></div></dl><details data-notice-center hidden><summary>Anuncios de administración</summary><p></p></details><p data-account-status role="status" aria-live="polite"></p><p class="fine">Tu lista, capítulos vistos y progreso se sincronizan entre dispositivos con la misma cuenta.</p><button type="button" data-account-retry>Sincronizar ahora</button><button type="button" data-account-addons hidden>Administrar complementos</button><button type="button" data-account-change-password hidden>Cambiar contraseña</button><form data-account-password hidden>' +
      dependencies.passwords.field('currentPassword', 'Contraseña actual', 'current-password', 1) +
      dependencies.passwords.field('password', 'Nueva contraseña') +
      dependencies.passwords.field('confirmPassword', 'Repetir nueva contraseña') +
      '<p class="fine">Mínimo 6 caracteres. Al guardar, tendrás que volver a ingresar en tus dispositivos.</p><button type="submit" class="primary">Guardar contraseña</button><button type="button" data-account-password-cancel>Cancelar</button><p data-account-password-status role="status" aria-live="polite"></p></form><form data-account-login hidden><label>Usuario <input type="text" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="2" maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,31}"></label>' +
      dependencies.passwords.field('password', 'Contraseña', 'current-password', 1) +
      '<button type="submit" class="primary">Ingresar</button><p class="fine">¿Necesitás acceso? Pedile una cuenta al administrador.</p></form><button type="button" data-account-logout hidden>Cerrar sesión</button>';
    const wordmark = environment.document.createElement('div');
    wordmark.className = 'login-brand';
    wordmark.innerHTML = 'FRANGA<span>FLIX</span>';
    dialog.prepend(wordmark);
    showNotice(currentNotice);
    usage = mountUsage(dialog, environment, api, () =>
      state.mode === 'account' ? state.user.id : null,
    );
    viewings = mountViewings(dialog, environment, api, () =>
      state.mode === 'account' ? state.user.id : state.mode === 'local' ? 'local' : null,
    );
    addons = mountAddons(dialog, {
      api,
      owner: () => (state.mode === 'account' ? state.user.id : null),
      changed: providersChanged,
    });
    environment.document.body.append(dialog);
    button.setAttribute('aria-controls', 'account-dialog');
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    dialog.setAttribute('aria-labelledby', 'account-title');
    dialog.querySelector('h2').id = 'account-title';
    button.onclick = () => {
      if (dialog.open) {
        closeAccount();
        return;
      }
      openAccount();
    };
    dialog.querySelector('[data-account-close]').onclick = () => closeAccount(true);
    dialog.addEventListener('close', () =>
      button.setAttribute('aria-expanded', String(dialog.open)),
    );
    environment.document.addEventListener('pointerdown', (event) => {
      if (dialog.open && !dialog.contains(event.target) && !button.contains(event.target))
        closeAccount();
    });
    environment.document.addEventListener(
      'keydown',
      (event) => {
        if (dialog.open && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeAccount(true);
        }
      },
      true,
    );
    environment.document.addEventListener('focusin', (event) => {
      if (dialog.open && !dialog.contains(event.target) && !button.contains(event.target))
        closeAccount();
    });
    environment.window.addEventListener('resize', positionAccount);
    environment.window.addEventListener('scroll', positionAccount, true);
    environment.window.visualViewport?.addEventListener('resize', () =>
      environment.requestAnimationFrame(positionAccount),
    );
    environment.window.visualViewport?.addEventListener('scroll', () =>
      environment.requestAnimationFrame(positionAccount),
    );
    new environment.ResizeObserver(positionAccount).observe(dialog);
    dependencies.passwords.bind(dialog);
    const passwordForm = dialog.querySelector('[data-account-password]'),
      passwordStatus = dialog.querySelector('[data-account-password-status]');
    dialog.querySelector('[data-account-change-password]').onclick = () => {
      passwordForm.hidden = !passwordForm.hidden;
      if (!passwordForm.hidden) passwordForm.elements.currentPassword.focus();
      else resetPasswordForm();
    };
    dialog.querySelector('[data-account-password-cancel]').onclick = resetPasswordForm;
    dialog.addEventListener('close', () => {
      resetPasswordForm();
      addons.close();
    });
    passwordForm.onsubmit = async (event) => {
      event.preventDefault();
      if (state.mode !== 'account' || !dependencies.passwords.matches(passwordForm)) return;
      const owner = state.user.id,
        submit = passwordForm.querySelector('[type="submit"]');
      submit.disabled = true;
      passwordStatus.textContent = 'Guardando…';
      try {
        await flush();
        if (state.mode !== 'account' || state.user.id !== owner) return;
        if (Object.keys(state.pending).length)
          throw Error('Quedan cambios sin sincronizar. Reintentá antes de cambiar la contraseña.');
        await api('password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentPassword: passwordForm.elements.currentPassword.value,
            password: passwordForm.elements.password.value,
            confirmPassword: passwordForm.elements.confirmPassword.value,
          }),
        });
        if (state.mode !== 'account' || state.user.id !== owner) return;
        lock();
        state.message = 'Contraseña actualizada. Volvé a ingresar.';
        renderAccount();
      } catch (error) {
        passwordStatus.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    };
    const loginForm = dialog.querySelector('[data-account-login]');
    loginForm.onsubmit = async (event) => {
      event.preventDefault();
      const submit = loginForm.querySelector('button[type="submit"]');
      if (submit.disabled) return;
      submit.textContent = 'Ingresando…';
      submit.disabled = true;
      try {
        await api('login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: loginForm.elements.username.value,
            password: loginForm.elements.password.value,
          }),
        });
        loginForm.elements.password.value = '';
        dependencies.passwords.resetVisibility?.(loginForm);
        await initialize();
      } catch (error) {
        state.message = error.message;
        renderAccount();
      } finally {
        submit.disabled = false;
        submit.textContent = 'Ingresar';
      }
    };
    dialog.querySelector('[data-account-logout]').onclick = async () => {
      await flush();
      if (Object.keys(state.pending).length) {
        state.message = 'Quedan cambios sin sincronizar. Reintentá antes de cerrar sesión.';
        renderAccount();
        return;
      }
      try {
        await api('logout', { method: 'POST' });
        lock();
        loginForm.reset();
      } catch {
        state.message = 'No se pudo cerrar la sesión. Reintentá.';
        renderAccount();
      }
    };
    dialog.querySelector('[data-account-retry]').onclick = () =>
      state.mode === 'account' ? flush() : initialize();
    renderAccount();
  }
  mount();
  environment.window.addEventListener('online', () =>
    state.mode === 'account' ? flush() : initialize(),
  );
  environment.window.addEventListener('focus', () => {
    if (state.mode === 'account') flush();
  });
  environment.setInterval(() => {
    if (environment.document.hidden || state.mode !== 'account') return;
    // Si ya se sincronizó el progreso, solo renovar la presencia.
    if (environment.Date.now() - lastSync < 45000) {
      const owner = state.user.id;
      void api('session')
        .then(({ user, settings }) => {
          if (
            owner === user?.id &&
            owner === state.user?.id &&
            currentNotice?.revision !== settings?.announcement?.revision
          )
            showNotice(settings?.announcement);
        })
        .catch(() => {
          /* Se vuelve a consultar con la sesión. */
        });
    } else void flush(false, true);
  }, 60000);
  const ready = initialize();
  return {
    ready,
    recordViewing: viewings.record,
    trends: () => api('trends'),
    reportUsage(data) {
      if (state.mode === 'account' && state.user.id === data.owner)
        return api('usage', {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
    },
    read,
    save,
    flush,
    refreshSession: initialize,
    applySettings,
    handles: (name) => Object.hasOwn(names, name),
    get settings() {
      return { ...state.settings };
    },
    get mode() {
      return state.mode;
    },
    get user() {
      return state.user;
    },
  };
}

export { createAccountAdmin } from './admin.js';
export { createPasswords } from './passwords.js';
