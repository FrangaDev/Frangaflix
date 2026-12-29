// @ts-check
import { movieGroups } from '../../../shared/movie-groups.js';
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Sagas.
 * @param {{catalog: any, metadata: any, store: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSagas(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const groups = movieGroups();
  const universe = {
    id: 'middle-earth',
    name: 'La Tierra Media',
    items: [
      ...groups.find((g) => g.id === 'lotr').items,
      ...groups.find((g) => g.id === 'hobbit').items,
      {
        id: '84773',
        type: 'tv',
        title: 'El señor de los anillos: Los anillos de poder',
        date: '2022-09-01',
        year: '2022',
      },
    ],
  };
  const key = (m) => m.type + ':' + m.id;
  function find(media) {
    const group = groups.find((g) => g.items.some((m) => key(m) === key(media)));
    if (group)
      return {
        group,
        related:
          group.universe === universe.id
            ? universe.items.filter((m) => !group.items.some((n) => key(n) === key(m)))
            : [],
        universe: group.universe ? universe.name : '',
      };
    if (universe.items.some((m) => key(m) === key(media)))
      return { group: universe, related: [], universe: universe.name };
    return null;
  }
  const root = environment.document.getElementById('saga-section');
  if (!root) return { find, groups };
  const rail = environment.document.getElementById('saga-titles'),
    related = environment.document.getElementById('saga-related'),
    status = environment.document.getElementById('saga-status'),
    cache = new Map();
  let current = null,
    controller = null;
  const seen = (media) =>
    media.type === 'movie' &&
    (!!dependencies.store.watched['movie:' + media.id] ||
      !!dependencies.store.playbackHistory['movie:' + media.id]?.completed);
  function render() {
    if (!current) return;
    const info = find(current);
    if (!info) return;
    const items = [...info.group.items].sort((a, b) => a.date.localeCompare(b.date)),
      position = items.findIndex((m) => key(m) === key(current)) + 1;
    environment.document.getElementById('saga-heading').textContent =
      (info.group === universe ? 'Universo ' : 'Saga ') + info.group.name;
    environment.document.getElementById('saga-position').textContent =
      (info.group === universe ? 'Título ' : 'Película ') +
      position +
      ' de ' +
      items.length +
      ' · Orden de estreno';
    const fill = (list, target) => {
      target.replaceChildren();
      for (const item of list) {
        const media = { ...item, ...cache.get(key(item)) };
        dependencies.catalog.card(media, target);
        const wrap = target.lastElementChild,
          button = wrap?.querySelector('.card');
        if (!button) continue;
        if (key(item) === key(current)) {
          button.setAttribute('aria-current', 'true');
          button.disabled = true;
          wrap.classList.add('saga-current');
          const badge = environment.document.createElement('span');
          badge.className = 'saga-current-label';
          badge.textContent = 'Estás aquí';
          wrap.append(badge);
        }
        if (seen(item)) {
          const meta = wrap.querySelector('.card-meta');
          meta.textContent += ' · ✓ Vista';
        }
      }
    };
    fill(items, rail);
    fill(info.related, related);
    environment.document.getElementById('saga-universe-heading').hidden = !info.related.length;
    environment.document.getElementById('saga-universe-heading').textContent =
      'Más del universo de ' + info.universe;
    related.hidden = !info.related.length;
  }
  function clear() {
    controller?.abort();
    controller = null;
    current = null;
    root.hidden = true;
    rail.replaceChildren();
    related.replaceChildren();
    status.textContent = '';
  }
  async function load(media) {
    clear();
    const info = find(media);
    if (!info) {
      if (media?.type !== 'movie' || !/^\d+$/.test(media.id) || !environment.fetch) return;
      const probe = new environment.AbortController();
      controller = probe;
      try {
        const response = await environment.fetch(
          '/api/frame/discovery?explore=collection&q=' + media.id,
          { signal: probe.signal },
        );
        const data = await response.json();
        if (
          probe.signal.aborted ||
          !response.ok ||
          data.results?.length < 2 ||
          !data.results?.some((m) => key(m) === key(media))
        )
          return;
        groups.push({ name: data.name, items: data.results });
        current = media;
        root.hidden = false;
        render();
      } catch {
        /* La ficha sigue disponible sin colección. */
      }
      return;
    }
    current = media;
    const own = new environment.AbortController();
    controller = own;
    root.hidden = false;
    render();
    status.textContent = 'Cargando portadas de la saga…';
    const pending = [...info.group.items, ...info.related].filter(
      (m) => !m.poster && !cache.has(key(m)),
    );
    let index = 0,
      failed = 0;
    const valid = () => !own.signal.aborted && current === media;
    const worker = async () => {
      while (index < pending.length && valid()) {
        const item = pending[index++];
        try {
          const response = await environment.fetch(
            '/api/frame/details?' +
              new environment.URLSearchParams({ id: item.id, type: item.type }),
            {
              signal: environment.AbortSignal.any([
                own.signal,
                environment.AbortSignal.timeout(12000),
              ]),
            },
          );
          if (!response.ok) throw Error('metadata');
          const data = await response.json();
          if (data.success === false || String(data.id) !== item.id || data.type !== item.type)
            throw Error('identity');
          if (!valid()) return;
          cache.set(key(item), {
            poster: dependencies.metadata.safeImage(data.poster),
            backdrop: dependencies.metadata.safeImage(data.backdrop),
            overview: typeof data.overview === 'string' ? data.overview : '',
            rating: data.rating || '',
          });
          render();
        } catch {
          if (!valid()) return;
          failed++;
        }
      }
    };
    await Promise.allSettled(Array.from({ length: Math.min(3, pending.length) }, worker));
    if (valid())
      status.textContent = failed
        ? 'Algunas portadas no se pudieron cargar. Podés abrir las fichas por su nombre.'
        : '';
  }
  environment.window.addEventListener('frangaflix:library-updated', () => {
    if (current) render();
  });
  return { find, groups, load, clear, render };
}
