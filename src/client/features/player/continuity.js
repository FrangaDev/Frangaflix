import { describeSources } from './source-cards.js';

// No persistir títulos, servidores, rutas firmadas ni credenciales.
export function identity(source, card) {
  const id = /^[a-f0-9]{32}$/.test(source.sourceId) ? source.sourceId : '';
  return {
    id,
    profile: [
      card.quality,
      card.format,
      card.video,
      card.audio,
      card.release,
      [...card.languages].sort().join(','),
    ].join('|'),
  };
}
export function viableSources(list) {
  return list.filter(
    (s) =>
      s?.url &&
      (!Array.isArray(s.transports) || s.transports.length) &&
      !/^(text\/html|application\/(?:json|problem\+json))(?:;|$)/i.test(s.mime || ''),
  );
}
export function prioritize(list, provider, health, host, previous) {
  if (list.length < 2) return list;
  const cards = describeSources(list, provider, health, host);
  const priority = cards.map((card) => {
    const key = identity(list[card.index], card);
    if (card.failed) return -1;
    if (key.id && key.id === previous?.id) return 2;
    return key.profile === previous?.profile ? 1 : 0;
  });
  return cards.sort((a, b) => priority[b.index] - priority[a.index]).map((c) => list[c.index]);
}

// La línea de tiempo del navegador permite detectar pistas activas fuera de intervalo.
// La coincidencia con el diálogo requiere que el oyente marque la frase.
export function syncMonitor() {
  let count = 0,
    last = -1,
    previous = 0;
  return (time, cues) => {
    if (!Number.isFinite(time) || !cues?.length || time <= last || time - last > 2) count = 0;
    last = time;
    if (!cues?.length) return false;
    let gap = Infinity;
    for (const cue of cues) {
      const delta =
        time < cue.startTime ? cue.startTime - time : time > cue.endTime ? cue.endTime - time : 0;
      if (Math.abs(delta) < Math.abs(gap)) gap = delta;
    }
    if (!Number.isFinite(gap) || Math.abs(gap) < 0.75) {
      count = 0;
      return false;
    }
    count = gap * previous > 0 ? count + 1 : 1;
    previous = gap;
    return count >= 4;
  };
}

export function closestDialogue(cues, at) {
  if (!cues?.length || !Number.isFinite(at)) return null;
  let lo = 0,
    hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].startTime < at) lo = mid + 1;
    else hi = mid;
  }
  const cue = [cues[lo - 1], cues[lo]]
    .filter(Boolean)
    .sort((a, b) => Math.abs(at - a.startTime) - Math.abs(at - b.startTime))[0];
  if (!cue || Math.abs(at - cue.startTime) > 10) return null;
  return {
    text: String(cue.text || '').slice(0, 90),
    delta: Math.round((at - cue.startTime) * 2) / 2,
  };
}
