// Origen público de reproducción. El catálogo se configura por separado.
export const MOVY_SITE = 'https://www.movy.sc';

export function movyPage(media) {
  if (!['movie', 'tv'].includes(media?.type) || !/^[1-9]\d{0,11}$/.test(media.id)) return '';
  return MOVY_SITE + '/es/' + media.type + '/' + media.id;
}
