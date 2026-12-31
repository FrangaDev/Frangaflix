// Origen público de reproducción. El catálogo se configura por separado.
export const MOVY_SITE = 'https://www.movy.sc';

export function movyPage(media) {
  if (!['movie', 'tv'].includes(media?.type) || !/^[1-9]\d{0,11}$/.test(media.id)) return '';
  return MOVY_SITE + '/es/' + media.type + '/' + media.id;
}

export function vidyPage(media, episode) {
  if (!movyPage(media)) return '';
  const base = 'https://www.vidy.st/es/' + media.type + '/' + media.id;
  if (media.type === 'movie') return base + '?color=DC2626';
  if (!/^[1-9]\d{0,3}$/.test(episode?.season) || !/^[1-9]\d{0,4}$/.test(episode?.episode))
    return '';
  return base + '/' + episode.season + '/' + episode.episode + '?color=DC2626';
}
