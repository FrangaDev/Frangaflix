// @ts-check
import { createSources, createExtractors } from '../features/player/index.js';
import { createOpenSubtitles } from '../features/subtitles/index.js';
import { createSourceLab } from '../features/source-lab/index.js';
import '../styles/source-lab.css';
import '../styles/43-dropdowns.css';

async function start() {
  const access = document.getElementById('lab-access');
  try {
    const response = await fetch('/api/account/session', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok || (await response.json()).user?.isAdmin !== true) {
      access.textContent =
        'El laboratorio está disponible solo para administradores. Iniciá sesión con una cuenta administradora.';
      return;
    }
  } catch {
    access.textContent = 'No se pudo verificar tu sesión. Volvé a Frangaflix e intentá nuevamente.';
    return;
  }
  access.hidden = true;
  document.getElementById('lab-content').hidden = false;
  const subtitles = createOpenSubtitles();
  const sources = createSources({
    extractors: null,
    servers: null,
    sourceHealth: null,
    identify: (media, signal) =>
      media.title ? subtitles.identify(media, signal) : Promise.resolve(null),
  });
  const fallback = createSources({
    extractors: createExtractors(),
    servers: null,
    sourceHealth: null,
    browserEnrichment: true,
  });
  // No inicia cuentas, biblioteca, historial, Cast ni el reproductor habitual.
  const lab = createSourceLab({
    sources,
    fallback,
    loadNuve: () => import('../features/player/nuve-playback.js'),
  });
  const addons = new AbortController();
  void fetch('/api/account/addons', {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([addons.signal, AbortSignal.timeout(10000)]),
  })
    .then(async (response) => {
      if (!response.ok) return;
      const { connected } = await response.json();
      if (!addons.signal.aborted && Array.isArray(connected)) lab.setConnectedAddons(connected);
    })
    .catch(() => {
      // El estado queda sin verificar. El servidor todavía valida la consulta del complemento.
    });
  const script = document.createElement('script');
  script.src = '/vendor/hls.min.js';
  script.onload = () => lab.ready();
  script.onerror = () => lab.unavailable();
  document.head.append(script);
  window.addEventListener(
    'pagehide',
    () => {
      addons.abort();
      lab.destroy();
    },
    { once: true },
  );
}

start();
