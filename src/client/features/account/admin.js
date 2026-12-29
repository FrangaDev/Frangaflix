import { mountCollectionSettings } from './collection-settings.js';
import { directory } from './directory.js';
import { dashboard } from './dashboard.js';
// @ts-check
import { mountCatalogSettings } from './catalog-settings.js';
import { framePlaybackPaused, featuredProviders } from '../../../shared/frame-providers.js';
import { personalAddons } from '../../../shared/personal-addons.js';
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de AccountAdmin.
 * @param {{account: any, passwords: any, diagnostics?: () => Record<string, any>}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createAccountAdmin(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const account = environment.document.getElementById('account-dialog');
  if (!account || !dependencies.account) return {};
  const DIAGNOSTIC_ROWS = 6;
  const LAYER_NAMES = { direct: 'directa', signed: 'Frangaflix', frame: 'FrameXTV' };
  const panel = environment.document.createElement('section');
  panel.className = 'account-admin';
  panel.hidden = true;
  panel.innerHTML =
    '<h3>Administración</h3><label class="account-switch"><input type="checkbox" role="switch" data-frame-switch><span>Usar FrameXTV como respaldo de video</span></label><p class="fine" data-frame-status role="status" aria-live="polite"></p><label class="account-switch"><input type="checkbox" role="switch" checked disabled data-torbox-limit><span>Limitar LatinoBrid y AIOStreams por archivo para todos</span></label><label>Máximo en GB <input data-limit-gb type="number" min="1" max="999" step="1" value="15" disabled></label><button type="button" data-limit-save disabled>Guardar máximo</button><p class="fine" data-limit-status role="status"></p><h3>Últimas reproducciones</h3><ul class="account-diagnostics" data-diagnostics></ul>';

  const limitSwitch = panel.querySelector('[data-torbox-limit]');
  const limitStatus = panel.querySelector('[data-limit-status]');
  const amount = panel.querySelector('[data-limit-gb]'),
    save = panel.querySelector('[data-limit-save]');
  function limitBusy(value) {
    amount.disabled = save.disabled = limitSwitch.disabled = value;
  }
  function showLimit(enabled, gb = 15) {
    amount.value = String(gb);
    limitSwitch.checked = enabled;
    limitStatus.textContent = enabled
      ? 'Máximo de ' + gb + ' GB para todos. Se bloquean archivos sin tamaño verificable.'
      : 'Sin límite de tamaño para todas las cuentas.';
  }
  save.onclick = limitSwitch.onchange = async (event) => {
    if (!authorized()) return;
    const wanted = limitSwitch.checked;
    const limitGB = Number(amount.value);
    if (!Number.isInteger(limitGB) || limitGB < 1 || limitGB > 999) {
      if (event?.target === limitSwitch) limitSwitch.checked = !wanted;
      limitStatus.textContent = 'Ingresá un número entero entre 1 y 999 GB.';
      return;
    }
    limitBusy(true);
    limitStatus.textContent = 'Guardando…';
    try {
      const saved = await settingsRequest('PUT', { torboxLimit: wanted, limitGB });
      showLimit(saved.torboxLimit, saved.limitGB);
      limitStatus.textContent += ' El cambio puede tardar hasta 30 segundos.';
    } catch (error) {
      if (event?.target === limitSwitch) limitSwitch.checked = !wanted;
      limitStatus.textContent = error.message;
    } finally {
      limitBusy(false);
    }
  };
  const frameSwitch = panel.querySelector('[data-frame-switch]'),
    frameStatus = panel.querySelector('[data-frame-status]'),
    diagnostics = panel.querySelector('[data-diagnostics]');
  if (framePlaybackPaused) {
    frameSwitch.parentElement.hidden = true;
    frameStatus.hidden = true;
  }
  const button = environment.document.createElement('button');
  button.type = 'button';
  button.hidden = true;
  button.dataset.accountAdmin = '';
  button.textContent = 'Abrir administración';
  account.append(button);
  const labButton = environment.document.createElement('button');
  labButton.type = 'button';
  labButton.hidden = true;
  labButton.dataset.accountLab = '';
  labButton.textContent = 'Laboratorio de fuentes';
  labButton.onclick = () => {
    if (authorized()) environment.location.assign('/laboratorio/');
  };

  const dialog = environment.document.createElement('dialog');
  dialog.id = 'admin-dialog';
  if (dependencies.page) dialog.dataset.page = 'admin';
  dialog.innerHTML =
    '<div class="modal-head"><h2>Administrar usuarios</h2><button type="button" data-admin-close aria-label="Cerrar administración">×</button></div><p class="fine">Solo vos podés dar de alta las cuentas. No hay registro público.</p><p data-admin-status role="status" aria-live="polite"></p><form data-admin-create><h3>Nueva cuenta</h3><label>Usuario <input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" required minlength="2" maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,31}" placeholder="Por ejemplo: juan"></label>' +
    dependencies.passwords.field('password', 'Contraseña') +
    dependencies.passwords.field('confirmPassword', 'Repetir contraseña') +
    '<button type="submit" class="primary">Crear usuario</button></form><form data-admin-password hidden><h3 data-admin-password-title></h3>' +
    dependencies.passwords.field('password', 'Nueva contraseña') +
    dependencies.passwords.field('confirmPassword', 'Repetir nueva contraseña') +
    '<p class="fine">Se cerrarán las sesiones abiertas de esa cuenta. Su lista y progreso se conservan.</p><div class="admin-actions"><button type="submit" class="primary">Guardar contraseña</button><button type="button" data-admin-cancel>Cancelar</button></div></form><div class="admin-list-head"><h3 data-admin-count>Usuarios</h3><button type="button" data-admin-reload>Actualizar</button></div><div data-admin-list class="admin-users"></div>';
  environment.document.body.append(dialog);
  dependencies.passwords.bind(dialog);
  const q = (selector) => dialog.querySelector(selector),
    create = q('[data-admin-create]'),
    password = q('[data-admin-password]'),
    list = q('[data-admin-list]');
  let epoch = 0,
    busy = false,
    target = null;
  const authorized = () =>
    dependencies.account.mode === 'account' && dependencies.account.user?.isAdmin === true;
  mountCatalogSettings(panel, environment, authorized);
  mountCollectionSettings(panel, environment, authorized);
  const message = (text, error = false) => {
    q('[data-admin-status]').textContent = text;
    q('[data-admin-status]').classList.toggle('error', error);
  };
  function setBusy(value) {
    busy = value;
    for (const control of dialog.querySelectorAll('[data-users-pane] button'))
      control.disabled = value || control.hasAttribute('data-unavailable');
  }
  function clearPassword() {
    target = null;
    password.reset();
    password.hidden = true;
    create.hidden = false;
  }
  function reset() {
    epoch++;
    if (dialog.open) dialog.close();
    create.reset();
    clearPassword();
    list.replaceChildren();
    message('');
  }
  function refresh() {
    button.hidden = !authorized();
    labButton.hidden = !authorized();
    if (!authorized()) panel.hidden = true;
    if (!authorized()) reset();
  }
  function describeSettings(settings) {
    frameSwitch.checked = settings.frameProxy !== false;
    const when = settings.updatedAt
      ? new environment.Date(settings.updatedAt).toLocaleString('es-AR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
    frameStatus.textContent =
      (settings.frameProxy === false
        ? 'Desactivado para todas las cuentas: el video usa solo la conexión directa y la de Frangaflix.'
        : 'Activado: FrameXTV queda como último respaldo de cada fuente.') +
      (settings.updatedBy ? ' Último cambio: ' + settings.updatedBy + ' · ' + when : '');
  }
  async function settingsRequest(method, body) {
    const response = await environment.fetch('/api/account/admin/settings', {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: environment.AbortSignal.timeout(12000),
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw Error('No se pudieron leer los ajustes.');
    }
    if (!response.ok) throw Error(data.error || 'No se pudo guardar el ajuste.');
    return data.settings;
  }
  async function loadSettings() {
    if (!authorized()) return;
    try {
      limitBusy(true);
      const settings = await settingsRequest('GET');
      describeSettings(settings);
      showLimit(settings.torboxLimit !== false, settings.limitGB);
      limitBusy(false);
    } catch (error) {
      frameStatus.textContent = error.message;
    }
  }
  function renderDiagnostics() {
    const entries = Object.values(dependencies.diagnostics?.() || {})
      .sort(
        (a, b) =>
          (b.updatedAt || Math.max(b.lastSuccess || 0, b.lastFailure || 0)) -
          (a.updatedAt || Math.max(a.lastSuccess || 0, a.lastFailure || 0)),
      )
      .slice(0, DIAGNOSTIC_ROWS);
    diagnostics.replaceChildren();
    if (!entries.length) {
      const empty = environment.document.createElement('li');
      empty.className = 'fine';
      empty.textContent = 'Todavía no hay reproducciones medidas en este dispositivo.';
      diagnostics.append(empty);
      return;
    }
    for (const entry of entries) {
      const row = environment.document.createElement('li'),
        ok = (entry.lastSuccess || 0) >= (entry.lastFailure || 0);
      row.className = ok ? 'ok' : 'failed';
      row.textContent = [
        (ok ? '✓ ' : '✕ ') + (entry.provider || 'Automático'),
        entry.host,
        entry.transport ? 'conexión ' + (LAYER_NAMES[entry.transport] || entry.transport) : '',
        Number.isFinite(entry.startupMs)
          ? 'arranque ' + (entry.startupMs / 1000).toFixed(1).replace('.', ',') + ' s'
          : '',
        Number.isFinite(entry.rebufferCount) ? entry.rebufferCount + ' cortes' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      diagnostics.append(row);
    }
  }
  frameSwitch.onchange = async () => {
    if (!authorized()) return;
    const wanted = frameSwitch.checked;
    frameSwitch.disabled = true;
    frameStatus.textContent = 'Guardando…';
    try {
      const settings = await settingsRequest('PUT', { frameProxy: wanted });
      dependencies.account.applySettings?.(settings);
      describeSettings(settings);
    } catch (error) {
      frameSwitch.checked = !wanted;
      frameStatus.textContent = error.message;
    } finally {
      frameSwitch.disabled = false;
    }
  };
  environment.window.addEventListener('frangaflix:account-opened', () => {
    if (!authorized()) return;
    renderDiagnostics();
    loadSettings();
  });
  async function request(method, body) {
    const response = await environment.fetch('/api/account/admin/users', {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: environment.AbortSignal.timeout(12000),
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw Error('No se pudo comunicar con la administración.');
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403)
        await dependencies.account.refreshSession();
      throw Error(data.error || 'No se pudo completar la operación.');
    }
    return data;
  }
  async function load() {
    const ticket = ++epoch,
      owner = dependencies.account.user?.id;
    const [data, stats] = await Promise.all([request('GET'), members?.load()]);
    if (ticket !== epoch || !authorized() || owner !== dependencies.account.user?.id) return;
    list.replaceChildren();
    q('[data-admin-count]').textContent = data.users.length + ' usuarios';
    for (const user of data.users) {
      const row = environment.document.createElement('div');
      row.className = 'admin-user';
      const identity = environment.document.createElement('div'),
        name = environment.document.createElement('strong'),
        status = environment.document.createElement('span');
      name.textContent = user.username;
      status.textContent =
        (user.active ? 'Activo' : 'Deshabilitado') +
        (user.isSelf ? ' · Tu cuenta de administrador' : '');
      status.className = 'admin-user-state';
      identity.append(name, status);
      row.append(identity);
      const actions = environment.document.createElement('div');
      actions.className = 'admin-actions';
      const edit = environment.document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Cambiar contraseña';
      edit.onclick = () => {
        if (busy) return;
        target = user;
        create.hidden = true;
        password.hidden = false;
        password.reset();
        q('[data-admin-password-title]').textContent = 'Contraseña de ' + user.username;
        password.elements.password.focus();
        password.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      };
      actions.append(edit);
      if (!user.isSelf) {
        const toggle = environment.document.createElement('button');
        toggle.type = 'button';
        toggle.textContent = user.active ? 'Deshabilitar' : 'Habilitar';
        toggle.onclick = () => {
          if (
            dependencies.page &&
            user.active &&
            !environment.window.confirm(
              '¿Suspender a ' +
                user.username +
                ' y cerrar todas sus sesiones? Se conservarán la biblioteca y el progreso.',
            )
          )
            return;
          return mutate(
            { id: user.id, action: user.active ? 'disable' : 'enable' },
            user.active ? 'Usuario deshabilitado.' : 'Usuario habilitado.',
          );
        };
        actions.append(toggle);
      }
      row.append(actions);
      if (!user.isSelf && data.shareable) {
        const group = environment.document.createElement('div');
        group.className = 'admin-shares';
        const title = environment.document.createElement('span');
        title.textContent = 'Compartir mis complementos';
        group.append(title);
        for (const provider of featuredProviders) {
          const name = personalAddons[provider].name;
          const enabled = user.shared.includes(provider);
          const connected = data.shareable.includes(provider);
          const control = environment.document.createElement('button');
          control.type = 'button';
          control.setAttribute('role', 'switch');
          control.setAttribute('aria-checked', String(enabled));
          control.setAttribute('aria-label', 'Compartir ' + name + ' con ' + user.username);
          if (!enabled && (!user.active || !connected)) control.dataset.unavailable = '';
          control.textContent =
            name + ' · ' + (enabled ? 'Sí' : !connected ? 'Sin conectar' : 'No');
          control.onclick = () =>
            mutate(
              { action: 'share', id: user.id, provider, enabled: !enabled },
              name + (enabled ? ' desactivado para ' : ' compartido con ') + user.username + '.',
            );
          group.append(control);
        }
        row.append(group);
      }
      list.append(row);
    }
    members?.render(data.users, stats);
    setBusy(busy);
  }
  async function mutate(body, success) {
    if (busy || !authorized()) return;
    const owner = dependencies.account.user.id;
    setBusy(true);
    message('Guardando…');
    try {
      if (body.action === 'password' && body.id === owner) await dependencies.account.flush();
      const data = await request(body.action ? 'PATCH' : 'POST', body);
      if (!authorized() || owner !== dependencies.account.user?.id) return;
      if (data.signedOut) {
        reset();
        await dependencies.account.refreshSession();
        return;
      }
      if (body.action !== 'share') {
        create.reset();
        clearPassword();
      }
      await load();
      message(success);
    } catch (error) {
      if (authorized()) message(error.message, true);
    } finally {
      setBusy(false);
    }
  }
  create.onsubmit = (event) => {
    event.preventDefault();
    if (!dependencies.passwords.matches(create)) return;
    mutate(
      { username: create.elements.username.value, password: create.elements.password.value },
      'Usuario creado. Ya puede ingresar.',
    );
  };
  password.onsubmit = (event) => {
    event.preventDefault();
    if (!dependencies.passwords.matches(password)) return;
    if (target)
      mutate(
        { id: target.id, action: 'password', password: password.elements.password.value },
        'Contraseña actualizada. Se cerraron las sesiones anteriores.',
      );
  };
  q('[data-admin-cancel]').onclick = clearPassword;
  q('[data-admin-close]').onclick = () => {
    reset();
    button.focus();
  };
  dialog.addEventListener('close', () => {
    create.reset();
    clearPassword();
  });
  q('[data-admin-reload]').onclick = () => {
    if (!busy) load().catch((error) => message(error.message, true));
  };
  const openDashboard = dashboard(dialog, panel, labButton, environment, authorized, () =>
    load().catch((error) => message(error.message, true)),
  );
  const members = dependencies.page
    ? directory(
        environment,
        dialog,
        list,
        () => load().catch((error) => message(error.message, true)),
        authorized,
      )
    : null;
  button.onclick = async () => {
    if (!authorized()) return;
    account.close();
    dialog.showModal();
    openDashboard();
  };
  environment.window.addEventListener('frangaflix:library-updated', refresh);
  if (dependencies.page && authorized()) {
    dialog.show();
    dialog.setAttribute('aria-label', 'Administración de Frangaflix');
    q('[data-admin-close]').remove();
    environment.window.dispatchEvent(new environment.Event('frangaflix:account-opened'));
    openDashboard();
  }
  dependencies.account.ready.then(refresh);
  refresh();
  return {};
}
