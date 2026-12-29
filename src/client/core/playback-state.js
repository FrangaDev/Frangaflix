// @ts-check
import { languageTag, safeResumeSource } from '../../shared/track-preferences.js';
import { browserEnvironment } from './environment.js';

/**
 * Crea una instancia aislada de PlaybackState.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createPlaybackState(host = globalThis) {
  const environment = browserEnvironment(host);

  const text = (v, n = 220) => (typeof v === 'string' ? v.slice(0, n) : ''),
    num = (v, min, max, fallback) =>
      Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Number(v))) : fallback;
  function sanitize(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const s = value.subtitle,
      subtitle =
        s && typeof s === 'object'
          ? {
              enabled: s.enabled === true,
              ...(s.source === 'embedded' ? { forced: s.forced === true } : {}),
              source: [
                'embedded',
                'provider',
                'subtitlecat',
                'opensubtitles-v3-stremio',
                'local',
              ].includes(s.source)
                ? s.source
                : 'provider',
              label: text(s.label),
              lang: text(s.lang, 30),
              path: /^\/subs\/\d+\/[^/?#]+\.(srt|html)$/i.test(s.path || '') ? s.path : '',
              fileId: /^\d{1,15}$/.test(String(s.fileId || '')) ? String(s.fileId) : '',
              imdb: /^tt\d{1,12}$/.test(s.imdb || '') ? s.imdb : '',
            }
          : null;
    const c = value.appearance || {};
    return {
      ...(languageTag(value.audio) ? { audio: languageTag(value.audio) } : {}),
      ...safeResumeSource(value.resumeSource),
      provider: /^[a-z0-9_]{1,50}$/.test(value.provider || '') ? value.provider : '',
      subtitle,
      subtitlePreference: ['es-419', 'es', 'en', 'off'].includes(value.subtitlePreference)
        ? value.subtitlePreference
        : 'es-419',
      autoSubtitles: value.autoSubtitles !== false,
      showOtherSubtitleLanguages: value.showOtherSubtitleLanguages === true,
      offset: num(value.offset, -600, 600, 0),
      rate: num(value.rate, 0.85, 1.15, 1),
      appearance: {
        size: Math.round(num(c.size, 14, 64, 26)),
        position: ['bottom', 'middle', 'top', 'custom'].includes(c.position)
          ? c.position
          : 'bottom',
        vertical: num(c.vertical, 8, 88, 84),
        color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '#ffffff',
        background: c.background !== false,
        opacity: num(c.opacity, 0, 100, 65),
        shadow: c.shadow !== false,
      },
    };
  }
  function subtitle(sub, imdb = '') {
    if (!sub) return { enabled: false };
    let fileId = '';
    try {
      const local = new environment.URL(sub.url, environment.location.origin),
        url = new environment.URL(local.searchParams.get('url') || local.href);
      fileId = url.pathname.match(/\/file\/(\d+)\/?$/)?.[1] || '';
    } catch {
      // Guardar el resto de las preferencias aunque no haya identificador de archivo.
    }
    return sanitize({
      subtitle: {
        enabled: true,
        source: sub.source || 'provider',
        label: sub.label || '',
        lang: sub.lang || sub.language || '',
        path: sub.path || '',
        imdb,
        fileId,
      },
    }).subtitle;
  }
  return { sanitize, subtitle };
}
