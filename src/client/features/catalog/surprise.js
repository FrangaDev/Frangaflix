import { releaseTime } from '../../core/release-date.js';
export function surpriseMovie(items, last, now = Date.now()) {
  const available = items.filter((item) => {
    if (item.type !== 'movie' || !/^\d+$/.test(item.id)) return false;
    const date = releaseTime(item.released || item.release_date || item.releaseDate);
    return Number.isFinite(date) ? date <= now : !(Number(item.year) > new Date(now).getFullYear());
  });
  const choices = available.length > 1 ? available.filter((item) => item.id !== last) : available;
  return choices[Math.floor(Math.random() * choices.length)];
}
