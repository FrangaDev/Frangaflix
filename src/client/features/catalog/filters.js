// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Filters.
 * @param {{metadata: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createFilters(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const el = (id) => environment.document.getElementById(id);
  let redraw = () => {},
    getItems = () => [],
    controller = null;
  function apply(items) {
    const genre = el('filter-genre').value,
      year = el('filter-year').value,
      rating = Number(el('filter-rating').value) || 0,
      language = el('filter-language').value;
    let result = items.filter((m) => {
      const d = dependencies.metadata.get(m) || m;
      const genres = d.genres || m.genres || [],
        lang = d.language || m.language || '';
      return (
        (!genre || genres.includes(genre)) &&
        (!year || String(m.year) === year) &&
        (!rating || Number(m.rating) >= rating) &&
        (!language ||
          String(lang).toLowerCase() === language ||
          (d.languages || []).includes(language))
      );
    });
    const sort = el('filter-sort').value;
    if (sort === 'rating') result.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
    if (sort === 'new') result.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
    if (sort === 'old') result.sort((a, b) => Number(a.year || 0) - Number(b.year || 0));
    if (sort === 'title') result.sort((a, b) => a.title.localeCompare(b.title, 'es'));
    return result;
  }
  function active() {
    return (
      ['filter-genre', 'filter-year', 'filter-rating', 'filter-language'].some(
        (id) => el(id).value,
      ) || el('filter-sort').value !== 'default'
    );
  }
  function years(items) {
    const old = el('filter-year').value;
    const years = [...new Set(items.map((m) => String(m.year)).filter((y) => /^\d{4}$/.test(y)))]
      .sort()
      .reverse();
    const options = el('filter-year').options;
    if (options.length === years.length + 1 && years.every((y, i) => options[i + 1].value === y))
      return;
    el('filter-year').replaceChildren();
    for (const [value, label] of [['', 'Todos los años'], ...years.map((y) => [y, y])]) {
      const o = environment.document.createElement('option');
      o.value = value;
      o.textContent = label;
      el('filter-year').append(o);
    }
    if (years.includes(old)) el('filter-year').value = old;
  }
  async function enrich() {
    if (controller) return;
    controller = new environment.AbortController();
    el('enrich-catalog').disabled = true;
    const unique = new Map(getItems().map((m) => [m.type + ':' + m.id, m]));
    const items = [...unique.values()]
      .filter((m) => !dependencies.metadata.get(m) && (!m.genres?.length || !m.language))
      .slice(0, 80);
    let timer;
    let done = 0,
      index = 0;
    const worker = async () => {
      while (index < items.length) {
        const m = items[index++];
        try {
          await dependencies.metadata.load(m, controller.signal);
        } catch {
          // Continuar con las otras fichas si faltan metadatos de este título.
        }
        done++;
        el('filter-status').textContent = 'Completando fichas: ' + done + ' / ' + items.length;
        timer ??= environment.setTimeout(() => {
          timer = undefined;
          redraw();
        }, 150);
      }
    };
    await Promise.allSettled(Array.from({ length: 2 }, worker));
    if (el('filter-language').value) {
      el('filter-status').textContent = 'Consultando idiomas originales disponibles…';
      try {
        await dependencies.metadata.languages(getItems(), controller.signal);
      } catch {
        // Conservar los idiomas ya conocidos si falla la consulta adicional.
      }
    }
    environment.clearTimeout(timer);
    controller = null;
    el('enrich-catalog').disabled = false;
    const all = getItems(),
      known = all.filter((m) => dependencies.metadata.get(m));
    el('filter-status').textContent =
      known.length +
      ' de ' +
      all.length +
      ' fichas con metadatos ampliados. Género e idioma excluyen títulos sin ese dato. Los filtros aplican al catálogo cargado.';
    redraw();
  }
  function bind(render, items) {
    redraw = render;
    getItems = items;
    for (const id of [
      'filter-genre',
      'filter-year',
      'filter-rating',
      'filter-language',
      'filter-sort',
      'favorites-type',
    ])
      el(id).onchange = () => {
        redraw();
        if (['filter-genre', 'filter-language'].includes(id) && el(id).value)
          el('filter-status').textContent =
            'Filtrando datos disponibles. Usá Completar metadatos para incluir más fichas.';
      };
    el('enrich-catalog').onclick = enrich;
    el('filter-reset').onclick = () => {
      for (const id of [
        'filter-genre',
        'filter-year',
        'filter-rating',
        'filter-language',
        'favorites-type',
      ])
        el(id).value = '';
      el('filter-sort').value = 'default';
      redraw();
    };
  }
  return { apply, active, years, bind };
}
