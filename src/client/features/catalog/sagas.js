// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Sagas.
 * @param {{catalog: any, metadata: any, store: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSagas(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const movie = (id, title, date) => ({
    id: String(id),
    type: 'movie',
    title,
    date,
    year: date.slice(0, 4),
  });
  const groups = [
    {
      id: 'harry-potter',
      name: 'Harry Potter',
      items: [
        movie(671, 'Harry Potter y la piedra filosofal', '2001-11-16'),
        movie(672, 'Harry Potter y la cámara secreta', '2002-11-15'),
        movie(673, 'Harry Potter y el prisionero de Azkaban', '2004-06-04'),
        movie(674, 'Harry Potter y el cáliz de fuego', '2005-11-18'),
        movie(675, 'Harry Potter y la Orden del Fénix', '2007-07-11'),
        movie(767, 'Harry Potter y el misterio del príncipe', '2009-07-15'),
        movie(12444, 'Harry Potter y las reliquias de la muerte: parte 1', '2010-11-19'),
        movie(12445, 'Harry Potter y las reliquias de la muerte: parte 2', '2011-07-15'),
      ],
    },
    {
      id: 'lotr',
      name: 'El señor de los anillos',
      universe: 'middle-earth',
      items: [
        movie(120, 'La comunidad del anillo', '2001-12-19'),
        movie(121, 'Las dos torres', '2002-12-18'),
        movie(122, 'El retorno del rey', '2003-12-17'),
      ],
    },
    {
      id: 'hobbit',
      name: 'El hobbit',
      universe: 'middle-earth',
      items: [
        movie(49051, 'Un viaje inesperado', '2012-12-14'),
        movie(57158, 'La desolación de Smaug', '2013-12-13'),
        movie(122917, 'La batalla de los cinco ejércitos', '2014-12-17'),
      ],
    },
    {
      id: 'matrix',
      name: 'Matrix',
      items: [
        movie(603, 'Matrix', '1999-03-31'),
        movie(604, 'Matrix recargado', '2003-05-15'),
        movie(605, 'Matrix revoluciones', '2003-11-05'),
        movie(624860, 'Matrix resurrecciones', '2021-12-22'),
      ],
    },
    {
      id: 'star-wars',
      name: 'Star Wars · Saga Skywalker',
      items: [
        movie(11, 'Una nueva esperanza', '1977-05-25'),
        movie(1891, 'El imperio contraataca', '1980-05-21'),
        movie(1892, 'El retorno del Jedi', '1983-05-25'),
        movie(1893, 'La amenaza fantasma', '1999-05-19'),
        movie(1894, 'El ataque de los clones', '2002-05-16'),
        movie(1895, 'La venganza de los Sith', '2005-05-19'),
        movie(140607, 'El despertar de la Fuerza', '2015-12-18'),
        movie(181808, 'Los últimos Jedi', '2017-12-15'),
        movie(181812, 'El ascenso de Skywalker', '2019-12-20'),
      ],
    },
    {
      id: 'john-wick',
      name: 'John Wick',
      items: [
        movie(245891, 'John Wick', '2014-10-24'),
        movie(324552, 'John Wick: capítulo 2', '2017-02-10'),
        movie(458156, 'John Wick: capítulo 3 — Parabellum', '2019-05-17'),
        movie(603692, 'John Wick: capítulo 4', '2023-03-24'),
      ],
    },
    {
      id: 'back-to-the-future',
      name: 'Volver al futuro',
      items: [
        movie(105, 'Volver al futuro', '1985-07-03'),
        movie(165, 'Volver al futuro II', '1989-11-22'),
        movie(196, 'Volver al futuro III', '1990-05-25'),
      ],
    },
    {
      id: 'pirates',
      name: 'Piratas del Caribe',
      items: [
        movie(22, 'La maldición del Perla Negra', '2003-07-09'),
        movie(58, 'El cofre de la muerte', '2006-07-07'),
        movie(285, 'En el fin del mundo', '2007-05-25'),
        movie(1865, 'Navegando aguas misteriosas', '2011-05-20'),
        movie(166426, 'La venganza de Salazar', '2017-05-26'),
      ],
    },
  ];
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
    const pending = [...info.group.items, ...info.related].filter((m) => !cache.has(key(m)));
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
