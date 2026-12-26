// Estos casos ejercitan la integración de FrameXTV para cuando se reactive.
import { vi } from 'vitest';
vi.mock('../../src/shared/frame-providers.js', async (original) => ({
  ...(await original()),
  framePlaybackPaused: false,
}));
