// @ts-check
/**
 * Crea una instancia aislada de PlayAction.
 * @returns {object} API pública de la funcionalidad.
 */
export function createPlayAction() {
  function clock(value) {
    const seconds = Math.max(0, Math.floor(Number(value) || 0)),
      h = Math.floor(seconds / 3600),
      m = Math.floor((seconds % 3600) / 60),
      s = String(seconds % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
  }
  function describe(media, episode, saved) {
    const tv = media.type === 'tv',
      suffix = tv ? ' T' + episode.season + ' · E' + episode.episode : '',
      same =
        !tv ||
        (Number(saved?.season) === Number(episode.season) &&
          Number(saved?.episode) === Number(episode.episode)),
      time = Number(saved?.time),
      duration = Number(saved?.duration),
      resume = same && Number.isFinite(time) && time > 0 && !saved?.completed;
    if (!resume)
      return {
        label: '▶︎ ' + (same && saved?.completed ? 'Volver a ver' : 'Reproducir') + suffix,
        hint: '',
      };
    const remaining =
      Number.isFinite(duration) && duration > time ? Math.ceil((duration - time) / 60) : null;
    return {
      label: '▶︎ Continuar' + (tv ? suffix : ' película'),
      hint:
        'Retomar en ' +
        clock(time) +
        (remaining !== null
          ? ' · ' + remaining + (remaining === 1 ? ' min restante' : ' min restantes')
          : ''),
    };
  }
  return { clock, describe };
}
