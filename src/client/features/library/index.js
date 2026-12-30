// @ts-check
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de Backups.
 * @param {{account: any, preferences?: any, captions: any, metadata: any, resume: any, sourceHealth: any, store: any}} dependencies Contratos suministrados desde main.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createBackups(dependencies, host = globalThis) {
  const environment = browserEnvironment(host);

  const keys = [
    'fran-cinema-favorites',
    'fran-cinema-history',
    'frangaflix-watched',
    'frangaflix-preferences',
    'fran-cinema-caption-style',
    'fran-cinema-caption-offsets',
    'frangaflix-subtitle-versions',
    'frangaflix-source-health',
    'frangaflix-source-health-v4',
    'frangaflix-source-qoe-v1',
  ];
  const mediaKey = /^(movie|tv):\d+$/,
    episodeKey = /^(movie|tv):\d+(?::\d+:\d+)?$/;
  const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const text = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
  const number = (v, max = 604800) =>
    Number.isFinite(Number(v)) ? Math.max(0, Math.min(max, Number(v))) : 0;
  function records(input, limit, pattern, clean) {
    if (!plain(input)) throw Error('El respaldo tiene una sección inválida.');
    if (Object.keys(input).length > limit) throw Error('El respaldo tiene demasiados registros.');
    return Object.fromEntries(
      Object.entries(input).map(([k, v]) => {
        if (!pattern.test(k) || !plain(v)) throw Error('El respaldo contiene registros inválidos.');
        return [k, clean(v, k)];
      }),
    );
  }
  function media(v, k) {
    if (
      !/^\d+$/.test(String(v.id)) ||
      !['movie', 'tv'].includes(v.type) ||
      k !== v.type + ':' + v.id
    )
      throw Error('Hay un título con identificador inválido.');
    return {
      id: String(v.id),
      type: v.type,
      title: text(v.title),
      year: text(String(v.year || ''), 4),
      rating: number(v.rating, 10),
      poster: dependencies.metadata.safeImage(v.poster),
      backdrop: dependencies.metadata.safeImage(v.backdrop),
      overview: text(v.overview, 6000),
      imdb: /^tt\d+$/.test(v.imdb || '') ? v.imdb : '',
      genres: Array.isArray(v.genres)
        ? v.genres.filter((g) => typeof g === 'string').slice(0, 15)
        : [],
      language: text(v.language, 30),
    };
  }
  function sanitize(payload) {
    if (
      !plain(payload) ||
      payload.app !== 'frangaflix' ||
      payload.version !== 1 ||
      !plain(payload.data)
    )
      throw Error('Elegí un respaldo JSON de Frangaflix compatible.');
    const d = payload.data,
      out = {};
    for (const key of keys) {
      if (!(key in d)) continue;
      if (key === 'fran-cinema-favorites') out[key] = records(d[key], 2000, mediaKey, media);
      else if (key === 'fran-cinema-history')
        out[key] = records(d[key], 2000, mediaKey, (v, k) => ({
          ...media(v, k),
          season: Math.max(1, Math.floor(number(v.season, 1000))),
          episode: Math.max(1, Math.floor(number(v.episode, 10000))),
          time: number(v.time),
          duration: number(v.duration),
          updated: number(v.updated, 1e14),
          completed: v.completed === true,
          upNext: v.type === 'tv' && v.upNext === true,
          dismissed: v.dismissed === true,
          playback: dependencies.resume?.sanitize(v.playback) || null,
        }));
      else if (key === 'frangaflix-watched')
        out[key] = records(d[key], 10000, episodeKey, (v) => ({
          season: Math.max(1, Math.floor(number(v.season, 1000))),
          episode: Math.max(1, Math.floor(number(v.episode, 10000))),
          updated: number(v.updated, 1e14),
        }));
      else if (key === 'frangaflix-preferences') {
        const v = d[key];
        if (!plain(v)) throw Error('Preferencias inválidas.');
        out[key] = {
          quality: /^(auto|\d{2,4})$/.test(v.quality || '') ? v.quality : 'auto',
          playbackProfile: ['stable', 'saving', 'balanced', 'quality'].includes(v.playbackProfile)
            ? v.playbackProfile
            : 'balanced',
          audio: text(v.audio, 50),
          subtitle: ['es-419', 'es', 'en', 'off'].includes(v.subtitle) ? v.subtitle : 'es-419',
          autoSubtitles: v.autoSubtitles !== false,
          showOtherSubtitleLanguages: v.showOtherSubtitleLanguages === true,
          autoNext: v.autoNext !== false,
          mode: v.mode === 'embed' ? 'embed' : 'direct',
          provider: /^[a-z0-9_]{1,50}$/.test(v.provider || '') ? v.provider : '',
          speed: [0.75, 1, 1.25, 1.5, 2].includes(Number(v.speed)) ? Number(v.speed) : 1,
          volume: Math.max(
            0,
            Math.min(1, Number.isFinite(Number(v.volume)) ? Number(v.volume) : 1),
          ),
          muted: v.muted === true,
        };
      } else if (key === 'fran-cinema-caption-style')
        out[key] = dependencies.captions.sanitize(d[key]);
      else if (key === 'fran-cinema-caption-offsets')
        out[key] = records(d[key], 100, episodeKey, (v) => ({
          seconds: Math.max(-600, Math.min(600, Number(v.seconds) || 0)),
          rate: Math.max(0.85, Math.min(1.15, Number(v.rate) || 1)),
          updated: number(v.updated, 1e14),
        }));
      else if (key === 'frangaflix-subtitle-versions')
        out[key] = records(d[key], 100, episodeKey, (v) => ({
          source: ['provider', 'opensubtitles-v3-stremio', 'subtitlecat', 'local'].includes(
            v.source,
          )
            ? v.source
            : 'provider',
          label: text(v.label, 220),
          path: /^\/subs\/\d+\/[^/]+\.(html|srt)$/i.test(v.path || '') ? v.path : '',
          lang: text(v.lang, 30),
          imdb: /^tt\d+$/.test(v.imdb || '') ? v.imdb : '',
          updated: number(v.updated, 1e14),
        }));
      else if (key === 'frangaflix-source-health' || key === 'frangaflix-source-health-v4')
        out[key] = records(d[key], 50, /^[a-z0-9_]{1,50}$/, (v) => ({
          success: number(v.success, 10000),
          failure: number(v.failure, 10000),
          lastSuccess: number(v.lastSuccess, 1e14),
          lastFailure: number(v.lastFailure, 1e14),
        }));
      else if (key === 'frangaflix-source-qoe-v1')
        out[key] = records(
          d[key],
          80,
          /^[a-z0-9_]{1,50}\|[a-z0-9.-]{1,120}\|[^|/?#]{1,70}$/i,
          (v) => ({
            provider: text(v.provider, 50),
            host: text(v.host, 120),
            label: text(v.label, 70),
            runs: number(v.runs, 100),
            success: number(v.success, 100),
            failure: number(v.failure, 100),
            startupMs: number(v.startupMs, 300000),
            rebufferCount: number(v.rebufferCount, 100),
            rebufferMs: number(v.rebufferMs, 3600000),
            playMs: number(v.playMs, 86400000),
            lastSuccess: number(v.lastSuccess, 1e14),
            lastFailure: number(v.lastFailure, 1e14),
          }),
        );
    }
    return out;
  }
  const storageGet = (key) =>
    key === 'frangaflix-preferences' && dependencies.preferences
      ? JSON.stringify(dependencies.preferences.snapshot())
      : dependencies.account?.handles(key)
        ? JSON.stringify(dependencies.account.read(key, {}))
        : environment.localStorage.getItem(key);
  const storageSet = (key, value) => {
    if (key === 'frangaflix-preferences' && dependencies.preferences)
      return dependencies.preferences.restore(JSON.parse(value || '{}'));
    if (dependencies.account?.handles(key))
      dependencies.account.save(key, JSON.parse(value || '{}'));
    else if (value === null) environment.localStorage.removeItem(key);
    else environment.localStorage.setItem(key, value);
  };
  function snapshot() {
    const data = {};
    for (const key of keys) {
      try {
        data[key] = JSON.parse(storageGet(key)) || {};
      } catch {
        data[key] = {};
      }
    }
    return {
      app: 'frangaflix',
      version: 1,
      exportedAt: new environment.Date().toISOString(),
      data,
    };
  }
  function importData(payload) {
    const data = sanitize(payload),
      previous = {};
    try {
      for (const [key, incoming] of Object.entries(data)) {
        previous[key] = storageGet(key);
        let existing = {};
        try {
          existing = JSON.parse(previous[key]) || {};
        } catch {
          // Combinar con un objeto vacío si el contenido previo no es JSON válido.
        }
        storageSet(key, JSON.stringify({ ...existing, ...incoming }));
      }
    } catch (e) {
      for (const [key, value] of Object.entries(previous)) {
        try {
          storageSet(key, value);
        } catch {
          // Intentar restaurar las demás claves; el error de importación se informa después.
        }
      }
      throw Error('No se pudo importar. Revisá la sesión y el espacio del navegador.');
    }
    environment.window.dispatchEvent(new environment.Event('frangaflix:library-updated'));
    return Object.keys(data).length;
  }
  const el = (id) => environment.document.getElementById(id);
  function showHealth() {
    const list = el('source-health-list');
    list.replaceChildren();
    const data = dependencies.sourceHealth.read();
    for (const provider of dependencies.sourceHealth.order(Object.keys(data))) {
      const p = environment.document.createElement('p');
      p.className = 'fine';
      p.textContent =
        provider +
        ' · ' +
        data[provider].success +
        ' reproducciones estables · ' +
        data[provider].failure +
        ' fallos';
      list.append(p);
    }
    const sources = Object.values(dependencies.sourceHealth.readSources?.() || {})
      .sort((a, b) => (b.lastSuccess || b.lastFailure || 0) - (a.lastSuccess || a.lastFailure || 0))
      .slice(0, 10);
    if (sources.length) {
      const title = environment.document.createElement('h4');
      title.textContent = 'Rendimiento por fuente';
      list.append(title);
      for (const source of sources) {
        const p = environment.document.createElement('p');
        p.className = 'fine';
        p.textContent = `${source.provider || 'auto'} · ${source.host || source.label} · inicio ${Math.round((source.startupMs || 0) / 100) / 10} s · ${Math.round(source.rebufferCount || 0)} cortes`;
        list.append(p);
      }
    }
    if (!Object.keys(data).length && !sources.length)
      list.textContent = 'Se completará a medida que reproduzcas videos.';
  }
  el('data-tools').onclick = () => {
    showHealth();
    el('data-dialog').showModal();
  };
  el('data-close').onclick = () => el('data-dialog').close();
  el('export-data').onclick = () => {
    dependencies.store.save('fran-cinema-history', dependencies.store.playbackHistory);
    const blob = new environment.Blob([JSON.stringify(snapshot(), null, 2)], {
        type: 'application/json',
      }),
      url = environment.URL.createObjectURL(blob),
      link = environment.document.createElement('a');
    link.href = url;
    link.download =
      'Frangaflix-respaldo-' + new environment.Date().toISOString().slice(0, 10) + '.json';
    link.click();
    environment.setTimeout(() => environment.URL.revokeObjectURL(url), 1000);
    el('data-status').textContent = 'Respaldo descargado. Podés importarlo desde otro navegador.';
  };
  el('import-data').onchange = async () => {
    const file = el('import-data').files[0];
    if (!file) return;
    try {
      if (file.size > 8000000) throw Error('El respaldo debe pesar menos de 8 MB.');
      const sections = importData(JSON.parse(await file.text()));
      el('data-status').textContent =
        'Importadas ' + sections + ' secciones. Actualizando Frangaflix…';
      environment.setTimeout(() => environment.location.reload(), 900);
    } catch (e) {
      el('data-status').textContent = e.message || 'No pudimos leer ese respaldo.';
    } finally {
      el('import-data').value = '';
    }
  };
  return { sanitize, snapshot, importData };
}
