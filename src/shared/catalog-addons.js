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
