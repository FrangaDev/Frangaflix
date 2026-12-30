import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { accountControls } from '../../src/client/features/account/dashboard.js';
import { torboxOverview } from '../../src/client/features/account/torbox.js';
it('muestra saldo y guarda un tope compartido sin perder los anteriores', async () => {
  const { window, document } = browserFixture();
  function node(tag, text = '') {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }
  const request = vi.fn(),
    u = {
      id: 'a',
      username: 'Sol',
      used: 10e9,
      torboxUsed: 8e9,
      aiostreams: 5e9,
      latinobrid: 3e9,
      monthly: 0,
      simultaneous: 0,
      quotas: { aiostreams: 5 },
    };
  const panel = accountControls({
    node,
    u,
    request,
    valid: () => true,
    data: { devices: [] },
    onChange: () => {},
  });
  document.body.append(panel);
  const input = panel.querySelector('.torbox-editor input');
  input.value = '10';
  input.dispatchEvent(new window.Event('input'));
  expect(panel.querySelector('details input').disabled).toBe(true);
  await panel.querySelector('button').onclick();
  expect(request.mock.calls[0][1].quotas).toMatchObject({ torbox: 10, aiostreams: 5 });
  const overview = torboxOverview(node, [u]);
  expect(overview.querySelector('.quota-warning').textContent).toContain('2,00 GB disponibles');
  await window.happyDOM.close();
});
