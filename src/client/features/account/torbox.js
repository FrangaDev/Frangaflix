export const gb = (bytes) =>
  ((Number(bytes) || 0) / 1e9).toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + ' GB';
export const nearTorbox = (u) => u.quotas?.torbox > 0 && u.torboxUsed >= u.quotas.torbox * 8e8;
export function remaining(u) {
  const limit = u.quotas?.torbox;
  if (!limit) return 'Sin tope conjunto';
  const left = limit * 1e9 - (u.torboxUsed || 0);
  return left <= 0 ? 'Límite alcanzado' : gb(left) + ' disponibles';
}
export function torboxOverview(node, users, globalGB = 0, breakdown) {
  const box = node('article');
  box.className = 'torbox-overview';
  const total = (key) => gb(users.reduce((sum, u) => sum + (u[key] || 0), 0));
  box.append(
    node('h3', 'LatinoBrid + AIOStreams · mes en curso'),
    node('strong', total('torboxUsed')),
    node('p', 'LatinoBrid · ' + total('latinobrid') + '   /   AIOStreams · ' + total('aiostreams')),
  );
  const now = new Date(Date.now() - 10800000),
    days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const used = users.reduce((n, u) => n + (u.torboxUsed || 0), 0);
  const percent = (value, limit) => (limit ? Math.floor((value / (limit * 1e9)) * 100) : 0);
  const warning = (value, limit) => {
    const n = percent(value, limit);
    return n >= 100
      ? ' · 100 % alcanzado'
      : n >= 90
        ? ' · 90 % alcanzado'
        : n >= 80
          ? ' · 80 % alcanzado'
          : '';
  };
  const forecast = node(
    'p',
    'Proyección al cierre · ' +
      gb((used * days) / now.getUTCDate()) +
      (globalGB
        ? ' · Tope ' +
          globalGB +
          ' GB · ' +
          gb(Math.max(0, globalGB * 1e9 - used)) +
          ' disponibles' +
          warning(used, globalGB)
        : ' · Sin tope global'),
  );
  if (percent(used, globalGB) >= 80) forecast.className = 'quota-warning';
  box.append(forecast);
  const table = node('table'),
    head = node('tr');
  for (const label of ['Cuenta', 'LatinoBrid', 'AIOStreams', 'Total', 'Tope conjunto', 'Saldo'])
    head.append(node('th', label));
  table.append(head);
  for (const u of [...users].sort((a, b) => b.torboxUsed - a.torboxUsed)) {
    const row = node('tr');
    if (nearTorbox(u)) row.className = 'quota-warning';
    for (const value of [
      u.username,
      gb(u.latinobrid),
      gb(u.aiostreams),
      gb(u.torboxUsed),
      u.quotas?.torbox ? u.quotas.torbox + ' GB' : '—',
      remaining(u) + warning(u.torboxUsed, u.quotas?.torbox),
    ])
      row.append(node('td', value));
    table.append(row);
  }
  const scroll = node('div');
  scroll.append(table);
  box.append(
    scroll,
    node(
      'small',
      'Reproducción en Frangaflix. Incluye estimaciones cuando faltan mediciones. El período empieza el día 1 en Argentina. Configurá el tope por cuenta en Usuarios.',
    ),
  );
  if (Array.isArray(breakdown)) {
    const bytes = breakdown.reduce(
      (n, r) => n + (['aiostreams', 'latinobrid'].includes(r.provider) ? Number(r.bytes) || 0 : 0),
      0,
    );
    const details = node('details'),
      field = node('input'),
      delta = node('output');
    field.type = 'number';
    field.min = '0';
    field.step = 'any';
    field.placeholder = 'GB';
    field.setAttribute('aria-label', 'Consumo de TorBox en GB, últimos 30 días');
    field.oninput = () => {
      const diff = field.valueAsNumber - bytes / 1e9;
      delta.textContent =
        !field.value || !field.validity.valid
          ? ''
          : Math.abs(diff) < 0.005
            ? 'Coinciden al redondear'
            : gb(Math.abs(diff) * 1e9) + ' más en ' + (diff > 0 ? 'TorBox' : 'Frangaflix');
    };
    details.className = 'torbox-compare';
    details.append(
      node('summary', 'Comparar con TorBox · últimos 30 días'),
      node(
        'p',
        'Frangaflix · ' +
          gb(bytes) +
          ' en 30 días calendario, incluido hoy. Ingresá el valor de 30 Day Usage en GB. Otros dispositivos, horarios de corte y cuentas propias pueden alterar la diferencia.',
      ),
      field,
      delta,
    );
    box.append(details);
  }
  return box;
}
