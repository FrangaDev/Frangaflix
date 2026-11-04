// @ts-check
import { createSources, createExtractors } from '../features/player/index.js';
import { createSourceLab } from '../features/source-lab/index.js';
import { createOpenSubtitles } from '../features/subtitles/index.js';
import { loadLabProviders } from './providers.js';
import '../styles/source-lab.css';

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
  access.textContent = 'Cargando proveedores del laboratorio…';
  const identification = createOpenSubtitles();
  const identify = (media, signal) => identification.identify(media, signal);
  const sources = createSources({ extractors: null, servers: null, sourceHealth: null, identify });
  const fallback = createSources({
    extractors: createExtractors(),
    servers: null,
    sourceHealth: null,
    browserEnrichment: true,
    identify,
  });
  await loadLabProviders([sources, fallback]);
  // No inicia cuentas, biblioteca, historial, Cast ni el reproductor habitual.
  const lab = createSourceLab({ sources, fallback });
  access.hidden = true;
  document.getElementById('lab-content').hidden = false;
  const script = document.createElement('script');
  script.src = '/vendor/hls.min.js';
  script.onload = () => lab.ready();
  script.onerror = () => lab.unavailable();
  document.head.append(script);
  window.addEventListener('pagehide', () => lab.destroy(), { once: true });
}

start();
