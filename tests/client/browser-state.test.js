// @ts-check
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createPasswords } from '../../src/client/features/account/passwords.js';
import { createSubtitleMemory } from '../../src/client/features/subtitles/memory.js';

async function passwordForm() {
  const api = createPasswords();
  document.body.innerHTML =
    '<form>' +
    api.field('password', 'Contraseña') +
    api.field('confirmPassword', 'Confirmar contraseña') +
    '</form>';
  api.bind(document.body);
  return document.querySelector('form');
}

beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe('Estado del navegador con DOM y almacenamiento reales', () => {
  it('VIT-H01 conserva la versión española por título y episodio', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const context = { window: {}, localStorage, Date };
    const memory = createSubtitleMemory(context);
    const media = { type: 'tv', id: '4686' };
    memory.remember(
      media,
      { season: 1, episode: 1 },
      { label: 'Español latino', lang: 'es-419', path: '/subs/latino.srt' },
    );
    memory.remember(
      media,
      { season: 1, episode: 2 },
      { label: 'Español', lang: 'es', path: '/subs/es.srt' },
    );
    const reloaded = { window: {}, localStorage, Date };
    reloaded.window.FxSubtitleMemory = createSubtitleMemory(reloaded);
    expect(reloaded.window.FxSubtitleMemory.get(media, { season: 1, episode: 1 }).lang).toBe(
      'es-419',
    );
    expect(reloaded.window.FxSubtitleMemory.get(media, { season: 1, episode: 2 }).path).toBe(
      '/subs/es.srt',
    );
    expect(
      reloaded.window.FxSubtitleMemory.get({ type: 'tv', id: 'other' }, { season: 1, episode: 1 }),
    ).toBeUndefined();
  });

  it('VIT-H02 el ojo alterna la visibilidad sin modificar la contraseña', async () => {
    const form = await passwordForm();
    const input = form.elements.namedItem('password');
    const button = form.querySelector('.password-eye');
    input.value = 'clave-prueba';
    button.click();
    expect(input.type).toBe('text');
    expect(input.value).toBe('clave-prueba');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Ocultar contraseña');
    button.click();
    expect(input.type).toBe('password');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('VIT-N01 impide confirmar una contraseña diferente y permite corregirla', async () => {
    const form = await passwordForm();
    const password = form.elements.namedItem('password');
    const confirmation = form.elements.namedItem('confirmPassword');
    password.value = 'clave-prueba';
    confirmation.value = 'otra-clave';
    confirmation.dispatchEvent(new Event('input', { bubbles: true }));
    expect(form.checkValidity()).toBe(false);
    expect(confirmation.validationMessage).toBe('Las contraseñas no coinciden.');
    confirmation.value = password.value;
    confirmation.dispatchEvent(new Event('input', { bubbles: true }));
    expect(form.checkValidity()).toBe(true);
    expect(confirmation.validationMessage).toBe('');
  });
});
