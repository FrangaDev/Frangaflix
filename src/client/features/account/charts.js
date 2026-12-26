const DAY = 86400000;
export function groups(series, day, mode) {
  const now = new Date(day * DAY);
  const month = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const count = [14, 8, 3][mode];
  const monday = day - ((now.getUTCDay() + 6) % 7);
  const buckets = Array.from({ length: count }, (_, i) => {
    const offset = count - 1 - i;
    const date =
      mode === 2
        ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1))
        : new Date((mode === 1 ? monday - offset * 7 : day - offset) * DAY);
    return {
      label: date.toLocaleDateString('es-AR', {
        timeZone: 'UTC',
        month: mode === 2 ? 'long' : 'short',
        day: mode === 2 ? undefined : 'numeric',
      }),
      seconds: 0,
      bytes: 0,
      failures: 0,
    };
  });
  for (const row of series) {
    const d = new Date(row.day * DAY);
    const offset =
      mode === 2
        ? month - (d.getUTCFullYear() * 12 + d.getUTCMonth())
        : mode === 1
          ? Math.ceil((monday - row.day) / 7)
          : day - row.day;
    const bucket = buckets[count - 1 - offset];
    if (bucket)
      for (const key of ['seconds', 'bytes', 'failures']) bucket[key] += Number(row[key]) || 0;
  }
  return buckets;
}
export function chart(node, data, mode, change, metric = 'seconds') {
  const box = node('article');
  box.className = 'activity-chart';
  const tabs = node('div'),
    plot = node('div');
  plot.className = 'activity-bars';
  const selector = node('select');
  selector.setAttribute('aria-label', 'Métrica de actividad');
  for (const [value, label] of Object.entries({
    seconds: 'Tiempo de reproducción',
    bytes: 'Datos estimados (GB)',
    failures: 'Errores de reproducción',
  })) {
    const option = node('option', label);
    option.value = value;
    selector.append(option);
  }
  selector.value = metric;
  selector.onchange = () => {
    metric = selector.value;
    paint(mode);
  };
  box.append(node('h3', 'Actividad por período'), selector, tabs, plot);
  function paint(index) {
    mode = index;
    change(index, metric);
    const values = groups(data.series || [], data.day ?? Math.floor(Date.now() / DAY), index);
    const max = Math.max(1, ...values.map((x) => x[metric]));
    plot.replaceChildren();
    [...tabs.children].forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === index)));
    for (const item of values) {
      const { label, seconds, bytes, failures } = item;
      const text =
        metric === 'bytes'
          ? (bytes > 0 && bytes < 1e7 ? '<0,01' : (bytes / 1e9).toFixed(2)) + ' GB'
          : metric === 'failures'
            ? String(failures)
            : Math.floor(seconds / 3600) + ' h ' + Math.floor((seconds % 3600) / 60) + ' min';
      const row = node('div'),
        bar = node('meter');
      bar.min = 0;
      bar.max = max;
      bar.value = item[metric];
      bar.setAttribute('aria-valuetext', text);
      bar.setAttribute('aria-label', label);
      row.append(node('span', label), bar, node('span', text));
      plot.append(row);
    }
  }
  for (const [i, text] of ['Diario', 'Semanal', 'Mensual'].entries()) {
    const btn = node('button', text);
    btn.type = 'button';
    btn.onclick = () => paint(i);
    tabs.append(btn);
  }
  paint(mode);
  return box;
}
