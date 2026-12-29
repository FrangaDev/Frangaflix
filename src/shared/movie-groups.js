import { expandFranchises } from './franchises.js';
import tags from './movie-genres.json' with { type: 'json' };
export function movieGroups() {
  const movie = (id, imdb, title, date) => ({
    imdb,
    genres: tags[imdb] || [],
    poster: 'https://images.metahub.space/poster/medium/' + imdb + '/img',
    id: String(id),
    type: 'movie',
    title,
    date,
    year: date.slice(0, 4),
  });
  const groups = [
    {
      id: 'infinity',
      name: 'Marvel · Saga del Infinito',
      phases: [0, 6, 12],
      items: [
        movie(1726, 'tt0371746', 'Iron Man', '2008-05-02'),
        movie(1724, 'tt0800080', 'Hulk: el hombre increíble', '2008-06-13'),
        movie(10138, 'tt1228705', 'Iron Man 2', '2010-05-07'),
        movie(10195, 'tt0800369', 'Thor', '2011-05-06'),
        movie(1771, 'tt0458339', 'Capitán América: el primer vengador', '2011-07-22'),
        movie(24428, 'tt0848228', 'Los Vengadores', '2012-05-04'),
        movie(68721, 'tt1300854', 'Iron Man 3', '2013-05-03'),
        movie(76338, 'tt1981115', 'Thor: un mundo oscuro', '2013-11-08'),
        movie(100402, 'tt1843866', 'Capitán América y el Soldado del Invierno', '2014-04-04'),
        movie(118340, 'tt2015381', 'Guardianes de la Galaxia', '2014-08-01'),
        movie(99861, 'tt2395427', 'Avengers: era de Ultrón', '2015-05-01'),
        movie(102899, 'tt0478970', 'Ant-Man: el hombre hormiga', '2015-07-17'),
        movie(271110, 'tt3498820', 'Capitán América: Civil War', '2016-05-06'),
        movie(284052, 'tt1211837', 'Doctor Strange: hechicero supremo', '2016-11-04'),
        movie(283995, 'tt3896198', 'Guardianes de la Galaxia Vol. 2', '2017-05-05'),
        movie(315635, 'tt2250912', 'Spider-Man: de regreso a casa', '2017-07-07'),
        movie(284053, 'tt3501632', 'Thor: Ragnarok', '2017-11-03'),
        movie(284054, 'tt1825683', 'Pantera Negra', '2018-02-16'),
        movie(299536, 'tt4154756', 'Avengers: Infinity War', '2018-04-27'),
        movie(363088, 'tt5095030', 'Ant-Man y la Avispa', '2018-07-06'),
        movie(299537, 'tt4154664', 'Capitana Marvel', '2019-03-08'),
        movie(299534, 'tt4154796', 'Avengers: Endgame', '2019-04-26'),
        movie(429617, 'tt6320628', 'Spider-Man: lejos de casa', '2019-07-02'),
      ],
    },
    {
      id: 'harry-potter',
      name: 'Harry Potter',
      items: [
        movie(671, 'tt0241527', 'Harry Potter y la piedra filosofal', '2001-11-16'),
        movie(672, 'tt0295297', 'Harry Potter y la cámara secreta', '2002-11-15'),
        movie(673, 'tt0304141', 'Harry Potter y el prisionero de Azkaban', '2004-06-04'),
        movie(674, 'tt0330373', 'Harry Potter y el cáliz de fuego', '2005-11-18'),
        movie(675, 'tt0373889', 'Harry Potter y la Orden del Fénix', '2007-07-11'),
        movie(767, 'tt0417741', 'Harry Potter y el misterio del príncipe', '2009-07-15'),
        movie(
          12444,
          'tt0926084',
          'Harry Potter y las reliquias de la muerte: parte 1',
          '2010-11-19',
        ),
        movie(
          12445,
          'tt1201607',
          'Harry Potter y las reliquias de la muerte: parte 2',
          '2011-07-15',
        ),
      ],
    },
    {
      id: 'lotr',
      name: 'El señor de los anillos',
      universe: 'middle-earth',
      items: [
        movie(120, 'tt0120737', 'La comunidad del anillo', '2001-12-19'),
        movie(121, 'tt0167261', 'Las dos torres', '2002-12-18'),
        movie(122, 'tt0167260', 'El retorno del rey', '2003-12-17'),
      ],
    },
    {
      id: 'hobbit',
      name: 'El hobbit',
      universe: 'middle-earth',
      items: [
        movie(49051, 'tt0903624', 'Un viaje inesperado', '2012-12-14'),
        movie(57158, 'tt1170358', 'La desolación de Smaug', '2013-12-13'),
        movie(122917, 'tt2310332', 'La batalla de los cinco ejércitos', '2014-12-17'),
      ],
    },
    {
      id: 'matrix',
      name: 'Matrix',
      items: [
        movie(603, 'tt0133093', 'Matrix', '1999-03-31'),
        movie(604, 'tt0234215', 'Matrix recargado', '2003-05-15'),
        movie(605, 'tt0242653', 'Matrix revoluciones', '2003-11-05'),
        movie(624860, 'tt10838180', 'Matrix resurrecciones', '2021-12-22'),
      ],
    },
    {
      id: 'star-wars',
      name: 'Star Wars · Saga Skywalker',
      items: [
        movie(11, 'tt0076759', 'Una nueva esperanza', '1977-05-25'),
        movie(1891, 'tt0080684', 'El imperio contraataca', '1980-05-21'),
        movie(1892, 'tt0086190', 'El retorno del Jedi', '1983-05-25'),
        movie(1893, 'tt0120915', 'La amenaza fantasma', '1999-05-19'),
        movie(1894, 'tt0121765', 'El ataque de los clones', '2002-05-16'),
        movie(1895, 'tt0121766', 'La venganza de los Sith', '2005-05-19'),
        movie(140607, 'tt2488496', 'El despertar de la Fuerza', '2015-12-18'),
        movie(181808, 'tt2527336', 'Los últimos Jedi', '2017-12-15'),
        movie(181812, 'tt2527338', 'El ascenso de Skywalker', '2019-12-20'),
      ],
    },
    {
      id: 'john-wick',
      name: 'John Wick',
      items: [
        movie(245891, 'tt2911666', 'John Wick', '2014-10-24'),
        movie(324552, 'tt4425200', 'John Wick: capítulo 2', '2017-02-10'),
        movie(458156, 'tt6146586', 'John Wick: capítulo 3 — Parabellum', '2019-05-17'),
        movie(603692, 'tt10366206', 'John Wick: capítulo 4', '2023-03-24'),
      ],
    },
    {
      id: 'back-to-the-future',
      name: 'Volver al futuro',
      items: [
        movie(105, 'tt0088763', 'Volver al futuro', '1985-07-03'),
        movie(165, 'tt0096874', 'Volver al futuro II', '1989-11-22'),
        movie(196, 'tt0099088', 'Volver al futuro III', '1990-05-25'),
      ],
    },
    {
      id: 'pirates',
      name: 'Piratas del Caribe',
      items: [
        movie(22, 'tt0325980', 'La maldición del Perla Negra', '2003-07-09'),
        movie(58, 'tt0383574', 'El cofre de la muerte', '2006-07-07'),
        movie(285, 'tt0449088', 'En el fin del mundo', '2007-05-25'),
        movie(1865, 'tt1298650', 'Navegando aguas misteriosas', '2011-05-20'),
        movie(166426, 'tt1790809', 'La venganza de Salazar', '2017-05-26'),
      ],
    },
  ];
  expandFranchises(groups, movie);
  return groups;
}
