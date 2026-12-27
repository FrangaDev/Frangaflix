// Se consulta por el identificador de la película, nunca por coincidencia de título.
export function castQuery(id) {
  if (!/^[1-9]\d{0,11}$/.test(String(id))) throw Error('Película no válida');
  return `SELECT ?name ?photo ?person ?role ?order WHERE {
 ?film wdt:P4947 "${id}"; p:P161 ?statement.
 ?statement ps:P161 ?actor.
 ?actor rdfs:label ?name. FILTER(LANG(?name)="en")
 OPTIONAL {?statement pq:P1545 ?order}
 OPTIONAL {?statement pq:P4633 ?role}
 OPTIONAL {?actor wdt:P18 ?photo}
 OPTIONAL {?actor wdt:P4985 ?person}
 } LIMIT 100`;
}
export function commonsPhoto(url) {
  const match =
    /^https?:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\/([^/?#]+\.(?:jpe?g|png|webp))(?:\?width=250)?$/i.exec(
      url || '',
    );
  if (!match) return '';
  try {
    const file = decodeURIComponent(match[1]);
    if (/[\\/]/.test(file)) return '';
    return (
      'https://commons.wikimedia.org/wiki/Special:FilePath/' +
      encodeURIComponent(file) +
      '?width=250'
    );
  } catch {
    return '';
  }
}
export function movieRows(rows) {
  return rows
    .map((r) => ({
      name: r.name?.value || '',
      character: r.role?.value || '',
      image: commonsPhoto(r.photo?.value),
      tmdbPerson: r.person?.value,
      order: Number(r.order?.value) || 9999,
    }))
    .filter((r) => r.name)
    .sort((a, b) => Number(!!b.image) - Number(!!a.image) || a.order - b.order);
}
export function completeCast(...groups) {
  const members = [];
  const key = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  for (const group of groups)
    for (const row of group) {
      const actor = members.find((m) =>
        m.tmdbPerson && row.tmdbPerson
          ? m.tmdbPerson === row.tmdbPerson
          : key(m.name) === key(row.name),
      );
      if (!actor) members.push({ ...row });
      else
        for (const field of ['tmdbPerson', 'image', 'character'])
          if (!actor[field] && row[field]) actor[field] = row[field];
    }
  return members.slice(0, 30);
}
