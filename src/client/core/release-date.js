// Las fechas de catálogo sin hora representan un día civil, no la medianoche UTC.
export const dayMs = 86400000;
export function releaseTime(value) {
  if (typeof value !== 'string' || !value) return NaN;
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return Date.parse(value);
  const d = new Date(value + 'T00:00:00');
  return d.getDate() === Number(value.slice(-2)) ? d.getTime() : NaN;
}
export function civilDay(time) {
  const d = new Date(time);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / dayMs;
}
export function countdown(value, now) {
  const time = releaseTime(value);
  if (!Number.isFinite(time)) return '';
  const days = civilDay(time) - civilDay(now);
  if (days > 1) return 'En ' + days + ' días';
  if (days === 1) return 'Mañana';
  if (days < 0) return 'Estrenado';
  if (time <= now || value.length === 10) return 'Hoy';
  const minutes = Math.ceil((time - now) / 60000);
  return minutes >= 60
    ? 'En ' + Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min'
    : 'En ' + minutes + ' min';
}
