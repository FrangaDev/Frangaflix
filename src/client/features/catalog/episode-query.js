// @ts-check
const clean = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/**
 * Filtra y ordena una copia de episodios sin cambiar el orden de reproducción.
 * @param {any[]} episodes Episodios confirmados.
 * @param {{season: number, query?: string, descending?: boolean}} options Vista actual.
 * @returns {any[]} Resultados; las fechas ausentes quedan al final.
 */
export function selectEpisodeItems(episodes, { season, query = '', descending = false }) {
  const text = clean(query).slice(0, 120),
    code = text.match(/^[ts](\d+)\s*e(\d+)$/) || text.match(/^(\d+)x(\d+)$/),
    number = /^\d+$/.test(text) ? Number(text) : null,
    words = text.split(/\s+/);
  const result = episodes.filter((item) => {
    if (!text) return item.season === season;
    if (code) return item.season === Number(code[1]) && item.episode === Number(code[2]);
    if (number !== null) return item.episode === number;
    const haystack = clean(
      `${item.title} temporada ${item.season} episodio ${item.episode} capitulo ${item.episode} t${item.season} e${item.episode}`,
    );
    return words.every((word) => haystack.includes(word));
  });
  return result.sort((a, b) => {
    const left = Date.parse(a.released),
      right = Date.parse(b.released),
      hasLeft = Number.isFinite(left),
      hasRight = Number.isFinite(right);
    if (hasLeft !== hasRight) return hasLeft ? -1 : 1;
    const difference =
      (hasLeft && hasRight ? left - right : 0) || a.season - b.season || a.episode - b.episode;
    return descending ? -difference : difference;
  });
}
