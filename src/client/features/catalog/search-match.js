// @ts-check
/**
 * Crea una instancia aislada de SearchMatch.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSearchMatch() {
  const clean = (value) =>
    String(value || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  function distance(a, b) {
    const rows = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
    for (let i = 0; i <= a.length; i++) rows[i][0] = i;
    for (let j = 0; j <= b.length; j++) rows[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        rows[i][j] = Math.min(
          rows[i - 1][j] + 1,
          rows[i][j - 1] + 1,
          rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        );
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
          rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    return rows[a.length][b.length];
  }
  function score(query, title) {
    const q = clean(query).slice(0, 120),
      t = clean(title).slice(0, 220);
    if (!q || !t) return 0;
    if (q === t) return 100;
    if (t.startsWith(q)) return 95;
    if (t.includes(q)) return 90;
    const compact = q.replaceAll(' ', ''),
      target = t.replaceAll(' ', '');
    if (target.includes(compact)) return 85;
    if (compact.length < 4) return 0;
    const words = t.split(' '),
      tokens = q.split(' ').filter((w) => w.length > 1);
    if (!tokens.length) return 0;
    let errors = 0;
    for (const token of tokens) {
      const compare = (word) =>
        Math.abs(token.length - word.length) > 2 ? 3 : distance(token, word);
      const best = Math.min(compare(target), ...words.map(compare));
      if (best > (token.length < 4 ? 0 : token.length < 8 ? 1 : 2)) return 0;
      errors += best;
    }
    return Math.max(1, 75 - errors * 8);
  }
  function rank(query, items) {
    const { term, year } = splitYear(query);
    if (year) {
      items = items.filter((item) => String(item.year).slice(0, 4) === year);
      query = term;
    }
    const seen = new Set();
    return items
      .map((item) => ({
        item,
        score: Math.max(
          score(query, item.title),
          item.originalTitle ? score(query, item.originalTitle) : 0,
        ),
      }))
      .filter(({ item, score }) => {
        const key = item.type + ':' + item.id;
        if (!score || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, 'es'))
      .map(({ item }) => item);
  }
  return { clean, distance, score, rank };
}

export function splitYear(query) {
  const hit = String(query).match(/^(.+?)\s+\(((?:19|20)\d{2})\)$/);
  return hit ? { term: hit[1], year: hit[2] } : { term: query };
}
