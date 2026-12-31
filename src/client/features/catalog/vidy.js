import { vidyPage } from '../../../shared/movy-site.js';

export function setupVidy(env, controller, state) {
  const get = (id) => env.document.getElementById(id);
  const dialog = get('vidy-dialog');
  if (!dialog) return;
  const slot = get('vidy-screen'),
    notice = get('vidy-status');
  const help = get('vidy-help'),
    standard = get('vidy-standard');
  let pending;
  function clear() {
    pending?.abort();
    pending = null;
    help.hidden = true;
    help.open = false;
    standard.onclick = null;
    slot.replaceChildren();
  }
  const stop = controller.stop;
  controller.stop = () => {
    clear();
    if (dialog.open) dialog.close();
    stop();
  };
  dialog.onclose = () => {
    if (!dialog.open) clear();
  };
  get('vidy-close').onclick = () => {
    clear();
    dialog.close();
  };
  async function open() {
    const media = state.selected;
    const episode = media?.type === 'tv' ? controller.episodeNumbers() : null;
    const url = vidyPage(media, episode);
    if (!url) return;
    const query = new env.URLSearchParams({
      provider: 'movy',
      mode: 'vidy',
      id: String(media.id),
      type: media.type,
      ...episode,
    });
    clear();
    const request = (pending = new env.AbortController());
    notice.textContent = 'Comprobando acceso…';
    if (!dialog.open) dialog.showModal();
    try {
      const response = await env.fetch('/api/frame/stream?' + query, {
        signal: env.AbortSignal.any([request.signal, env.AbortSignal.timeout(12000)]),
        cache: 'no-store',
      });
      const result = await response.json();
      if (request.signal.aborted || !dialog.open || state.selected !== media) return;
      if (!response.ok || result.embed !== url) {
        notice.textContent =
          result.code === 'ACCOUNT_PLAYBACK_LIMIT'
            ? result.error
            : 'No se pudo habilitar Vidy. Revisá tu sesión.';
        return;
      }
      stop();
      function mount(isolated) {
        if (request.signal.aborted || !dialog.open || state.selected !== media) return;
        const frame = env.document.createElement('iframe');
        frame.title = 'Vidy · ' + (media.title || 'Reproductor');
        if (isolated)
          frame.setAttribute(
            'sandbox',
            'allow-scripts allow-forms allow-same-origin allow-presentation',
          );
        frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin';
        frame.src = url;
        notice.textContent = 'Reproductor externo · El progreso no se sincroniza con Frangaflix.';
        slot.replaceChildren(frame);

        help.hidden = !isolated;
        if (!isolated) {
          standard.onclick = null;
          notice.textContent = 'Vidy sin sandbox · El progreso no se sincroniza con Frangaflix.';
        }
      }
      standard.onclick = () => mount(false);
      mount(true);
    } catch {
      if (!request.signal.aborted)
        notice.textContent = 'No se pudo conectar. Cerrá y volvé a intentar.';
    }
  }
  get('vidy-open').onclick = open;
  get('vidy-fallback').onclick = open;
}
