import { it, expect } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { appearance, mountAppearance } from '../../src/client/core/appearance.js';

it('valida las preferencias guardadas', () => {
  expect(
    appearance({ color: 'foo', columns: '1000', motion: 'bad', ambient: 'yes', fast: 1 }),
  ).toEqual(appearance(null));
});
it('separa por cuenta y recuerda el movimiento elegido al salir de rendimiento', async () => {
  const { window, document, get } = browserFixture();
  try {
    const menu = document.createElement('dialog');
    menu.id = 'account-dialog';
    menu.innerHTML = '<button data-account-logout></button>';
    document.body.append(menu);
    const account = { mode: 'account', user: { id: 'ana' }, ready: Promise.resolve() };
    mountAppearance(account, window);
    const form = get('appearance').querySelector('form');
    form.elements.motion.value = 'soft';
    form.elements.fast.checked = true;
    form.dispatchEvent(new window.Event('change'));
    expect(document.body.dataset.motion).toBe('off');
    account.user.id = 'leo';
    window.dispatchEvent(new window.Event('frangaflix:library-updated'));
    expect(document.body.dataset.motion).toBe('normal');
    account.user.id = 'ana';
    window.dispatchEvent(new window.Event('frangaflix:library-updated'));
    expect(form.elements.fast.checked).toBe(true);
    form.elements.fast.checked = false;
    form.dispatchEvent(new window.Event('change'));
    expect(document.body.dataset.motion).toBe('soft');
  } finally {
    await window.happyDOM.close();
  }
});
