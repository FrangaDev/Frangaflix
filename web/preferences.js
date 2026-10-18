'use strict';
window.FxPreferences = (() => {
  const defaults = {
    quality: 'auto',
    aspectRatio: 'auto',
    playbackProfile: 'balanced',
    audio: '',
    subtitle: 'es-419',
    autoSubtitles: true,
    showOtherSubtitleLanguages: false,
    autoNext: true,
    mode: 'direct',
    provider: '',
    speed: 1,
    volume: 1,
    muted: false,
  };
  let values;
  try {
    values = { ...defaults, ...JSON.parse(localStorage.getItem('frangaflix-preferences') || '{}') };
  } catch {
    values = { ...defaults };
  }
  function set(name, value) {
    if (!(name in defaults)) return;
    values[name] = value;
    try {
      localStorage.setItem('frangaflix-preferences', JSON.stringify(values));
    } catch {
      // Mantener las preferencias en memoria si el almacenamiento está bloqueado.
    }
  }
  return { get: (name) => values[name], set };
})();
