// FGX-154. Pausa reversible de las fuentes de FrameXTV, sin afectar al catálogo.
import { isPersonalAddon } from './personal-addons.js';
import { framePlaybackPaused } from './frame-providers.js';
export { framePlaybackPaused };
export function pausedProvider(id) {
  return framePlaybackPaused && !!id && id !== 'movy' && !isPersonalAddon(id);
}
