import { it, expect, vi } from 'vitest';
import { createAccountAdmin } from '../../src/client/features/account/admin.js';

it('permite alternar solo las conexiones propias disponibles para otras cuentas', async () => {
  document.body.innerHTML = '<dialog id="account-dialog"></dialog>';
  const fetch = vi.fn(async () =>
    Response.json({
      shareable: ['aiostreams'],
      users: [
        { id: '1', username: 'ana', isSelf: true, active: true, shared: [] },
        { id: '2', username: 'luis', active: true, shared: [] },
      ],
    }),
  );
  createAccountAdmin(
    {
      account: { mode: 'account', user: { id: '1', isAdmin: true }, ready: Promise.resolve() },
      passwords: { field: () => '', bind: () => {} },
    },
    { window, document, fetch, AbortSignal },
  );
  await document.querySelector('[data-account-admin]').onclick();
  await document.querySelectorAll('#admin-dialog nav button')[1].onclick();
  const controls = document.querySelectorAll('.admin-shares button');
  expect(controls).toHaveLength(2);
  expect(controls[0].disabled).toBe(true);
  await controls[1].onclick();
  expect(JSON.parse(fetch.mock.calls.find(([, o]) => o.method === 'PATCH')[1].body)).toEqual({
    action: 'share',
    provider: 'aiostreams',
    enabled: true,
    id: '2',
  });
});
