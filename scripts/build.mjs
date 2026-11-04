// @ts-check
import { build } from 'vite';
import { shouldProbeNuve, probeNuve } from './probe-nuve.mjs';

if (shouldProbeNuve(process.env)) {
  // Prueba explícita y temporal de preview, sin sondeos en la reproducción habitual.
  console.log('NUVE_PROBE ' + JSON.stringify(await probeNuve(process.env)));
}

await build();
console.log(
  'Frangaflix: Vite generó dist/ compilando módulos y preservando los recursos públicos.',
);
