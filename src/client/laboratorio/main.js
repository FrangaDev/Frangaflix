// @ts-check
import { createSources, createExtractors } from '../features/player/index.js';
import { createSourceLab } from '../features/source-lab/index.js';
import '../styles/source-lab.css';

const sources = createSources({ extractors: null, servers: null, sourceHealth: null });
const fallback = createSources({
  extractors: createExtractors(),
  servers: null,
  sourceHealth: null,
});

// No inicia cuentas, biblioteca, historial, Cast ni el reproductor habitual.
const lab = createSourceLab({ sources, fallback });
const script = document.createElement('script');
script.src = '/vendor/hls.min.js';
script.onload = () => lab.ready();
script.onerror = () => lab.unavailable();
document.head.append(script);
window.addEventListener('pagehide', () => lab.destroy(), { once: true });
