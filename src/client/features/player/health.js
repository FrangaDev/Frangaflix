// @ts-check
import { usesTorBoxTransport } from '../../../shared/personal-addons.js';
import { fallbackFrameProviders } from '../../../shared/frame-providers.js';
import { browserEnvironment } from '../../core/environment.js';

/**
 * Crea una instancia aislada de SourceHealth.
 * @param {object} host APIs del navegador o entorno de prueba.
 * @returns {object} API pública de la funcionalidad.
 */
export function createSourceHealth(host = globalThis) {
  const environment = browserEnvironment(host);

  const providerStorage = 'frangaflix-source-health-v4',
    qoeStorage = 'frangaflix-source-qoe-v1',
    defaults = Object.keys(fallbackFrameProviders);
  function readKey(key) {
    try {
      return JSON.parse(environment.localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  }
  function writeKey(key, value) {
    try {
      environment.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // La persistencia de estadísticas es opcional cuando el almacenamiento falla.
    }
  }
  function read() {
    return readKey(providerStorage);
  }
  function record(provider, ok) {
    if (!/^[a-z0-9_]{1,50}$/.test(provider || '')) return;
    const data = read(),
      old = data[provider] || {};
    data[provider] = {
      success: (old.success || 0) + (ok ? 1 : 0),
      failure: (old.failure || 0) + (ok ? 0 : 1),
      lastSuccess: ok ? environment.Date.now() : old.lastSuccess || 0,
      lastFailure: ok ? old.lastFailure || 0 : environment.Date.now(),
    };
    writeKey(providerStorage, data);
  }
  function coolingDown(provider, data = read(), now = environment.Date.now()) {
    const h = data[provider] || {};
    return h.lastFailure > 0 && h.lastFailure >= h.lastSuccess && now - h.lastFailure < 600000;
  }
  function order(providers = defaults) {
    const data = read(),
      now = environment.Date.now();
    const score = (p) => {
      const h = data[p] || {},
        cooldown = coolingDown(p, data, now);
      // La rapidez sólo desempata de forma acotada: un proveedor que no logra reproducir
      // no puede subir por haber respondido rápido sin fuentes.
      const queryBonus = Number.isFinite(Number(h.queryMs))
        ? 4 - Math.min(12, Number(h.queryMs) / 1000)
        : 0;
      return (
        (cooldown ? -100 : 0) +
        Math.min(h.success || 0, 20) * 2 -
        Math.min(h.failure || 0, 20) +
        queryBonus
      );
    };
    return [...providers].sort((a, b) => score(b) - score(a));
  }
  /** Guarda sólo una media local de consultas que sí devolvieron fuentes. */
  function recordQuery(provider, sample = {}) {
    if (!/^[a-z0-9_]{1,50}$/.test(provider || '')) return;
    const elapsedMs = Number(sample.elapsedMs),
      sourceCount = Number(sample.sourceCount);
    if (
      !Number.isFinite(elapsedMs) ||
      elapsedMs < 0 ||
      elapsedMs > 60000 ||
      !Number.isFinite(sourceCount) ||
      sourceCount < 1
    )
      return;
    const data = read(),
      old = data[provider] || {},
      queryMs = Number.isFinite(Number(old.queryMs))
        ? Math.round(Number(old.queryMs) * 0.7 + elapsedMs * 0.3)
        : Math.round(elapsedMs);
    data[provider] = {
      ...old,
      queryMs,
      queryRuns: Math.min(100, (old.queryRuns || 0) + 1),
      lastQuery: environment.Date.now(),
      lastSourceCount: Math.min(100, Math.round(sourceCount)),
    };
    writeKey(providerStorage, data);
  }
  /** Dominio del servidor real, aunque la fuente pase por los proxies de Pages o FrameXTV. */
  function serverHost(source) {
    try {
      let u = new environment.URL(source.directUrl || source.url, environment.location?.href);
      if (u.pathname === '/api/frame/direct') u = new environment.URL(u.searchParams.get('u'));
      if (u.pathname === '/api/frame/media')
        u = new environment.URL(u.searchParams.get('path'), 'https://api.framextv.tech');
      if (u.hostname === 'api.framextv.tech' && u.pathname === '/api/proxy')
        u = new environment.URL(u.searchParams.get('url'));
      return u.hostname.toLowerCase();
    } catch {
      // Agrupar la fuente como desconocida cuando su URL no se puede interpretar.
      return 'desconocido';
    }
  }
  function sourceKey(provider, source = {}) {
    if (usesTorBoxTransport(provider) && /^[a-f0-9]{32}$/.test(source.sourceId))
      return [provider, 'privado', source.sourceId].join('|');
    const host = serverHost(source);
    const label = String(source.server || source.name || source.transport || 'fuente')
      .toLowerCase()
      .replace(/[^a-z0-9áéíóúüñ._ -]/g, '')
      .slice(0, 60);
    return [String(provider || 'auto').replace(/[^a-z0-9_]/gi, ''), host, label]
      .join('|')
      .slice(0, 180);
  }
  function readSources() {
    return readKey(qoeStorage);
  }
  function recordSource(provider, source, sample = {}) {
    const key = sourceKey(provider, source),
      data = readSources(),
      old = data[key] || {},
      success = sample.ok === true,
      failure = sample.ok === false,
      blend = (previous, value) =>
        Number.isFinite(Number(value))
          ? Number.isFinite(Number(previous))
            ? Math.round(Number(previous) * 0.7 + Number(value) * 0.3)
            : Math.round(Number(value))
          : previous;
    data[key] = {
      provider: String(provider || '').slice(0, 50),
      host: key.split('|')[1],
      label: key.split('|')[2],
      runs: sample.correctSuccess ? old.runs || 1 : Math.min(100, (old.runs || 0) + 1),
      success: Math.max(
        0,
        Math.min(100, (old.success || 0) + (success ? 1 : 0) - (sample.correctSuccess ? 1 : 0)),
      ),
      failure: Math.min(100, (old.failure || 0) + (failure ? 1 : 0)),
      startupMs: blend(old.startupMs, sample.startupMs),
      rebufferCount: blend(old.rebufferCount, sample.rebufferCount),
      rebufferMs: blend(old.rebufferMs, sample.rebufferMs),
      playMs: blend(old.playMs, sample.playMs),
      transport: ['direct', 'signed', 'frame'].includes(sample.transport)
        ? sample.transport
        : old.transport || '',
      updatedAt: environment.Date.now(),
      lastSuccess: success ? environment.Date.now() : old.lastSuccess || 0,
      lastFailure: failure ? environment.Date.now() : old.lastFailure || 0,
    };
    const entries = Object.entries(data)
      .sort(
        (a, b) =>
          Math.max(b[1].lastSuccess || 0, b[1].lastFailure || 0) -
          Math.max(a[1].lastSuccess || 0, a[1].lastFailure || 0),
      )
      .slice(0, 80);
    writeKey(qoeStorage, Object.fromEntries(entries));
  }
  function sourceScore(provider, source, stats = readSources()) {
    const item = stats[sourceKey(provider, source)];
    if (!item) return 0;
    const attempts = Math.max(1, (item.success || 0) + (item.failure || 0)),
      successRate = (item.success || 0) / attempts,
      startupPenalty = Math.min(18, (item.startupMs || 0) / 1000),
      rebufferRatio = (item.rebufferMs || 0) / Math.max(1000, item.playMs || 1),
      recentFailure =
        item.lastFailure >= (item.lastSuccess || 0) &&
        environment.Date.now() - item.lastFailure < 600000;
    return (
      successRate * 40 -
      startupPenalty -
      Math.min(35, rebufferRatio * 100) -
      Math.min(15, item.rebufferCount || 0) -
      (recentFailure ? 35 : 0)
    );
  }
  function orderSources(provider, sources = []) {
    const stats = readSources();
    return sources
      .map((source, index) => ({ source, index, score: sourceScore(provider, source, stats) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((item) => item.source);
  }
  return {
    record,
    recordQuery,
    order,
    coolingDown,
    read,
    recordSource,
    orderSources,
    readSources,
    sourceKey,
    sourceScore,
  };
}
