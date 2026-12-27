import { catalogLists, featuredLists, validLists } from '../../../shared/catalog-addons.js';

export function mountCatalogSettings(panel, environment, authorized) {
  const document = panel.ownerDocument;
  const section = document.createElement('details');
  section.className = 'catalog-settings';
  section.innerHTML =
    '<summary>Catálogos y destacados</summary><p class="fine">Elegí el carrusel de inicio para todos los usuarios. Automático muestra cinco tendencias. Las demás listas muestran hasta diez títulos con imagen de fondo.</p><label>Destacados del inicio<select disabled></select></label><h4>Filas de Cinemeta</h4><p class="fine">Para elegir una de estas filas como carrusel, activala primero. Los títulos pueden aparecer en inglés.</p><div></div><button type="button" class="primary">Guardar catálogos</button><p class="fine" role="status"></p>';
  panel.append(section);
  const list = section.querySelector('div'),
    save = section.querySelector('button'),
    status = section.querySelector('[role=status]');
  const picker = section.querySelector('select');
  for (const [value, title] of Object.entries(featuredLists)) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = title;
    picker.append(option);
  }
  function updateOptions() {
    for (const option of picker.options)
      option.disabled = Object.hasOwn(catalogLists, option.value) && !enabled.has(option.value);
    if (picker.selectedOptions[0]?.disabled) picker.value = 'auto';
  }
  let order = [],
    enabled = new Set(),
    revision = 0;
  function render() {
    updateOptions();
    list.replaceChildren();
    order.forEach((id, index) => {
      const row = document.createElement('div'),
        label = document.createElement('label'),
        input = document.createElement('input');
      label.className = 'account-switch';
      input.type = 'checkbox';
      input.checked = enabled.has(id);
      input.onchange = () => {
        if (input.checked) enabled.add(id);
        else enabled.delete(id);
        updateOptions();
      };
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
    picker.disabled = true;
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
                body: JSON.stringify({
                  featured: picker.value,
                  lists: order.filter((id) => enabled.has(id)),
                }),
              }
            : {}),
        },
      );
      if (!response.ok) throw Error();
      const { lists, featured = 'auto' } = await response.json();
      if (!validLists(lists)) throw Error();
      if (token !== revision || !authorized()) return;
      enabled = new Set(lists);
      picker.value = featured;
      order = [...lists, ...Object.keys(catalogLists).filter((id) => !enabled.has(id))];
      render();
      status.textContent = write ? 'Guardado. Los demás usuarios verán el cambio al recargar.' : '';
      if (write) {
        environment.window.dispatchEvent(new environment.Event('frangaflix:catalog-updated'));
        try {
          environment.window.localStorage.setItem('frangaflix:catalog-updated', String(Date.now()));
        } catch {
          status.textContent = 'Guardado. Recargá el inicio para aplicar el cambio.';
        }
      }
    } catch {
      if (token === revision)
        status.textContent = 'No se pudo completar la operación. Volvé a intentarlo.';
    } finally {
      if (token === revision) {
        list.inert = false;
        picker.disabled = save.disabled = !order.length;
      }
    }
  }
  save.disabled = true;
  section.ontoggle = () => {
    if (section.open) void sync(false);
  };
  save.onclick = () => void sync(true);
}
