'use strict';
window.FxPreferences = (() => {
  const defaults = { quality: 'auto', audio: '', audioPreference: 'es-419', subtitle: 'es-419', autoSubtitles: true, autoNext: true, mode: 'direct', provider: '', speed: 1, volume: 1, muted: false };
  let values;
  try { values = { ...defaults, ...JSON.parse(localStorage.getItem('frangaflix-preferences') || '{}') }; }
  catch { values = { ...defaults }; }
  function set(name, value) {
    if (!(name in defaults)) return;
    values[name] = value;
    try { localStorage.setItem('frangaflix-preferences', JSON.stringify(values)); } catch {}
  }
  return { get: name => values[name], set };
})();
