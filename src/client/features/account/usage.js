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
      const data = await api('usage?summary=1');
      if (seq !== ticket || owner() !== id) return;
      rows.replaceChildren();
      const sum = (from, key = 'seconds') =>
        data.days.reduce((total, d) => total + (d.day >= from ? d[key] : 0), 0);
      row('p', 'Últimos 7 días · ' + duration(sum(data.day - 6)));
      row('p', 'Últimos 30 días · ' + duration(sum(data.day - 29)));
      row('strong', 'Este mes · ' + duration(sum(data.month)));
      const quota = (label, key, limit) => {
        const used = sum(data.month, key) / 1e9;
        row(
          'p',
          label +
            ' · ' +
            used.toFixed(2) +
            ' GB' +
            (limit
              ? ' de ' + limit + ' GB · ' + Math.max(0, limit - used).toFixed(2) + ' GB disponibles'
              : ' · sin tope propio'),
        );
      };
      quota('LatinoBrid + AIOStreams', 'torbox', data.torbox);
      quota('Consumo general', 'bytes', data.monthly);
      row('small', 'Incluye estimaciones. Pueden aplicarse otros límites del servicio.');
      row('h4', 'Tu año · ' + duration(sum(data.year)) + ' registradas');
      const count = (type) => data.counts.find((r) => r.type === type)?.total || 0;
      row(
        'p',
        count('movie') +
          ' películas · ' +
          count('tv') +
          ' episodios · ' +
          data.days.filter((d) => d.day >= data.year && d.seconds > 0).length +
          ' días activos',
      );
      if (data.genres.length)
        row('p', 'Géneros más vistos · ' + data.genres.map((g) => g.genre).join(' · '));
      row('small', 'Actividad registrada en los últimos 28 días · más color indica más tiempo');
      const calendar = doc.createElement('div');
      calendar.className = 'usage-calendar';
      for (let day = data.day - 27; day <= data.day; day++) {
        const seconds = data.days.find((d) => d.day === day)?.seconds || 0;
        const tile = doc.createElement('span');
        const date = new Date(day * 86400000);
        tile.textContent = String(date.getUTCDate());
        tile.title =
          date.toLocaleDateString('es-AR', { timeZone: 'UTC' }) + ' · ' + duration(seconds);
        tile.setAttribute('aria-label', tile.title);
        if (seconds)
          tile.style.backgroundColor =
            'rgba(206,30,75,' + Math.min(1, 0.32 + seconds / 10800) + ')';
        calendar.append(tile);
      }
      rows.append(calendar);
      row(
        'small',
        'Tiempos y días disponibles hasta 180 días atrás. Los géneros se registran desde esta versión.',
      );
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
