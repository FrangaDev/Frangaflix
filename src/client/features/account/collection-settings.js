import { movieGroups } from '../../../shared/movie-groups.js';
import { canSync, mergeCollections } from '../../../shared/collection-updates.js';

export function mountCollectionSettings(panel, env, authorized) {
  const doc = panel.ownerDocument;
  const root = doc.createElement('details');
  root.className = 'catalog-settings collection-settings';
  root.innerHTML = `<summary>Colecciones de películas</summary>
 <p class="fine">Los cambios se aplican a todas las cuentas al recargar. Las sagas compatibles se revisan al abrirlas cada 24 horas.</p>
 <label>Colección<select data-group></select></label>
 <label>Nombre<input maxlength="90" data-name></label>
 <label>Género o universo<input maxlength="48" data-category list="collection-categories"></label>
 <datalist id="collection-categories"></datalist>
 <label>Agregar película<input data-imdb list="collection-movies" placeholder="Elegí por título o pegá un código IMDb" autocomplete="off"></label>
 <datalist id="collection-movies"></datalist>
 <div class="admin-actions"><button type="button" class="primary" data-save>Guardar colección</button><button type="button" data-sync>Buscar entregas nuevas</button><button type="button" data-hide></button></div>
 <p class="fine" data-info></p>
 <label>Películas incluidas<select data-films></select></label>
 <button type="button" data-remove>Quitar película</button>
 <p class="fine" role="status"></p>`;
  panel.append(root);
  const q = (key) => root.querySelector('[data-' + key + ']');
  const status = root.querySelector('[role=status]');
  let base,
    changes = [],
    groups = [],
    busy = false;
  function option(value, text) {
    const o = doc.createElement('option');
    o.value = value;
    o.textContent = text;
    return o;
  }
  function display() {
    const id = q('group').value;
    const group = groups.find((g) => g.id === id);
    const patch = changes.find((g) => g.id === id);
    q('name').value = group?.name || '';
    q('category').value = group?.category || '';
    q('imdb').value = '';
    q('hide').textContent = patch?.hidden ? 'Restaurar colección' : 'Eliminar colección';
    q('hide').hidden = !group;
    q('sync').hidden = !canSync(base.find((g) => g.id === id)) || !!patch?.hidden;
    q('films').replaceChildren(
      ...(group?.items || []).map((m) => option(m.id, m.title + ' · ' + m.year)),
    );
    q('remove').hidden = !group || group.items.length < 2;
    q('films').parentElement.hidden = !group;
    q('info').textContent = !group
      ? 'Para crear una colección agregá la primera película.'
      : patch?.hidden
        ? 'Oculta para los usuarios.'
        : q('sync').hidden
          ? 'Colección de actualización manual.'
          : patch?.checked
            ? 'Última revisión el ' + new Date(patch.checked).toLocaleDateString('es-AR')
            : 'Pendiente de revisión automática.';
  }
  function draw(selected) {
    const visible = changes.map((p) => ({ ...p, hidden: false }));
    groups = mergeCollections(base, visible).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const hidden = new Set(changes.filter((p) => p.hidden).map((p) => p.id));
    q('group').replaceChildren(
      option('', '＋ Nueva colección'),
      ...groups.map((g) => option(g.id, (hidden.has(g.id) ? 'Oculta · ' : '') + g.name)),
    );
    q('group').value = selected;
    root
      .querySelector('#collection-categories')
      .replaceChildren(...[...new Set(groups.map((g) => g.category))].map((c) => option(c, c)));
    const films = new Map(base.flatMap((g) => g.items.map((m) => [m.imdb, m])));
    root
      .querySelector('#collection-movies')
      .replaceChildren(...[...films.values()].map((m) => option(m.imdb, m.title + ' · ' + m.year)));
    display();
  }
  async function run(action) {
    if (!authorized() || busy) return;
    busy = true;
    root.inert = true;
    status.textContent = action === 'sync' ? 'Buscando nuevas entregas…' : 'Procesando…';
    try {
      const id = q('group').value || (action ? 'custom-' + env.window.crypto.randomUUID() : '');
      const input = {
        id,
        action,
        name: q('name').value,
        category: q('category').value,
        imdb: q('imdb').value.trim(),
        film: q('films').value,
      };
      const response = await env.fetch(
        action ? '/api/account/admin/collections' : '/api/frame/collections',
        {
          cache: 'no-store',
          signal: env.AbortSignal.timeout(14000),
          ...(action
            ? {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(input),
              }
            : {}),
        },
      );
      const data = await response.json();
      if (!authorized()) return;
      if (!response.ok) throw Error(data.error || 'No se pudo guardar el cambio.');
      if (action) {
        changes = changes.filter((p) => p.id !== id).concat(data.patch);
      } else {
        changes = data.changes;
        base = movieGroups();
      }
      draw(id);
      status.textContent =
        action === 'sync'
          ? 'Revisión terminada. ' + q('films').options.length + ' películas en la colección.'
          : action
            ? 'Cambios guardados.'
            : '';
    } catch (error) {
      status.textContent = error.message || 'No se pudo actualizar el catálogo.';
    } finally {
      busy = false;
      root.inert = false;
    }
  }
  root.ontoggle = () => {
    if (root.open && !base) void run();
  };
  q('group').onchange = () => {
    status.textContent = '';
    display();
  };
  q('save').onclick = () => void run('save');
  q('sync').onclick = () => void run('sync');
  q('hide').onclick = () => {
    if (changes.find((p) => p.id === q('group').value)?.hidden) void run('restore');
    else if (
      env.window.confirm(
        '¿Ocultar esta colección para todas las cuentas? Podés restaurarla después.',
      )
    )
      void run('hide');
  };
  q('remove').onclick = () => {
    if (env.window.confirm('¿Quitar la película seleccionada de esta colección?'))
      void run('remove');
  };
}
