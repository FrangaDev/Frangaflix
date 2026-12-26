import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { mountInstall } from '../../src/client/core/install.js';
function fixture(standalone = false) {
  const { window, document, get } = browserFixture();
  document.body.insertAdjacentHTML('beforeend', '<button data-account-logout></button>');
  mountInstall({
    document,
    navigator: { userAgent: 'iPhone' },
    matchMedia: () => ({ matches: standalone }),
    isSecureContext: true,
    addEventListener: window.addEventListener.bind(window),
  });
  return { window, get };
}
it('ofrece instrucciones en iOS y oculta la instalación en modo independiente', async () => {
  const { window, get } = fixture();
  get('install-account').click();
  expect(get('install-guide').textContent).toContain('Safari');
  await window.happyDOM.close();
  const app = fixture(true);
  expect(app.get('install-account').hidden).toBe(true);
  expect(app.get('install-app').hidden).toBe(true);
  await app.window.happyDOM.close();
});
it('consume cada aviso una vez y permite reintentar después de cancelar', async () => {
  const { window, get } = fixture();
  for (const outcome of ['dismissed', 'accepted']) {
    const prompt = vi.fn();
    window.dispatchEvent(
      Object.assign(new window.Event('beforeinstallprompt'), {
        prompt,
        userChoice: Promise.resolve({ outcome }),
      }),
    );
    const button = get('install-account');
    await Promise.all([button.onclick(), get('install-app').onclick()]);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(button.hidden).toBe(outcome === 'accepted');
  }
  await window.happyDOM.close();
});
