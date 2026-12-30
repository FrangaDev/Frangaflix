const key = (m) => m.type + ':' + m.id;
export function minutes(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(?:(\d+)\s*h\s*)?(?:(\d+)\s*(?:min|m)?)?$/i);
  return match ? Number(match[1] || 0) * 60 + Number(match[2] || 0) : 0;
}
export function personalLists(deps, env, render) {
  let owner,
    lists = [],
    selected = '',
    order = '',
    loaded = false,
    error = '',
    request,
    editor;
  const doc = env.document;
  function node(tag, text = '') {
    const n = doc.createElement(tag);
    n.textContent = text;
    return n;
  }
  function button(label, fn) {
    const b = node('button', label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function select(label, options, value, onChange) {
    const el = node('select');
    el.setAttribute('aria-label', label);
    for (const [id, name] of options) {
      const o = node('option', name);
      o.value = id;
      el.append(o);
    }
    el.value = value;
    el.onchange = () => {
      onChange(el.value);
      render();
    };
    return el;
  }
  const accountId = () => (deps.account?.mode === 'account' ? deps.account.user?.id : null);
  function reset() {
    if (owner === accountId()) return;
    editor?.close();
    owner = accountId();
    lists = [];
    selected = '';
    loaded = false;
    request = null;
    error = '';
    order = '';
  }
  function load() {
    if (request || !owner) return;
    const ticket = deps.account.lists();
    request = ticket;
    ticket
      .then((data) => {
        if (request !== ticket) return;
        lists = data.lists;
        loaded = true;
        error = '';
        if (!lists.some((l) => l.id === selected)) selected = '';
      })
      .catch((e) => {
        if (request === ticket) error = e.message;
      })
      .finally(() => {
        if (request !== ticket) return;
        request = null;
        if (owner === accountId() && doc.querySelector('.lists-bar')) render();
      });
  }
  function edit(list, saved) {
    const dialog = node('dialog'),
      form = node('form'),
      name = node('input'),
      readers = node('input'),
      choices = node('div'),
      feedback = node('p'),
      save = node('button', 'Guardar lista');
    editor = dialog;
    const user = owner;
    dialog.className = 'lists-dialog';
    dialog.setAttribute('aria-label', 'Editar lista');
    dialog.onclose = () => {
      dialog.remove();
      if (editor === dialog) editor = null;
    };
    name.required = true;
    name.maxLength = 60;
    name.value = list?.name || '';
    name.placeholder = 'Nombre de la lista';
    readers.placeholder = 'Usuarios separados por comas';
    readers.value = list?.readers.join(', ') || '';
    const label = (text, input) => {
      const l = node('label', text);
      l.append(input);
      return l;
    };
    const checked = new Set(list?.titles.map(key));
    const all = new Map([...(list?.titles || []), ...saved].map((m) => [key(m), m]));
    choices.className = 'list-choices';
    const chosen = [];
    for (const m of all.values()) {
      const c = node('input');
      c.type = 'checkbox';
      c.checked = checked.has(key(m));
      chosen.push([c, m]);
      const l = node('label');
      l.append(c, node('span', m.title), node('small', m.year || ''));
      choices.append(l);
    }
    const cancel = button('Cancelar', () => dialog.close());
    const actions = node('footer');
    actions.append(cancel, save);
    if (list)
      actions.prepend(
        button('Eliminar', () => {
          if (env.window.confirm('¿Eliminar esta lista para todos? Tus favoritos se conservan.'))
            void submit(true);
        }),
      );
    form.append(
      node('h2', list ? 'Editar lista' : 'Nueva lista'),
      label('Nombre', name),
      label('Compartir en modo lectura', readers),
      node(
        'small',
        'Dejá el campo vacío para que sea privada. Quitá un usuario para revocar su acceso.',
      ),
      node('strong', 'Elegí hasta 100 títulos de Mi lista'),
      choices,
      feedback,
      actions,
    );
    if (!all.size) choices.append(node('p', 'Guardá títulos en Mi lista para agregarlos acá.'));
    async function submit(remove) {
      if (owner !== user || accountId() !== user || save.disabled) return;
      save.disabled = true;
      const titles = chosen
        .filter(([c]) => c.checked)
        .map(([, m]) => ({
          id: m.id,
          type: m.type,
          title: m.title,
          poster: m.poster,
          rating: m.rating,
          runtime: m.runtime,
          year: m.year,
          date: m.date,
        }));
      try {
        const data = await deps.account.lists({
          id: list?.id,
          revision: list?.revision,
          remove,
          name: name.value,
          readers: readers.value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          titles,
        });
        if (owner !== user || accountId() !== user) return;
        selected = data.id || '';
        lists = [];
        request = null;
        loaded = false;
        error = '';
        dialog.close();
        render();
      } catch (e) {
        feedback.textContent = e.message;
      } finally {
        save.disabled = false;
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      void submit(false);
    };
    dialog.append(form);
    doc.body.append(dialog);
    dialog.showModal();
  }
  function bar(content, saved) {
    reset();
    const host = node('div');
    host.className = 'lists-bar';
    content.append(host);
    const list = lists.find((l) => l.id === selected);
    if (owner && deps.account.lists) {
      if (!loaded && !error) load();
      host.append(
        select(
          'Elegir lista',
          [
            ['', 'Todos mis favoritos'],
            ...lists.map((l) => [l.id, l.name + (l.mine ? '' : ' · de ' + l.username)]),
          ],
          selected,
          (id) => {
            selected = id;
          },
        ),
        button('+ Nueva lista', () => edit(null, saved)),
      );
      if (list?.mine) host.append(button('Editar y compartir', () => edit(list, saved)));
      if (error) host.append(node('span', error));
      host.append(
        button('Actualizar', () => {
          error = '';
          loaded = false;
          render();
        }),
      );
    }
    host.append(
      select(
        'Ordenar lista',
        [
          ['', 'Orden guardado'],
          ['rating', 'Mejor puntuación'],
          ['date', 'Estreno más reciente'],
          ['short', 'Menor duración'],
          ['long', 'Mayor duración'],
        ],
        order,
        (v) => {
          order = v;
        },
      ),
    );
    const minutesOf = (m) => {
      const meta = deps.metadata?.get?.(m);
      if (m.type === 'movie') return minutes(m.runtime) || minutes(meta?.runtime);
      const episodes = meta?.episodes;
      if (!Array.isArray(episodes) || !episodes.length) return 0;
      const times = episodes.map(
        (e) => minutes(e.runtime) || minutes(m.runtime) || minutes(meta.runtime),
      );
      return times.every(Boolean) ? times.reduce((a, b) => a + b, 0) : 0;
    };
    const items = list ? list.titles.map((m) => deps.store.favorites[key(m)] || m) : saved;
    const times = new Map(items.map((m) => [key(m), minutesOf(m)]));
    const score = (m) =>
      order === 'rating'
        ? Number(m.rating) || 0
        : order === 'date'
          ? Date.parse(m.date || String(m.year)) || 0
          : times.get(key(m))
            ? (order === 'short' ? -1 : 1) * times.get(key(m))
            : -Infinity;
    if (order) items.sort((a, b) => score(b) - score(a));
    return {
      items,
      summary(filtered) {
        const values = filtered.map((m) => times.get(key(m))).filter(Boolean),
          total = values.reduce((a, b) => a + b, 0);
        if (filtered.length)
          host.append(
            node(
              'small',
              values.length
                ? 'Duración estimada · ' +
                    Math.floor(total / 60) +
                    ' h ' +
                    (total % 60) +
                    ' min · ' +
                    values.length +
                    ' de ' +
                    filtered.length +
                    ' títulos con datos'
                : 'Duración no disponible',
            ),
          );
      },
    };
  }
  return {
    bar,
    reset,
    invalidate() {
      loaded = false;
      error = '';
      request = null;
    },
  };
}
