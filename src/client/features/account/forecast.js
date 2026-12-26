import { usesTorBoxTransport } from '../../../shared/personal-addons.js';

// Modelo de carga de reproducción. No supone que todos los bytes pasen por Pages.
export function forecast(series, day) {
  const active = new Set();
  let bytes = 0,
    torbox = 0,
    seconds = 0;
  for (const row of series) {
    if (!(row.day >= day - 7 && row.day < day && row.seconds > 0)) continue;
    active.add(row.day);
    seconds += row.seconds;
    bytes += Number(row.bytes) || 0;
    if (usesTorBoxTransport(row.provider)) torbox += Number(row.bytes) || 0;
  }
  if (active.size < 3) return null;
  return { bytes, reports: Math.ceil(seconds / 30), blocks: Math.ceil(torbox / (2 * 1024 * 1024)) };
}
export function unusualUsage(users) {
  return users
    .filter(
      (u) =>
        u.activeDays >= 3 &&
        u.baseline > 0 &&
        u.today >= 1e9 &&
        u.today >= (2 * u.baseline) / u.activeDays,
    )
    .sort((a, b) => b.today - a.today)
    .map(
      (u) =>
        u.username +
        ' · ' +
        (u.today / 1e9).toFixed(2) +
        ' GB hoy · ' +
        ((u.today * u.activeDays) / u.baseline).toFixed(1) +
        ' veces su promedio',
    );
}
export function stability({ seconds, failures }) {
  return seconds >= 3600
    ? ((failures * 3600) / seconds).toFixed(2) + ' errores/h'
    : 'Menos de 1 h de muestra';
}
