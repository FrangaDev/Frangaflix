import { releaseTime } from '../../core/release-date.js';

export function episodeAlerts(env) {
  const button = env.document.getElementById('episode-alerts');
  const status = env.document.getElementById('episode-alerts-status');
  const api = env.window.Notification,
    worker = env.navigator?.serviceWorker;
  if (!button || !status || !api?.requestPermission || !worker?.getRegistration) return () => {};
  let owner = '',
    busy = false;
  const key = () => 'frangaflix-episode-alerts:' + encodeURIComponent(owner);
  function read() {
    try {
      return JSON.parse(env.localStorage.getItem(key()) || 'null');
    } catch {
      return null;
    }
  }
  function draw() {
    const on = !!read() && api.permission === 'granted';
    button.hidden = !owner;
    button.textContent = on ? 'Desactivar avisos' : 'Activar avisos';
    button.setAttribute('aria-pressed', String(on));
    status.textContent = on
      ? 'Avisos activos en este navegador con Inicio o Mi lista abiertos.'
      : 'Avisos del navegador para próximos capítulos.';
  }
  button.onclick = async () => {
    const user = owner;
    button.disabled = true;
    try {
      if (read() && api.permission === 'granted') env.localStorage.removeItem(key());
      else {
        const permission = await api.requestPermission();
        if (owner !== user) return;
        if (permission !== 'granted') {
          status.textContent = 'Permití las notificaciones desde los ajustes del navegador.';
          return;
        }
        if (!(await worker.getRegistration())?.showNotification) {
          status.textContent = 'No hay un servicio de avisos disponible.';
          return;
        }
        if (owner !== user) return;
        env.localStorage.setItem(key(), JSON.stringify({ since: env.Date.now(), seen: [] }));
      }
      draw();
    } catch {
      status.textContent = 'No se pudieron configurar los avisos.';
    } finally {
      button.disabled = false;
    }
  };
  return async (state, cards) => {
    if (owner !== state.owner) {
      owner = state.owner;
      draw();
    }
    if (!state.visible || !owner || busy || api.permission !== 'granted' || !cards.length) return;
    const user = owner,
      config = read();
    if (!config || !Array.isArray(config.seen)) return;
    const ids = cards
      .flatMap(({ media, episodes }) =>
        episodes
          .filter((e) => releaseTime(e.released) > config.since)
          .map((e) => [media.id, e.season, e.episode].join(':')),
      )
      .filter((id) => !config.seen.includes(id));
    if (!ids.length) return;
    busy = true;
    try {
      const registration = await worker.getRegistration();
      if (!registration || owner !== user || read()?.since !== config.since) return;
      await registration.showNotification('Frangaflix', {
        body: 'Hay capítulos nuevos en Mi lista.',
        icon: '/icon-192.png',
        tag: 'frangaflix-episodes',
      });
      if (owner === user && read()?.since === config.since)
        env.localStorage.setItem(
          key(),
          JSON.stringify({ ...config, seen: [...config.seen, ...ids].slice(-1500) }),
        );
    } catch {
      if (owner === user) status.textContent = 'No se pudo entregar el aviso.';
    } finally {
      busy = false;
    }
  };
}
