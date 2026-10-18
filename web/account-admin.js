'use strict';
window.FxAccountAdmin = (() => {
  const account = document.getElementById('account-dialog');
  if (!account || !window.FxAccount) return {};
  const button = document.createElement('button');
  button.type = 'button';
  button.hidden = true;
  button.dataset.accountAdmin = '';
  button.textContent = 'Administrar usuarios';
  account.append(button);
  const dialog = document.createElement('dialog');
  dialog.id = 'admin-dialog';
  dialog.innerHTML =
    '<div class="modal-head"><h2>Administrar usuarios</h2><button type="button" data-admin-close aria-label="Cerrar administración">×</button></div><p class="fine">Solo vos podés dar de alta las cuentas. No hay registro público.</p><p data-admin-status role="status" aria-live="polite"></p><form data-admin-create><h3>Nueva cuenta</h3><label>Usuario <input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" required minlength="2" maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,31}" placeholder="Por ejemplo: juan"></label>' +
    FxPasswords.field('password', 'Contraseña') +
    FxPasswords.field('confirmPassword', 'Repetir contraseña') +
    '<button type="submit" class="primary">Crear usuario</button></form><form data-admin-password hidden><h3 data-admin-password-title></h3>' +
    FxPasswords.field('password', 'Nueva contraseña') +
    FxPasswords.field('confirmPassword', 'Repetir nueva contraseña') +
    '<p class="fine">Se cerrarán las sesiones abiertas de esa cuenta. Su lista y progreso se conservan.</p><div class="admin-actions"><button type="submit" class="primary">Guardar contraseña</button><button type="button" data-admin-cancel>Cancelar</button></div></form><div class="admin-list-head"><h3 data-admin-count>Usuarios</h3><button type="button" data-admin-reload>Actualizar</button></div><div data-admin-list class="admin-users"></div>';
  document.body.append(dialog);
  FxPasswords.bind(dialog);
  const q = (selector) => dialog.querySelector(selector),
    create = q('[data-admin-create]'),
    password = q('[data-admin-password]'),
    list = q('[data-admin-list]');
  let epoch = 0,
    busy = false,
    target = null;
  const authorized = () =>
    window.FxAccount.mode === 'account' && window.FxAccount.user?.isAdmin === true;
  const message = (text, error = false) => {
    q('[data-admin-status]').textContent = text;
    q('[data-admin-status]').classList.toggle('error', error);
  };
  function setBusy(value) {
    busy = value;
    for (const control of dialog.querySelectorAll('button:not([data-admin-close])'))
      control.disabled = value;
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
    if (!authorized()) reset();
  }
  async function request(method, body) {
    const response = await fetch('/api/account/admin/users', {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(12000),
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw Error('No se pudo comunicar con la administración.');
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403)
        await window.FxAccount.refreshSession();
      throw Error(data.error || 'No se pudo completar la operación.');
    }
    return data;
  }
  async function load() {
    const ticket = ++epoch,
      owner = window.FxAccount.user?.id;
    const data = await request('GET');
    if (ticket !== epoch || !authorized() || owner !== window.FxAccount.user?.id) return;
    list.replaceChildren();
    q('[data-admin-count]').textContent = data.users.length + ' usuarios';
    for (const user of data.users) {
      const row = document.createElement('div');
      row.className = 'admin-user';
      const identity = document.createElement('div'),
        name = document.createElement('strong'),
        status = document.createElement('span');
      name.textContent = user.username;
      status.textContent =
        (user.active ? 'Activo' : 'Deshabilitado') +
        (user.isSelf ? ' · Tu cuenta de administrador' : '');
      status.className = 'admin-user-state';
      identity.append(name, status);
      row.append(identity);
      const actions = document.createElement('div');
      actions.className = 'admin-actions';
      const edit = document.createElement('button');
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
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.textContent = user.active ? 'Deshabilitar' : 'Habilitar';
        toggle.onclick = () =>
          mutate(
            { id: user.id, action: user.active ? 'disable' : 'enable' },
            user.active ? 'Usuario deshabilitado.' : 'Usuario habilitado.',
          );
        actions.append(toggle);
      }
      row.append(actions);
      list.append(row);
    }
    setBusy(busy);
  }
  async function mutate(body, success) {
    if (busy || !authorized()) return;
    const owner = window.FxAccount.user.id;
    setBusy(true);
    message('Guardando…');
    try {
      if (body.action === 'password' && body.id === owner) await window.FxAccount.flush();
      const data = await request(body.action ? 'PATCH' : 'POST', body);
      if (!authorized() || owner !== window.FxAccount.user?.id) return;
      if (data.signedOut) {
        reset();
        await window.FxAccount.refreshSession();
        return;
      }
      create.reset();
      clearPassword();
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
    if (!FxPasswords.matches(create)) return;
    mutate(
      { username: create.elements.username.value, password: create.elements.password.value },
      'Usuario creado. Ya puede ingresar.',
    );
  };
  password.onsubmit = (event) => {
    event.preventDefault();
    if (!FxPasswords.matches(password)) return;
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
  button.onclick = async () => {
    if (!authorized()) return;
    account.close();
    dialog.showModal();
    message('Cargando usuarios…');
    try {
      await load();
      message('');
    } catch (error) {
      message(error.message, true);
    }
  };
  window.addEventListener('frangaflix:library-updated', refresh);
  window.FxAccount.ready.then(refresh);
  refresh();
  return {};
})();
