import '../fixtures/frame-enabled.js';
// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  createAccount,
  createAccountAdmin,
  createPasswords,
} from '../../src/client/features/account/index.js';
import { browserFixture } from '../helpers/browser.js';
import { database } from '../fixtures/d1-fixture.mjs';
import { accountRoute } from '../../src/server/routes/account.js';

// Panel de cuenta (FGX-014) contra rutas y D1 reales; el navegador es happy-dom.
const WAIT_LIMIT_MS = 5000;

/** Espera a que la interfaz llegue al estado esperado; en CI las respuestas tardan más. */
async function waitFor(check, description) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > WAIT_LIMIT_MS) assert.fail('No se cumplió: ' + description);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
async function setup() {
  const fixture = await database();
  fixture.env.ADMIN_USERNAME = 'frangallardo,franlopez';
  await fixture.user('a1', 'frangallardo');
  await fixture.user('a2', 'franlopez');
  await fixture.user('u1', 'juan');
  return fixture;
}

async function browser(env, username, { diagnostics = {}, storage = new Map() } = {}) {
  const login = await accountRoute(
    new Request('https://test/api/account/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'test password with sufficient length' }),
    }),
    env,
  );
  let cookie = login.headers.get('Set-Cookie').split(';')[0];
  const { document } = browserFixture();
  const events = new EventTarget(),
    applied = [],
    navigations = [];
  const context = {
    window: null,
    innerWidth: 1000,
    innerHeight: 800,
    ResizeObserver: class {
      observe() {}
    },
    document,
    location: { href: 'https://test/', assign: (path) => navigations.push(path) },
    crypto,
    Event,
    TextEncoder,
    AbortSignal,
    Date,
    localStorage: {
      getItem: (key) => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
    },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval() {},
    addEventListener: (...args) => events.addEventListener(...args),
    dispatchEvent: (...args) => events.dispatchEvent(...args),
    fetch: async (path, options = {}) => {
      const headers = { ...options.headers, Cookie: cookie };
      // El navegador envía Origin en las escrituras; la prueba lo reproduce.
      if (options.method && options.method !== 'GET') headers.Origin = 'https://test';
      const response = await accountRoute(
        new Request('https://test' + path, { ...options, headers }),
        env,
      );
      if (response.headers.has('Set-Cookie'))
        cookie = response.headers.get('Set-Cookie').split(';')[0];
      return response;
    },
  };
  context.window = context;
  const passwords = createPasswords();
  const account = createAccount(
    { passwords, onSettings: (settings) => applied.push(settings) },
    context,
  );
  createAccountAdmin({ account, passwords, diagnostics: () => diagnostics }, context);
  await account.ready;
  await new Promise((resolve) => setImmediate(resolve));
  const q = (selector) => document.querySelector(selector);
  const open = async () => {
    q('#account-button').click();
    if (account.user?.isAdmin)
      await waitFor(() => q('[data-frame-status]').textContent, 'ajustes cargados');
  };
  return { account, applied, navigations, q, open, document };
}

describe('panel de cuenta', () => {
  it('DASH-H01 un administrador ve sus datos, el interruptor y las mediciones', async () => {
    const { env } = await setup();
    const storage = new Map();
    const { q, open, navigations } = await browser(env, 'frangallardo', {
      storage,
      diagnostics: {
        one: {
          provider: 'miner',
          host: 'cdn.test',
          transport: 'direct',
          startupMs: 1800,
          rebufferCount: 0,
          lastSuccess: 2,
          updatedAt: 2,
        },
      },
    });
    await open();
    assert.equal(q('#account-button').getAttribute('aria-label'), 'Tu cuenta: frangallardo');
    assert.equal(q('[data-account-avatar]').textContent, 'F');
    assert.equal(q('[data-account-role]').textContent, 'Administrador');
    assert.equal(q('[data-account-stats]').hidden, false);
    assert.equal(q('#account-dialog .account-admin'), null);
    q('[data-account-admin]').click();
    assert.equal(q('#admin-dialog').open, true);
    q('#admin-dialog nav button:last-child').click();
    assert.equal(q('.account-admin').hidden, false);
    assert.equal(q('[data-account-lab]').hidden, false);
    assert.ok(q('#admin-dialog [data-account-lab]'));
    q('[data-account-lab]').click();
    assert.deepEqual(navigations, ['/laboratorio/']);
    assert.equal(q('[data-frame-switch]').checked, true);
    assert.equal(
      q('[data-diagnostics] li').textContent,
      '✓ miner · cdn.test · conexión directa · arranque 1,8 s · 0 cortes',
    );
  });

  it('DASH-N01 un usuario común no ve la administración', async () => {
    const { env } = await setup();
    const { q, open } = await browser(env, 'juan');
    await open();
    assert.equal(q('[data-account-role]').textContent, 'Usuario');
    assert.equal(q('.account-admin').hidden, true);
    assert.equal(q('[data-account-admin]').hidden, true);
    assert.equal(q('[data-account-lab]').hidden, true);
  });

  it('DASH-H02 apagar el interruptor guarda en D1, avisa al reproductor y llega a otra cuenta', async () => {
    const { env } = await setup();
    const admin = await browser(env, 'franlopez');
    await admin.open();
    const toggle = admin.q('[data-frame-switch]');
    toggle.checked = false;
    toggle.dispatchEvent(new admin.document.defaultView.Event('change'));
    await waitFor(() => !toggle.disabled && admin.applied.length, 'ajuste guardado');
    assert.deepEqual(admin.applied.at(-1), { frameProxy: false });
    assert.match(admin.q('[data-frame-status]').textContent, /Desactivado.*franlopez/);
    const friend = await browser(env, 'juan');
    assert.equal(friend.account.settings.frameProxy, false);
    assert.deepEqual(friend.applied.at(-1), { frameProxy: false });
  });

  it('DASH-E01 las mediciones se muestran como texto, sin interpretar HTML', async () => {
    const { env } = await setup();
    const { q, open } = await browser(env, 'frangallardo', {
      diagnostics: { bad: { provider: '<img src=x onerror=alert(1)>', host: 'x', lastFailure: 1 } },
    });
    await open();
    assert.equal(q('[data-diagnostics] img'), null);
    assert.match(q('[data-diagnostics] li').textContent, /^✕ <img/);
  });
});

it('muestra una sola sesión por reproducción y registra una repetición por separado', async () => {
  const { env, sqlite } = await setup();
  const { account, q, open } = await browser(env, 'juan');
  const session = {},
    media = { type: 'tv', id: '17', title: 'Serie <b>prueba</b>' },
    nums = { season: 2, episode: 9 };
  account.recordViewing(session, media, nums, false);
  account.recordViewing(session, media, nums, true);
  account.recordViewing({}, media, nums, false);
  await waitFor(
    () => sqlite.prepare('SELECT COUNT(*) AS n FROM viewing_sessions').get().n === 2,
    'dos sesiones',
  );
  await open();
  const panel = q('.account-viewings');
  panel.open = true;
  panel.ontoggle();
  await waitFor(() => panel.querySelectorAll('li').length === 2, 'historial');
  assert.match(panel.textContent, /T2 E9/);
  assert.ok(panel.querySelector('li h4'));
  assert.match(panel.querySelector('.viewing-totals').textContent, /2 reproducciones/);
  assert.match(panel.textContent, /Visto/);
  assert.match(panel.textContent, /Parcial/);
  assert.equal(panel.querySelector('b'), null);
  q('[data-account-close]').click();
  assert.equal(panel.querySelectorAll('li').length, 0);
});

it('el interruptor global de tamaño persiste entre administradores sin cambiar FrameXTV', async () => {
  const { env } = await setup();
  const admin = await browser(env, 'franlopez');
  await admin.open();
  const toggle = admin.q('[data-torbox-limit]');
  assert.equal(toggle.checked, true);
  toggle.checked = false;
  toggle.dispatchEvent(new admin.document.defaultView.Event('change'));
  await waitFor(() => !toggle.disabled, 'límite guardado');
  const other = await browser(env, 'frangallardo');
  await other.open();
  assert.equal(other.q('[data-torbox-limit]').checked, false);
  assert.equal(other.q('[data-frame-switch]').checked, true);
});
