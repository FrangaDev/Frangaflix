// @ts-check
import { registerHevcDecoder } from '@hevcjs/mediabunny-plugin';
import workerUrl from '../../../../node_modules/@hevcjs/mediabunny-plugin/dist/decode-worker.js?url';
import wasmUrl from '../../../../node_modules/@hevcjs/core/dist/wasm/hevc-decode.js?url';
import wasmBinaryUrl from '../../../../node_modules/@hevcjs/core/dist/wasm/hevc-decode.wasm?url';

export function enableNuveHevcDecoder() {
  // Se llama sólo si la pista real no decodifica. El sondeo genérico del plugin usa otro nivel.
  return registerHevcDecoder({ workerUrl, wasmUrl, wasmBinaryUrl, force: true });
}
