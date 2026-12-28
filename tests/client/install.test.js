import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { mountInstall } from '../../src/client/core/install.js';
import { mountNotice } from '../../src/client/features/account/notice.js';

it('conserva la instalación nativa sin botones propios', async () => {
  const { document, window } = browserFixture();
  const register = vi.fn().mockResolvedValue({});
  mountInstall({ navigator: { serviceWorker: { register } } });
  expect(register).toHaveBeenCalledWith('/sw.js');
  expect(document.querySelector('link[rel="manifest"]')).toBeTruthy();
  expect(document.querySelector('#install-guide,#install-app,#install-account')).toBeNull();
  await window.happyDOM.close();
});
it('espera el cierre de la ficha, recuerda el aviso por cuenta y admite retirar el anuncio', async () => {
  const { window, get } = browserFixture();
  const update = mountNotice(window);
  const box = get('global-notice'),
    detail = get('detail');
  const notice = { revision: 1, message: 'Hola <b>Frangaflix</b>' };
  detail.showModal();
  update({ id: 1 }, notice);
  expect(box.open).toBe(false);
  detail.close();
  await window.happyDOM.waitUntilComplete();
  expect(box.open).toBe(true);
  expect(box.querySelector('p').textContent).toBe(notice.message);
  box.querySelector('.primary').click();
  update({ id: 1 }, notice);
  expect(box.open).toBe(false);
  update({ id: 2 }, notice);
  expect(box.open).toBe(true);
  box.dispatchEvent(new window.Event('cancel', { cancelable: true }));
  expect(box.open).toBe(false);
  update({ id: 2 }, { ...notice, revision: 2 });
  expect(box.open).toBe(true);
  update(null, null);
  expect(box.open).toBe(false);
  expect(box.querySelector('p').textContent).toBe('');
  await window.happyDOM.close();
});
