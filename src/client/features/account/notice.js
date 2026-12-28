// El aviso espera a que se cierren el acceso, la ficha y los demás diálogos.
export function mountNotice(environment) {
  const doc = environment.document;
  const box = doc.querySelector?.('#global-notice');
  if (!box) return () => {};
  const message = box.querySelector('p');
  let pending = null;
  const read = new Map();
  function present() {
    if (!pending || box.open || doc.hidden || doc.querySelector('dialog[open]')) return;
    box.showModal();
  }
  function dismiss() {
    if (!pending) return;
    const { key, revision } = pending;
    pending = null;
    read.set(key, revision);
    try {
      environment.localStorage.setItem(key, revision);
    } catch {
      /* Solo para esta visita. */
    }
    box.close();
  }
  for (const button of box.querySelectorAll('button')) button.onclick = dismiss;
  box.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });
  doc.addEventListener('close', present, true);
  doc.addEventListener('visibilitychange', present);
  return (user, notice) => {
    pending = null;
    if (box.open) box.close();
    message.textContent = '';
    if (!user || !notice?.message) return;
    const key = 'fgx-notice:' + user.id;
    const revision = String(notice.revision);
    if (read.get(key) === revision) return;
    try {
      if (environment.localStorage.getItem(key) === revision) return;
    } catch {
      /* Almacenamiento deshabilitado. */
    }
    pending = { key, revision };
    message.textContent = notice.message;
    message.scrollTop = 0;
    present();
  };
}
