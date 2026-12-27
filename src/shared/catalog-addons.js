// Catálogos públicos del manifiesto com.linvo.cinemeta que no requieren credenciales.
export const catalogLists = Object.freeze({
  movie_top: 'Películas populares',
  series_top: 'Series populares',
  movie_year: 'Estrenos de cine',
  series_year: 'Series nuevas',
  movie_imdbRating: 'Películas destacadas',
  series_imdbRating: 'Series destacadas',
});
export const defaultLists = ['movie_top', 'series_top'];
export function validLists(value) {
  return (
    Array.isArray(value) &&
    value.length <= Object.keys(catalogLists).length &&
    new Set(value).size === value.length &&
    value.every((id) => typeof id === 'string' && Object.hasOwn(catalogLists, id))
  );
}

export const PLATFORMS = [
  ['netflix', 'Netflix'],
  ['primevideo', 'Prime Video'],
  ['hbomax', 'HBO Max'],
  ['disney', 'Disney+'],
  ['appletv', 'Apple TV+'],
  ['paramount', 'Paramount+'],
  ['hulu', 'Hulu'],
];
export const featuredLists = Object.freeze({
  auto: 'Automático · 5 tendencias',
  trending_movies: 'Top 10 semanal de películas',
  discovery_trending: 'El Top 10',
  discovery_weekly: 'Tendencias de la semana',
  discovery_recent: 'Recién añadidos',
  discovery_rated: 'Mejor valorados',
  discovery_upcoming: 'Series actuales y próximas',
  popular_movies: 'Una noche de película',
  popular_tv: 'Series que dan que hablar',
  new_releases: 'Recién llegadas',
  action_movies: 'Que suba la adrenalina',
  scifi_movies: 'Fuera de este mundo',
  thriller_movies: 'Suspenso',
  comedy_movies: 'Comedia',
  discovery_movies: 'Películas en tendencia',
  discovery_tv: 'Series en tendencia',
  ...Object.fromEntries(PLATFORMS.map(([id, name]) => ['platform_' + id, name])),
  ...catalogLists,
});
export function validFeatured(id) {
  return typeof id === 'string' && Object.hasOwn(featuredLists, id);
}
