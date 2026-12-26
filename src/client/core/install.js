// @ts-check
export function mountInstall(host) {
  const { document, navigator } = host;
  const footer = document.getElementById('install-app');
  const guide = document.getElementById('install-guide');
  const account = document.createElement('button');
  account.id = 'install-account';
  account.type = 'button';
  account.textContent = 'Instalar Frangaflix';
  document.querySelector('[data-account-logout]').before(account);
  const standalone = host.matchMedia('(display-mode: standalone)');
  let installed = false;
  let pending = null;
  let busy = false;
  function render() {
    const hidden =
      installed || standalone.matches || navigator.standalone === true || !host.isSecureContext;
    footer.hidden = hidden;
    account.hidden = hidden;
    footer.disabled = account.disabled = busy;
    if (hidden && guide.open) guide.close();
  }
  function instructions() {
    const apple =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    guide.querySelector('p').textContent = apple
      ? 'Abrí Frangaflix en Safari. Tocá Compartir, elegí Agregar a inicio y confirmá con Agregar.'
      : 'En Chrome o Edge, abrí el menú ⋮ o … y buscá Instalar Frangaflix o Agregar a la pantalla principal. En la computadora también podés usar el ícono de instalación de la barra de direcciones.';
    guide.showModal();
  }
  async function install() {
    if (busy || footer.hidden) return;
    if (!pending) return instructions();
    const event = pending;
    pending = null;
    busy = true;
    render();
    try {
      await event.prompt();
      if ((await event.userChoice)?.outcome === 'accepted') installed = true;
    } catch {
      if (!installed) instructions();
    } finally {
      busy = false;
      render();
    }
  }
  host.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    pending = event;
  });
  host.addEventListener('appinstalled', () => {
    pending = null;
    installed = true;
    render();
  });
  standalone.addEventListener?.('change', render);
  footer.onclick = account.onclick = install;
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
