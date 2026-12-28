// Nombre del filtro, etiqueta y códigos de descubrimiento para cine y televisión.
export const genres = [
  ['Comedy', 'Comedia', 35, 35],
  ['Action', 'Acción', 28, 10759],
  ['Drama', 'Drama', 18, 18],
  ['Horror', 'Terror', 27],
  ['Romance', 'Romance', 10749],
  ['Adventure', 'Aventura', 12, 10759],
  ['Sci-Fi', 'Ciencia ficción', 878, 10765],
  ['Thriller', 'Suspenso', 53],
  ['Animation', 'Animación', 16, 16],
  ['Crime', 'Crimen', 80, 80],
  ['Fantasy', 'Fantasía', 14, 10765],
  ['Mystery', 'Misterio', 9648, 9648],
  ['Documentary', 'Documental', 99, 99],
  ['Family', 'Familia', 10751, 10751],
  ['History', 'Historia', 36],
  ['Music', 'Música', 10402],
  ['War', 'Bélica', 10752, 10768],
  ['Western', 'Western', 37, 37],
];
export const countries =
  'AR MX ES US JP KR BR CA CL CO PE UY VE EC BO PY CR CU DO GT PR GB FR DE IT IN CN TW HK TH TR AU NZ AT BE CH CZ DK EG FI GR HU ID IE IL IR IS NL NO PH PL PT RO RU SE UA ZA'.split(
    ' ',
  );
export const orders = {
  popular: 'Más populares',
  rating: 'Mejor valorados',
  new: 'Más recientes',
  old: 'Más antiguos',
};
export const sections = { movie: 'Películas', tv: 'Series', anime: 'Anime' };

export function phraseQuery(params) {
  const type = params.get('type'),
    anime = params.get('section') === 'anime';
  if (!['tv', 'movie'].includes(type) || (!anime && params.get('section') !== type)) return null;
  const order = params.get('order') || 'popular',
    page = Number(params.get('page') || 1);
  if (!Object.hasOwn(orders, order) || !Number.isInteger(page) || page < 1 || page > 500)
    return null;
  const date = type === 'movie' ? 'primary_release_date' : 'first_air_date';
  const sort = {
    popular: 'popularity.desc',
    rating: 'vote_average.desc',
    new: date + '.desc',
    old: date + '.asc',
  };
  const q = new URLSearchParams({
    language: 'es-ES',
    include_adult: 'false',
    sort_by: sort[order],
    page: String(page),
  });
  const ids = new Set(anime ? [16] : []);
  if (anime) q.set('with_original_language', 'ja');
  const selection = params.get('genres');
  if (selection)
    for (const name of selection.split(',')) {
      const id = genres.find((row) => row[0] === name)?.[type === 'movie' ? 2 : 3];
      if (!id) return null;
      ids.add(id);
    }
  if (ids.size) q.set('with_genres', [...ids].join(','));
  const country = params.get('country');
  if (country) {
    if (!countries.includes(country)) return null;
    q.set('with_origin_country', country);
  }
  const period = params.get('period');
  if (period) {
    if (!/^(19|20)\d{2}d?$/.test(period)) return null;
    const start = Number(period.slice(0, 4)),
      decade = period.endsWith('d');
    if (decade && start % 10) return null;
    q.set(date + '.gte', start + '-01-01');
    q.set(date + '.lte', start + (decade ? 9 : 0) + '-12-31');
  }
  if (order === 'rating') q.set('vote_count.gte', '25');
  return 'discover/' + type + '?' + q;
}
