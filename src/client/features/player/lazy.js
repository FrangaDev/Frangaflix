// Una carga compartida. Al cerrar la ficha se invalida incluso la primera reproducción.
export function lazyPlayer(load, status) {
  let pending,
    instance,
    generation = 0;
  return {
    stop() {
      generation++;
      instance?.stop();
    },
    getPlaybackState() {
      return instance?.getPlaybackState();
    },
    async play(...args) {
      const ticket = ++generation;
      if (!instance) {
        status('Preparando reproductor…');
        try {
          instance = await (pending ??= load());
        } catch {
          pending = undefined;
          if (ticket === generation)
            status('No se pudo cargar el reproductor. Volvé a pulsar Reproducir.');
          return;
        }
      }
      if (ticket === generation) return instance.play(...args);
    },
  };
}
