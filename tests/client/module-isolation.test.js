// @ts-check
import { describe, it, expect } from 'vitest';
import { createPreferences } from '../../src/client/core/preferences.js';

describe('Instancias de módulos independientes', () => {
  it('MOD-H01 conserva preferencias sin compartir estado entre navegadores', () => {
    const storageA = new Map(),
      storageB = new Map();
    const browser = (storage) => ({
      localStorage: {
        getItem: (key) => storage.get(key),
        setItem: (key, value) => storage.set(key, value),
      },
    });
    const a = createPreferences(browser(storageA));
    const b = createPreferences(browser(storageB));
    a.set('quality', '720');
    expect(a.get('quality')).toBe('720');
    expect(b.get('quality')).toBe('auto');
    expect(storageB.size).toBe(0);
  });
  it('MOD-N01 tolera almacenamiento bloqueado sin fallar al inicializar', () => {
    const host = Object.defineProperty({}, 'localStorage', {
      get() {
        throw Error('blocked');
      },
    });
    const preferences = createPreferences(host);
    expect(preferences.get('quality')).toBe('auto');
    expect(() => preferences.set('quality', '720')).not.toThrow();
    expect(preferences.get('quality')).toBe('720');
  });
});
