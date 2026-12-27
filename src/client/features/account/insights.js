import { quotaProviders } from '../../../shared/quotas.js';
export function compare(rows, day, days) {
  const totals = [0, 0];
  for (const r of rows) {
    const index = Math.floor((day - r.day) / days);
    if (index === 0 || index === 1) totals[index] += Number(r.bytes) || 0;
  }
  return totals;
}
export function csv(rows) {
  const field = (x) =>
    '"' +
    String(x ?? '')
      .replace(/^([\s]*[=+@-])/, "'$1")
      .replaceAll('"', '""') +
    '"';
  return (
    '\uFEFFCuenta;Proveedor;Bytes estimados;Segundos;Errores;Último error UTC\r\n' +
    rows
      .map((r) =>
        [
          r.username,
          r.provider,
          r.bytes,
          r.seconds,
          r.failures,
          r.lastError ? new Date(r.lastError).toISOString() : '',
        ]
          .map(field)
          .join(';'),
      )
      .join('\r\n')
  );
}
export function insights(node, data, env) {
  const section = node('article'),
    rows = data.series || [];
  section.className = 'service-insights';
  section.append(node('h3', 'Consumo estimado frente al período anterior'));
  for (const days of [7, 30]) {
    const [now, prev] = compare(rows, data.day, days);
    const delta = prev
      ? new Intl.NumberFormat('es-AR', {
          style: 'percent',
          maximumFractionDigits: 1,
          signDisplay: 'exceptZero',
        }).format(now / prev - 1)
      : 'Sin base de comparación';
    section.append(
      node(
        'p',
        days +
          ' días · ' +
          (now / 1e9).toFixed(2) +
          ' GB frente a ' +
          (prev / 1e9).toFixed(2) +
          ' GB · ' +
          delta,
      ),
    );
  }
  section.append(node('h3', 'Señales de reproducción de hoy'));
  for (const [id, name] of Object.entries(quotaProviders)) {
    const r = rows.find((x) => x.day === data.day && x.provider === id);
    const state = r?.failures
      ? 'Con errores · ' + r.failures
      : r?.seconds
        ? 'Con reproducciones'
        : 'Sin datos';
    section.append(node('span', name + ' · ' + state));
  }
  section.append(node('small', 'Actividad observada. La disponibilidad actual puede variar.'));
  const download = node('button', 'Exportar consumo por cuenta y proveedor · 30 días (CSV)');
  download.type = 'button';
  download.disabled = !data.breakdown?.length;
  download.onclick = () => {
    const url = env.window.URL.createObjectURL(
      new env.window.Blob([csv(data.breakdown)], { type: 'text/csv;charset=utf-8' }),
    );
    const a = node('a');
    a.href = url;
    a.download = 'frangaflix-consumo-30-dias.csv';
    a.click();
    env.setTimeout(() => env.window.URL.revokeObjectURL(url), 1000);
  };
  section.append(download);
  const perf = env.window?.performance;
  const nav = perf?.getEntriesByType?.('navigation')?.[0];
  if (nav) {
    const paint = perf.getEntriesByName?.('first-contentful-paint')?.[0];
    const api = perf
      .getEntriesByType('resource')
      .filter((r) => r.name.startsWith(env.window.location.origin + '/api/'));
    const ms = (n) => Math.round(n) + ' ms';
    section.append(
      node('h3', 'Rendimiento de esta página en tu dispositivo'),
      node(
        'p',
        'Respuesta inicial ' +
          ms(nav.responseStart) +
          (paint ? ' · Primer contenido ' + ms(paint.startTime) : '') +
          (api.length
            ? ' · ' +
              api.length +
              ' consultas API · Promedio ' +
              ms(api.reduce((s, r) => s + r.duration, 0) / api.length)
            : ''),
      ),
    );
  }
  return section;
}
