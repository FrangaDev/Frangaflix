import { libraryState } from './library-view.js';

export function homeLayout(env, deps) {
  const doc = env.document;
  const key = () => 'frangaflix-home:' + String(deps.account?.user?.id || 'local');
  let owner,
    order = [],
    hide = false;
  function read() {
    if (owner === key()) return;
    owner = key();
    order = [];
    hide = false;
    try {
      const data = JSON.parse(env.localStorage.getItem(owner) || '{}');
      if (Array.isArray(data.order))
        order = data.order.filter((x) => typeof x === 'string').slice(0, 80);
      hide = data.hide === true;
    } catch {
      /* Preferencias opcionales. */
    }
  }
  function save() {
    try {
      env.localStorage.setItem(owner, JSON.stringify({ order, hide }));
    } catch {
      deps.dom.toast?.('Los cambios solo durarán en esta sesión.');
    }
  }
  function visible(item) {
    read();
    if (!hide || doc.body.classList.contains('tv-mode')) return true;
    const id = item.type + ':' + item.id;
    return libraryState(item, deps.store, id, deps.metadata?.get?.(item)?.episodes) !== 'finished';
  }
  function arrange(content) {
    read();
    const panel = doc.getElementById('home-layout');
    if (!panel || doc.body.classList.contains('tv-mode')) return;
    const rows = [...content.children].filter((row) => row.classList.contains('discovery-section'));
    const name = (row) => row.getAttribute('aria-label');
    const fixed = rows.filter((row) => row.matches('.for-you-section, .discovery-ranking')).length;
    const names = rows.slice(fixed).map(name);
    const list = panel.querySelector('ol');
    const toggle = panel.querySelector('input');
    toggle.checked = hide;
    toggle.onchange = () => {
      hide = toggle.checked;
      save();
      deps.catalog.render();
    };
    function draw() {
      const sorted = [...new Set([...order.filter((x) => names.includes(x)), ...names])];
      list.replaceChildren();
      sorted.forEach((title, i) => {
        const row = rows.find((x) => name(x) === title);
        if (content.children[i + fixed] !== row)
          content.insertBefore(row, content.children[i + fixed] || null);
        const li = doc.createElement('li');
        const label = doc.createElement('span');
        label.textContent = title;
        li.append(label);
        for (const delta of [-1, 1]) {
          const b = doc.createElement('button');
          b.type = 'button';
          b.textContent = delta < 0 ? '↑' : '↓';
          b.setAttribute('aria-label', (delta < 0 ? 'Subir ' : 'Bajar ') + title);
          b.disabled = !sorted[i + delta];
          b.onclick = () => {
            order = sorted.slice();
            order.splice(i, 1);
            order.splice(i + delta, 0, title);
            save();
            draw();
            list.children[i + delta]
              .querySelector('button:not(:disabled)')
              ?.focus({ preventScroll: true });
          };
          li.append(b);
        }
        list.append(li);
      });
    }
    panel.querySelector('button').onclick = () => {
      order = [];
      save();
      draw();
    };
    draw();
  }
  return { visible, arrange };
}
