// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de SubtitleMatch.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSubtitleMatch(host = globalThis) {
  const environment = browserEnvironment(host);

  const normalize = (value) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const filename = (value) => {
    try {
      let url = new environment.URL(value);
      for (let i = 0; i < 4; i++) {
        const embedded = url.searchParams.get('url'),
          path = url.searchParams.get('path');
        if (embedded) url = new environment.URL(embedded);
        else if (path && path.startsWith('/api/proxy?'))
          url = new environment.URL(path, 'https://api.framextv.tech');
        else break;
      }
      return decodeURIComponent(url.pathname.split('/').pop() || '');
    } catch {
      return '';
    }
  };
  const release = (sub) =>
    [
      sub.release,
      sub.releaseName,
      sub.fileName,
      sub.filename,
      sub.subtitleFileName,
      sub.movieReleaseName,
      sub.label,
    ]
      .filter(Boolean)
      .join(' ');
  const edition = (text) => {
    const s = normalize(text);
    return ['extended', 'unrated', 'uncut', 'remastered', 'theatrical']
      .filter((word) => new RegExp('\\b' + word + '\\b').test(s))
      .concat(/director.?s? cut/.test(s) ? ['directors cut'] : []);
  };
  const fps = (value) => {
    if (typeof value === 'string' && /^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/.test(value)) {
      const [a, b] = value.split('/').map(Number);
      return b ? a / b : 0;
    }
    const n = Number(value);
    return Number.isFinite(n) && n >= 10 && n <= 120 ? n : 0;
  };
  function isSpanish(sub) {
    const explicit = normalize(sub.lang || sub.language || '');
    const known = explicit && !/^(unknown|undefined|und|sin idioma)$/.test(explicit),
      name = known ? explicit : normalize(sub.label);
    return (
      /^(es(?: |$)|spa$|spl$|spanish(?: |$)|espanol(?: |$)|castellano(?: |$)|latino$|latam$|lat$)/.test(
        name,
      ) ||
      (!known && /\b(espanol|spanish|castellano)\b/.test(name))
    );
  }
  function assess(sub, context = {}, cues = sub.cues) {
    const preference = context.preference || 'es-419',
      name = release(sub),
      language = normalize(sub.lang || sub.language || name);
    const spanish =
        /\b(es|spa|spl|spanish|espanol)\b/.test(language) || /\bes 419\b/.test(language),
      english = /\b(en|eng|english|ingles)\b/.test(language);
    let eligible =
      preference !== 'off' &&
      (preference === 'en' ? english : spanish) &&
      sub.source !== 'local' &&
      !(sub.source === 'subtitlecat' && !sub.confident && !sub.cues);
    let compatible = true;
    let score =
      preference === 'es-419' &&
      /latino|\bes 419\b|\bspl\b/.test(normalize([sub.lang, sub.language, sub.label].join(' ')))
        ? 3
        : 0;
    const reasons = [];
    const source = context.source || {},
      sourceName = [
        source.release,
        source.releaseName,
        source.fileName,
        source.filename,
        filename(source.url),
      ]
        .filter(Boolean)
        .join(' '),
      sourceText = normalize(sourceName),
      subText = normalize(name);
    const sourceEdition = edition(sourceName),
      subEdition = edition(name),
      cuts = ['extended', 'theatrical', 'directors cut', 'unrated', 'uncut'],
      sourceCuts = sourceEdition.filter((value) => cuts.includes(value)),
      subCuts = subEdition.filter((value) => cuts.includes(value));
    if (
      sourceCuts.length &&
      subCuts.length &&
      !sourceCuts.some((value) => subCuts.includes(value))
    ) {
      score -= 80;
      eligible = false;
      compatible = false;
      reasons.push('Edición distinta');
    } else if (
      sourceCuts.some((value) => subCuts.includes(value)) ||
      (!sourceCuts.length &&
        sourceEdition.length &&
        sourceEdition.every((value) => subEdition.includes(value)))
    ) {
      score += 35;
      reasons.push('Misma edición');
    } else if (
      !sourceEdition.length &&
      subEdition.some((value) => ['extended', 'unrated', 'uncut', 'directors cut'].includes(value))
    ) {
      score -= 12;
      reasons.push('Edición especial sin confirmar');
    }
    const ep =
      name.match(/\bs(\d{1,3})[ ._-]*e(\d{1,4})\b/i) || name.match(/\b(\d{1,3})x(\d{1,4})\b/i);
    if (
      context.media?.type === 'tv' &&
      ((Number(sub.season) > 0 &&
        (Number(sub.season) !== Number(context.episode?.season) ||
          Number(sub.episode) !== Number(context.episode?.episode))) ||
        (ep &&
          (Number(ep[1]) !== Number(context.episode?.season) ||
            Number(ep[2]) !== Number(context.episode?.episode))))
    ) {
      eligible = false;
      compatible = false;
      score -= 100;
      reasons.push('Otro episodio');
    }
    const subFps = fps(sub.fps || sub.frameRate),
      videoFps = fps(context.fps || source.fps || source.frameRate);
    if (subFps && videoFps) {
      if (Math.abs(subFps / videoFps - 1) < 0.002) {
        score += 15;
        reasons.push('FPS compatibles');
      } else {
        score -= 25;
        reasons.push('FPS distintos');
      }
    }
    const sourceWords = sourceText
      .split(' ')
      .filter(
        (word) =>
          word.length > 2 &&
          !/^(?:m3u8|mp4|index|master|playlist|video|stream|main|\d+)$/.test(word),
      );
    const titleWords = normalize(context.media?.title).split(' ');
    const shared = [...new Set(sourceWords)].filter(
      (word) => !titleWords.includes(word) && subText.split(' ').includes(word),
    );
    if (shared.length >= 3) {
      score += Math.min(25, shared.length * 4);
      reasons.push('Versión del archivo parecida');
    }
    const group = sourceName.match(/-([a-z0-9]{2,20})(?:\.[a-z0-9]{2,4})?$/i)?.[1];
    if (
      group &&
      !/^(1080p|720p|2160p|x264|x265|h264|h265|webrip|webdl|bluray)$/i.test(group) &&
      new RegExp('\\b' + group + '\\b', 'i').test(name)
    ) {
      score += 25;
      reasons.push('Mismo grupo de versión');
    }
    const saved = context.saved;
    if (
      saved &&
      saved.label === sub.label &&
      (saved.source || 'provider') === (sub.source || 'provider')
    )
      score += 6;
    const duration = Number(context.duration);
    let timingChecked = false;
    if (Array.isArray(cues)) {
      const valid = cues.filter(
        (cue) =>
          Number.isFinite(cue.start) &&
          Number.isFinite(cue.end) &&
          cue.start >= 0 &&
          cue.end > cue.start,
      );
      if (!valid.length) {
        eligible = false;
        compatible = false;
        reasons.push('Tiempos no válidos');
      } else if (Number.isFinite(duration) && duration > 0) {
        timingChecked = true;
        const end = valid.reduce((end, cue) => Math.max(end, cue.end), 0);
        if (end > duration + Math.max(30, duration * 0.02)) {
          eligible = false;
          compatible = false;
          score -= 100;
          reasons.push('Los subtítulos exceden el video');
        } else {
          score += 5;
          reasons.push('Tiempos dentro del video');
          if (duration >= 600 && valid.length >= 40 && end < duration * 0.55) {
            score -= 35;
            eligible = false;
            compatible = false;
            reasons.push('Posible subtítulo incompleto');
          }
        }
      }
    }
    const evidence = reasons.some((reason) =>
      [
        'Misma edición',
        'Mismo grupo de versión',
        'Versión del archivo parecida',
        'FPS compatibles',
      ].includes(reason),
    );
    const label = !compatible
      ? 'Posible versión distinta'
      : evidence && timingChecked && score >= 30
        ? 'Mejor coincidencia'
        : 'Coincidencia aproximada';
    return { eligible, compatible, score, reasons, timingChecked, label };
  }
  function rank(items, context) {
    return items
      .map((sub, index) => ({ sub, index, ...assess(sub, context) }))
      .sort(
        (a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score || a.index - b.index,
      );
  }
  async function select(items, context, load, { signal, limit = 4 } = {}) {
    const candidates = rank(items, context)
        .filter((item) => item.eligible)
        .slice(0, limit),
      results = [];
    for (let start = 0; start < candidates.length; start += 2) {
      signal?.throwIfAborted();
      const batch = await Promise.allSettled(
        candidates.slice(start, start + 2).map(async (item) => {
          const cues = await load(item.sub, signal);
          return { ...item, cues, ...assess(item.sub, context, cues) };
        }),
      );
      for (const result of batch)
        if (result.status === 'fulfilled' && result.value.eligible) results.push(result.value);
    }
    signal?.throwIfAborted();
    return results.sort((a, b) => b.score - a.score || a.index - b.index)[0] || null;
  }
  return { assess, rank, select, isSpanish };
}
