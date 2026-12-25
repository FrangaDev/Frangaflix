export function mountUsage(dialog, env, api, owner) {
  const doc = env.document;
  const panel = doc.createElement('details');
  panel.className = 'account-viewings';
  panel.innerHTML = '<summary>Tiempo de reproducción</summary><div></div>';
  dialog.querySelector('[data-account-stats]').after(panel);
  const rows = panel.querySelector('div');
  let timer,
    ticket = 0,
    id;
  function reset() {
    ticket++;
    env.clearTimeout(timer);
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
      if (data.users) {
        row('h4', 'Administración · Reproduciendo ahora');
        row(
          'p',
          data.users
            .filter((u) => u.live)
            .map((u) => u.username)
            .join(', ') || 'Sin actividad reciente',
        );
        row('h4', 'Consumo estimado · 30 días');
        for (const u of data.users)
          row('p', u.username + ' · ' + (u.bytes / 1e9).toFixed(2) + ' GB');
        row('h4', 'Errores por proveedor · 30 días');
        if (!data.errors.length) row('p', 'Sin fallos registrados');
        for (const e of data.errors)
          row(
            'p',
            new Date(e.day * 86400000).toLocaleDateString('es-AR', { timeZone: 'UTC' }) +
              ' · ' +
              e.provider +
              ' · ' +
              e.failures,
          );
        row('small', 'Actualización cada 30 s. El estado puede demorar hasta 75 s.');
        timer = env.setTimeout(load, 30000);
      }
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
