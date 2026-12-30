// @ts-check
export function mountViewings(dialog, environment, api, owner) {
  const panel = environment.document.createElement('details');
  panel.className = 'account-viewings';
  panel.innerHTML =
    '<summary>Historial de reproducción</summary><ol></ol><p class="fine" role="status"></p><button type="button" hidden>Ver anteriores</button>';
  dialog.querySelector('[data-account-stats]').after(panel);
  const list = panel.querySelector('ol'),
    status = panel.querySelector('p'),
    more = panel.querySelector('button');
  const date = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
  const pending = new Map();
  const sending = new Map();
  let generation = 0,
    activeOwner = null;
  function queue(id) {
    if (!pending.has(id)) {
      let saved = [];
      try {
        saved = JSON.parse(environment.localStorage.getItem('frangaflix-viewings:' + id) || '[]');
      } catch {
        saved = [];
      }
      pending.set(
        id,
        new Map(
          (Array.isArray(saved) ? saved : [])
            .filter(
              (x) => x?.owner === id && typeof x.session === 'string' && Number.isFinite(x.started),
            )
            .map((x) => [x.session, x]),
        ),
      );
    }
    return pending.get(id);
  }
  function persist(id) {
    const records = queue(id);
    while (records.size > 200) records.delete(records.keys().next().value);
    try {
      environment.localStorage.setItem(
        'frangaflix-viewings:' + id,
        JSON.stringify([...records.values()]),
      );
    } catch {
      // Se conserva la cola en memoria si no hay espacio local.
    }
  }
  function send(item) {
    if (owner() !== item.owner || item.owner === 'local') return;
    const key = item.owner + '|' + item.session;
    const task = (sending.get(key) || Promise.resolve())
      .then(async () => {
        if (owner() !== item.owner || queue(item.owner).get(item.session) !== item) return;
        const result = await api('viewings', {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        if (result.ok && queue(item.owner).get(item.session) === item) {
          queue(item.owner).delete(item.session);
          persist(item.owner);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (sending.get(key) === task) sending.delete(key);
      });
    sending.set(key, task);
    return task;
  }
  async function retryPending(id, current = () => owner() === id) {
    if (!id || id === 'local') return;
    for (const item of [...queue(id).values()].slice(-25)) {
      if (!current()) return;
      await send(item);
      if (queue(id).has(item.session)) break;
    }
  }
  environment.window.addEventListener('online', () => void retryPending(owner()));
  function record(session, media, nums, completed) {
    const id = owner();
    if (!id) return;
    session.viewing ??= {
      owner: id,
      session: session.usageId || environment.crypto.randomUUID(),
      started: environment.Date.now(),
      type: media.type,
      id: String(media.id),
      title: String(media.title || 'Sin título').slice(0, 300),
      ...(media.type === 'tv' ? { season: nums.season, episode: nums.episode } : {}),
    };
    const item = { ...session.viewing, completed };
    if (item.owner !== id) return;
    queue(id).set(item.session, item);
    persist(id);
    void send(item);
  }
  const day = new Intl.DateTimeFormat('es-AR', { dateStyle: 'full' });
  function add(item) {
    const row = environment.document.createElement('li');
    const title = environment.document.createElement('strong');
    title.textContent =
      item.title + (item.type === 'tv' ? ' · T' + item.season + ' E' + item.episode : '');
    const meta = environment.document.createElement('span');
    meta.textContent = date.format(item.started) + (item.completed ? ' · Visto' : ' · Parcial');
    const label = day.format(item.started);
    if (list.lastElementChild?.dataset.day !== label) {
      const heading = environment.document.createElement('h4');
      heading.textContent = label;
      row.append(heading);
    }
    row.dataset.day = label;
    row.dataset.completed = String(!!item.completed);
    row.append(title, meta);
    list.append(row);
  }
  const totals = environment.document.createElement('p');
  totals.className = 'viewing-totals';
  list.before(totals);
  function close() {
    totals.textContent = '';
    generation++;
    panel.open = false;
    list.replaceChildren();
    status.textContent = '';
    more.hidden = true;
    more.onclick = null;
  }
  async function show(before = '') {
    const id = owner(),
      ticket = ++generation;
    if (!id || !panel.open) return;
    const current = () => ticket === generation && panel.open && id === owner();
    if (!before) {
      list.replaceChildren();
      totals.textContent = '';
    }
    status.textContent = 'Cargando historial…';
    more.hidden = true;
    try {
      if (!before) await retryPending(id, current);
      if (!current()) return;
      const page =
        id === 'local'
          ? { items: [...queue(id).values()].reverse() }
          : await api('viewings' + (before ? '?before=' + encodeURIComponent(before) : ''));
      if (!current()) return;
      if (id !== 'local' && page.owner !== id) throw Error('La sesión cambió');
      page.items.forEach(add);
      const count = list.children.length;
      const completed = list.querySelectorAll('[data-completed="true"]').length;
      totals.textContent = count
        ? 'En este historial · ' +
          count +
          ' reproducciones · ' +
          completed +
          ' completas · ' +
          (count - completed) +
          ' parciales'
        : '';
      status.textContent =
        id !== 'local' && queue(id).size
          ? 'Hay reproducciones pendientes de sincronizar.'
          : list.children.length
            ? ''
            : 'Todavía no hay reproducciones.';
      if (page.next) {
        more.hidden = false;
        more.textContent = 'Ver anteriores';
        more.onclick = () => show(page.next);
      }
    } catch {
      if (!current()) return;
      if (!before) for (const item of [...queue(id).values()].reverse()) add(item);
      status.textContent = 'Sin conexión al historial. Solo se muestran los registros disponibles.';
      more.hidden = false;
      more.textContent = 'Reintentar';
      more.onclick = () => show(before);
    }
  }
  panel.ontoggle = () => {
    if (panel.open) void show();
    else close();
  };
  return {
    record,
    close,
    refresh() {
      const id = owner();
      if (activeOwner !== id) {
        close();
        void retryPending(id);
      }
      activeOwner = id;
      panel.hidden = !id;
    },
  };
}
