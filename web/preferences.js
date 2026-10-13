'use strict';
window.FxPreferences = (() => {
  const defaults = { quality: 'auto', audio: '', audioPreference: 'en', audioPolicyVersion: 2, subtitle: 'es-419', autoSubtitles: true, autoNext: true, mode: 'direct', provider: '', speed: 1, volume: 1, muted: false };
  let values, saved;
  try { saved=JSON.parse(localStorage.getItem('frangaflix-preferences') || '{}'); values = { ...defaults, ...saved }; }
  catch { values = { ...defaults }; }
  // Migración única: Fran pidió inglés y búsqueda en todos los proveedores.
  if(saved?.audioPolicyVersion!==2){values.audioPreference='en';values.audio='';values.provider='';try{localStorage.setItem('frangaflix-preferences',JSON.stringify(values))}catch{}}
  function set(name, value) {
    if (!(name in defaults)) return;
    values[name] = value;
    try { localStorage.setItem('frangaflix-preferences', JSON.stringify(values)); } catch {}
  }
  return { get: name => values[name], set };
})();
