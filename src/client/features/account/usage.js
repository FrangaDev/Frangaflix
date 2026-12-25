export function mountUsage(dialog, env, api, owner) {
  const doc = env.document;
  const panel = doc.createElement('details');
  panel.className = 'account-viewings';
  panel.innerHTML = '<summary>Tiempo de reproducción</summary><div></div>';
  dialog.querySelector('[data-account-stats]').after(panel);
  const rows = panel.querySelector('div');
  let ticket = 0,
    id;
  function reset() {
    ticket++;

    rows.replaceChildren();
  }
  function row(tag, text) {
    const node = doc.createElement(tag);
    node.textContent = text;
    rows.append(node);
  }
  const duration = (s) => Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min';
  async function load() {
    const seq = ++ticket;
    if (!id || !panel.open) return;
    if (!rows.children.length) row('p', 'Consultando actividad…');
    try {
      const data = await api('usage');
      if (seq !== ticket || owner() !== id) return;
      rows.replaceChildren();
      row('p', 'Últimos 7 días · ' + duration(data.week));
      row('p', 'Últimos 30 días · ' + duration(data.month));
    } catch {
      if (seq === ticket) {
        rows.replaceChildren();
        row('p', 'No se pudo consultar la actividad. Volvé a abrir esta sección.');
      }
    }
  }
  panel.ontoggle = () => {
    reset();
    if (panel.open) void load();
  };
  function close() {
    panel.open = false;
    reset();
  }
  return {
    close,
    refresh() {
      if (owner() !== id) {
        close();
        id = owner();
      }
      panel.hidden = !id;
    },
  };
}
