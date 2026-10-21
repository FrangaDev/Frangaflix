// @ts-check
import { browserEnvironment } from '../../core/environment.js';

const CONNECTIONS = { direct: 'Directa', signed: 'Frangaflix firmada', frame: 'FrameXTV' };

/** Controles experimentales que operan sobre el reproductor normal y su título actual. */
export function createInlineSourceLab(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);
  const el = (id) => environment.document.getElementById('inline-lab-' + id);
  const panel = environment.document.getElementById('inline-source-lab');
  if (!panel) return { refresh() {} };
  const provider = el('provider'),
    mode = el('mode'),
    source = el('source'),
    connection = el('connection'),
    queryButton = el('query'),
    playButton = el('play'),
    status = el('status');
  let lastProvider = null,
    lastMountedIndex = -1,
    wasAuthorized = false,
    querying = false,
    ticket = 0;
  const authorized = () =>
    dependencies.account?.mode === 'account' && dependencies.account.user?.isAdmin === true;
  function option(value, label) {
    const item = environment.document.createElement('option');
    item.value = String(value);
    item.textContent = label;
    return item;
  }
  function updateConnections(snapshot, wanted = '') {
    const selected = snapshot.sources[Number(source.value)];
    const kinds = selected?.connections?.filter((kind) => CONNECTIONS[kind]) || [];
    connection.replaceChildren(...kinds.map((kind) => option(kind, CONNECTIONS[kind])));
    connection.value = kinds.includes(wanted) ? wanted : kinds[0] || '';
    connection.disabled = !kinds.length;
    playButton.disabled = !kinds.length || querying;
  }
  function refresh() {
    const allowed = authorized();
    const snapshot = dependencies.player.sourceChoices();
    panel.hidden = !allowed || !snapshot.active;
    if (!allowed) {
      if (wasAuthorized) dependencies.sources.setBrowserQueryMode?.('fallback');
      wasAuthorized = false;
      ticket++;
      querying = false;
      queryButton.disabled = false;
      return;
    }
    wasAuthorized = true;
    if (panel.hidden) return;
    const previousProvider = provider.value;
    const original = environment.document.getElementById('provider-select');
    provider.replaceChildren(
      ...Array.from(original.options, (item) => option(item.value, item.textContent)),
    );
    provider.value =
      snapshot.provider !== lastProvider ||
      !Array.from(provider.options).some((item) => item.value === previousProvider)
        ? snapshot.provider
        : previousProvider;
    lastProvider = snapshot.provider;
    const previousIndex = source.value;
    const previousConnection = connection.value;
    source.replaceChildren(
      ...snapshot.sources.map((item, index) =>
        option(index, `${item.server} · ${item.quality} · ${item.type.toUpperCase()}`),
      ),
    );
    const mountedChanged = snapshot.selectedIndex !== lastMountedIndex;
    source.value =
      !mountedChanged && snapshot.sources[Number(previousIndex)]
        ? previousIndex
        : String(snapshot.selectedIndex);
    source.disabled = !snapshot.sources.length;
    lastMountedIndex = snapshot.selectedIndex;
    updateConnections(snapshot, mountedChanged ? snapshot.connection : previousConnection);
    if (!querying && !snapshot.sources.length)
      status.textContent = 'Consultando fuentes del título abierto…';
  }
  source.onchange = () => updateConnections(dependencies.player.sourceChoices());
  queryButton.onclick = async () => {
    if (!authorized()) return;
    const current = ++ticket;
    querying = true;
    queryButton.disabled = true;
    playButton.disabled = true;
    status.textContent = 'Consultando fuentes del título abierto…';
    dependencies.sources.setBrowserQueryMode?.(mode.value);
    try {
      const started = await dependencies.player.selectProvider(provider.value);
      if (current !== ticket) return;
      refresh();
      const count = dependencies.player.sourceChoices().sources.length;
      status.textContent = !started
        ? 'Primero iniciá la reproducción del título.'
        : count
          ? `${count} ${count === 1 ? 'fuente disponible' : 'fuentes disponibles'}. Elegí fuente y conexión para probar.`
          : 'Este proveedor no devolvió fuentes. Probá otro proveedor o consulta.';
    } catch {
      if (current === ticket)
        status.textContent = 'No se pudieron consultar las fuentes. Reintentá.';
    } finally {
      if (current === ticket) {
        querying = false;
        queryButton.disabled = false;
        updateConnections(dependencies.player.sourceChoices(), connection.value);
      }
    }
  };
  playButton.onclick = () => {
    if (!authorized()) return;
    const ok = dependencies.player.chooseSourceConnection(Number(source.value), connection.value);
    status.textContent = ok
      ? 'Probando la fuente y conexión elegidas en el reproductor; se conserva el minuto.'
      : 'Esa fuente o conexión ya no está disponible. Consultá nuevamente.';
  };
  environment.window.addEventListener('frangaflix:player-sources', refresh);
  environment.window.addEventListener('frangaflix:library-updated', refresh);
  dependencies.account?.ready?.then(refresh);
  refresh();
  return { refresh };
}
