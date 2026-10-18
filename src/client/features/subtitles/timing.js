// @ts-check
/**
 * Crea una instancia aislada de Timing.
 * @returns {object} API pública de la funcionalidad.
 */
export function createTiming() {
  function fit(sub1, video1, sub2, video2) {
    const values = [sub1, video1, sub2, video2].map(Number);
    if (
      values.some((n) => !Number.isFinite(n) || n < 0) ||
      values[2] <= values[0] ||
      values[3] <= values[1]
    )
      throw Error('Usá dos puntos separados y tiempos crecientes, en segundos.');
    const rate = (values[3] - values[1]) / (values[2] - values[0]);
    const offset = values[1] - rate * values[0];
    if (rate < 0.85 || rate > 1.15 || Math.abs(offset) > 600)
      throw Error(
        'La diferencia es muy grande. Revisá los tiempos o probá otra edición del subtítulo.',
      );
    return { rate, offset };
  }
  function map(cue, offset, rate = 1) {
    const start = Math.max(0, cue.start * rate + offset),
      end = cue.end * rate + offset;
    return end > start ? { start, end, text: cue.text } : null;
  }
  return { fit, map };
}
