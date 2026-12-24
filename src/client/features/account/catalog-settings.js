import { catalogLists, validLists } from '../../../shared/catalog-addons.js';

export function mountCatalogSettings(panel, environment, authorized) {
  const document = panel.ownerDocument;
  const section = document.createElement('details');
  section.className = 'catalog-settings';
  section.innerHTML =
    '<summary>Catálogos de Cinemeta</summary><p class="fine">Elegí las filas de inicio para todos los usuarios. No se necesita clave. Los títulos pueden aparecer en inglés.</p><div></div><button type="button" class="primary">Guardar catálogos</button><p class="fine" role="status"></p>';
  panel.append(section);
  const list = section.querySelector('div'),
    save = section.querySelector('button'),
    status = section.querySelector('[role=status]');
  let order = [],
    enabled = new Set(),
    revision = 0;
  function render() {
    list.replaceChildren();
    order.forEach((id, index) => {
      const row = document.createElement('div'),
        label = document.createElement('label'),
        input = document.createElement('input');
      label.className = 'account-switch';
      input.type = 'checkbox';
      input.checked = enabled.has(id);
      input.onchange = () => (input.checked ? enabled.add(id) : enabled.delete(id));
      label.append(input, catalogLists[id]);
      row.append(label);
      for (const delta of [-1, 1]) {
        const move = document.createElement('button');
        move.type = 'button';
        move.textContent = delta < 0 ? '↑' : '↓';
        move.setAttribute('aria-label', (delta < 0 ? 'Subir ' : 'Bajar ') + catalogLists[id]);
        move.disabled = !order[index + delta];
        move.onclick = () => {
          const next = index + delta;
          order[index] = order[next];
          order[next] = id;
          render();
          list.children[next].querySelector('input').focus();
        };
        row.append(move);
      }
      list.append(row);
    });
  }
  async function sync(write) {
    if (!authorized()) return;
    const token = ++revision;
    save.disabled = true;
    list.inert = true;
    status.textContent = write ? 'Guardando…' : 'Cargando…';
    try {
      const response = await environment.fetch(
        write ? '/api/account/admin/catalog' : '/api/frame/catalog',
        {
          cache: 'no-store',
          redirect: 'error',
          signal: environment.AbortSignal.timeout(10000),
          ...(write
            ? {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lists: order.filter((id) => enabled.has(id)) }),
              }
            : {}),
        },
      );
      if (!response.ok) throw Error();
      const { lists } = await response.json();
      if (!validLists(lists)) throw Error();
      if (token !== revision || !authorized()) return;
      enabled = new Set(lists);
      order = [...lists, ...Object.keys(catalogLists).filter((id) => !enabled.has(id))];
      render();
      status.textContent = write ? 'Guardado. Los demás usuarios verán el cambio al recargar.' : '';
      if (write)
        environment.window.dispatchEvent(new environment.Event('frangaflix:catalog-updated'));
    } catch {
      if (token === revision)
        status.textContent = 'No se pudo completar la operación. Volvé a intentarlo.';
    } finally {
      if (token === revision) {
        list.inert = false;
        save.disabled = !order.length;
      }
    }
  }
  save.disabled = true;
  section.ontoggle = () => {
    if (section.open) void sync(false);
  };
  save.onclick = () => void sync(true);
}
