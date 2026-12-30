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
export function torboxOverview(node, users) {
  const box = node('article');
  box.className = 'torbox-overview';
  const total = (key) => gb(users.reduce((sum, u) => sum + (u[key] || 0), 0));
  box.append(
    node('h3', 'LatinoBrid + AIOStreams · mes en curso'),
    node('strong', total('torboxUsed')),
    node('p', 'LatinoBrid · ' + total('latinobrid') + '   /   AIOStreams · ' + total('aiostreams')),
  );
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
      remaining(u),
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
  return box;
}
