// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { database } from '../fixtures/d1-fixture.mjs';
import { accountRoute, sanitizeOperation } from '../../src/server/routes/account.js';
import { protectProviders } from '../../src/server/index.js';
const middleware = async ({ request, env, next }) => {
  let response;
  const blocked = await protectProviders({ req: { raw: request }, env, set() {} }, async () => {
    response = await next();
  });
  return blocked || response;
};
import { SESSION_COOKIE, hash } from '../../src/server/lib/auth.js';

describe('accounts', () => {
  it('conserva los casos de regresión existentes', async () => {
    const { env, sqlite, user } = await database();
    await user('short', 'ab', 'short6');
    await user('alice', 'alice');
    await user('bob', 'bob');
    await user('limited', 'limited');
    function request(path, method = 'GET', body, headers = {}) {
      return new Request('https://frangaflix.pages.dev/api/account/' + path, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    }
    const call = (path, method, body, headers, options) =>
      accountRoute(request(path, method, body, headers), env, options);
    assert.equal((await accountRoute(request('session'), {})).status, 503);
    assert.equal((await call('session')).status, 401);
    assert.equal(
      (await call('session', 'GET', null, { 'Cf-Access-Authenticated-User-Username': 'alice' }))
        .status,
      401,
      'identity headers cannot impersonate users',
    );
    assert.equal((await call('register', 'POST', {})).status, 404, 'no public registration');
    assert.equal(
      (await call('login', 'POST', { username: 'alice', password: 'wrong' })).status,
      401,
    );
    async function signIn(username) {
      const r = await call('login', 'POST', {
        username,
        password: 'test password with sufficient length',
      });
      assert.equal(r.status, 200);
      const cookie = r.headers.get('Set-Cookie');
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /Secure/);
      assert.match(cookie, /SameSite=Lax/);
      assert.ok(
        !sqlite
          .prepare('SELECT * FROM account_sessions WHERE token_hash = ?')
          .get(cookie.split(';')[0].split('=')[1]),
        'raw tokens never stored',
      );
      return { Cookie: cookie.split(';')[0] };
    }
    const shortLogin = await call('login', 'POST', { username: 'ab', password: 'short6' });
    assert.equal(
      shortLogin.status,
      200,
      'two-character usernames and six-character passwords work',
    );
    const alice = await signIn('alice'),
      bob = await signIn('bob');
    const viewing = {
      owner: 'alice',
      session: crypto.randomUUID(),
      started: Date.now(),
      type: 'tv',
      id: '42',
      title: 'Serie',
      season: 1,
      episode: 7,
      completed: false,
    };
    const postViewing = (value, who = alice) => call('viewings', 'POST', value, who);
    assert.equal((await postViewing(viewing, bob)).status, 403);
    assert.equal((await postViewing({ ...viewing, episode: 0 })).status, 400);
    assert.equal((await postViewing(viewing)).status, 200);
    await postViewing({ ...viewing, completed: true });
    await postViewing(viewing);
    const page = async (who, after = '') =>
      (await call('viewings' + after, 'GET', null, who)).json();
    const firstPage = await page(alice);
    assert.equal(firstPage.items.length, 1);
    assert.equal(firstPage.items[0].completed, 1);
    assert.deepEqual((await page(bob)).items, []);
    for (let i = 0; i < 25; i++) await postViewing({ ...viewing, session: crypto.randomUUID() });
    const a = await page(alice);
    assert.equal(a.items.length, 25);
    const b = await page(alice, '?before=' + a.next);
    assert.equal(b.items.length, 1);
    assert.equal(new Set([...a.items, ...b.items].map((item) => item.session)).size, 26);
    const providerRequest = new Request('https://frangaflix.pages.dev/api/frame/providers');
    assert.equal(
      (await middleware({ request: providerRequest, env, next: () => new Response('unexpected') }))
        .status,
      401,
    );
    assert.equal(
      (
        await middleware({
          request: new Request(
            'https://frangaflix.pages.dev/api/opensubtitles/search?type=movie&id=tt0133093',
          ),
          env,
          next: () => new Response('unexpected'),
        })
      ).status,
      401,
    );
    assert.equal(
      await (
        await middleware({ request: providerRequest, env: {}, next: () => new Response('legacy') })
      ).text(),
      'legacy',
    );
    assert.equal(
      await (
        await middleware({
          request: new Request(providerRequest, { headers: alice }),
          env,
          next: () => new Response('authenticated'),
        })
      ).text(),
      'authenticated',
    );
    assert.equal((await (await call('session', 'GET', null, alice)).json()).user.id, 'alice');
    const media = {
      id: '1',
      type: 'movie',
      title: 'Test',
      poster: 'https://evil.test/image',
      url: 'https://temporary.test/token',
    };
    const operation = { collection: 'favorites', key: 'movie:1', baseVersion: 0, value: media };
    let response = await call(
      'library',
      'PATCH',
      { operations: [operation], user_id: 'bob' },
      alice,
    );
    assert.equal(response.status, 200);
    let data = await response.json();
    assert.equal(data.records.length, 1);
    assert.equal(data.records[0].value.poster, '');
    assert.equal(data.records[0].value.url, undefined, 'temporary URLs stripped');
    assert.equal(
      (await (await call('library', 'GET', null, bob)).json()).records.length,
      0,
      'accounts are isolated',
    );
    assert.equal(
      (
        await call(
          'library',
          'PATCH',
          { operations: [operation] },
          { ...alice, Origin: 'https://evil.test' },
        )
      ).status,
      403,
    );
    assert.equal(
      (await call('logout', 'POST', null, { ...alice, 'Sec-Fetch-Site': 'cross-site' })).status,
      403,
    );
    assert.equal(
      (await call('library', 'PATCH', { operations: [{ ...operation, key: '__proto__' }] }, alice))
        .status,
      400,
    );
    assert.equal(
      (await call('library', 'PATCH', { operations: Array(51).fill(operation) }, alice)).status,
      400,
    );
    assert.equal(
      (
        await call(
          'library',
          'PATCH',
          { operations: [operation], extra: 'x'.repeat(257000) },
          alice,
        )
      ).status,
      413,
    );
    response = await call(
      'library',
      'PATCH',
      { operations: [{ ...operation, value: null, baseVersion: 1 }] },
      alice,
    );
    data = await response.json();
    assert.equal(data.records[0].value, null);
    assert.equal(data.records[0].version, 2);
    data = await (await call('library', 'PATCH', { operations: [operation] }, alice)).json();
    assert.equal(data.conflicts.length, 1);
    assert.equal(data.records[0].value, null, 'offline stale writes cannot resurrect a deletion');
    assert.throws(() => sanitizeOperation({ ...operation, baseVersion: -1 }));
    assert.equal(
      (await call('session', 'GET', null, alice, { now: Date.now() + 31 * 86400000 })).status,
      401,
      'expired session rejected',
    );
    sqlite.prepare("UPDATE accounts SET active = 0 WHERE id='bob'").run();
    assert.equal(
      (await call('library', 'GET', null, bob)).status,
      401,
      'disabled accounts lose access immediately',
    );
    const logout = await call('logout', 'POST', null, alice);
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/);
    assert.equal((await call('session', 'GET', null, alice)).status, 401);
    for (let i = 0; i < 10; i++)
      assert.equal(
        (await call('login', 'POST', { username: 'limited', password: 'wrong' })).status,
        401,
      );
    assert.equal(
      (await call('login', 'POST', { username: 'limited', password: 'wrong' })).status,
      429,
      'password guessing is limited',
    );
    assert.ok(SESSION_COOKIE.startsWith('__Host-'));
    assert.equal((await hash('sample')).length, 64);
    // Self-service password changes require a live session, the real Origin and current credentials.
    await user('change', 'change');
    const change = await signIn('change'),
      second = await signIn('change');
    const passwordBody = {
      currentPassword: 'test password with sufficient length',
      password: 'newpass6',
      confirmPassword: 'newpass6',
      id: 'bob',
    };
    const sameOrigin = { ...change, Origin: 'https://frangaflix.pages.dev' };
    assert.equal(
      (await call('password', 'POST', passwordBody, { Origin: 'https://frangaflix.pages.dev' }))
        .status,
      401,
    );
    assert.equal((await call('password', 'GET', null, sameOrigin)).status, 405);
    assert.equal((await call('password', 'POST', passwordBody, change)).status, 403);
    assert.equal(
      (await call('password', 'POST', passwordBody, { ...change, Origin: 'https://evil.test' }))
        .status,
      403,
    );
    assert.equal(
      (
        await call(
          'password',
          'POST',
          { ...passwordBody, confirmPassword: 'different' },
          sameOrigin,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await call(
          'password',
          'POST',
          { ...passwordBody, password: 'short', confirmPassword: 'short' },
          sameOrigin,
        )
      ).status,
      400,
    );
    assert.equal(
      (await call('password', 'POST', { ...passwordBody, currentPassword: 'wrong' }, sameOrigin))
        .status,
      401,
    );
    assert.equal(
      (await call('session', 'GET', null, change)).status,
      200,
      'wrong current password leaves session intact',
    );
    await call('library', 'PATCH', { operations: [operation] }, change);
    response = await call('password', 'POST', passwordBody, sameOrigin);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
    assert.equal((await call('session', 'GET', null, change)).status, 401);
    assert.equal(
      (await call('session', 'GET', null, second)).status,
      401,
      'all sessions are revoked',
    );
    assert.equal(
      (await call('login', 'POST', { username: 'change', password: passwordBody.currentPassword }))
        .status,
      401,
      'old password no longer works',
    );
    response = await call('login', 'POST', { username: 'change', password: 'newpass6' });
    assert.equal(response.status, 200);
    assert.equal(
      (
        await (
          await call('library', 'GET', null, {
            Cookie: response.headers.get('Set-Cookie').split(';')[0],
          })
        ).json()
      ).records[0].value.title,
      'Test',
      'library survives password changes',
    );
    assert.equal(
      sqlite.prepare("SELECT password_hash FROM accounts WHERE id='bob'").get().password_hash
        .length,
      64,
      'body user id cannot target another account',
    );
    // Invalid current-password guesses use the shared account/IP rate limiter.
    await user('change-limit', 'change-limit');
    const limitedChange = await signIn('change-limit');
    for (let i = 0; i < 9; i++)
      assert.equal(
        (
          await call(
            'password',
            'POST',
            { ...passwordBody, currentPassword: 'wrong' },
            {
              ...limitedChange,
              Origin: 'https://frangaflix.pages.dev',
              'CF-Connecting-IP': '192.0.2.2',
            },
          )
        ).status,
        401,
      );
    assert.equal(
      (
        await call(
          'password',
          'POST',
          { ...passwordBody, currentPassword: 'wrong' },
          {
            ...limitedChange,
            Origin: 'https://frangaflix.pages.dev',
            'CF-Connecting-IP': '192.0.2.2',
          },
        )
      ).status,
      429,
    );
    sqlite.close();
    console.log(
      'Passed accounts: real SQL, password login, secure cookies, isolation, validation, conflicts, tombstones, disabled/expired sessions, logout, CSRF and rate limits.',
    );
  });
});

it('tendencias semanales privadas con tres cuentas distintas y solo identificadores', async () => {
  const { env, user, sqlite } = await database();
  for (const name of ['ana', 'bea', 'carla']) await user(name, name, 'password123');
  const call = (route, options = {}) =>
    accountRoute(new Request('https://frangaflix.pages.dev/api/account/' + route, options), env);
  assert.equal((await call('trends')).status, 401);
  const login = await call('login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'ana', password: 'password123' }),
  });
  const headers = { Cookie: login.headers.get('Set-Cookie').split(';')[0] };
  const add = sqlite.prepare(
    "INSERT INTO viewing_sessions(user_id,session_id,started_at,media_type,media_id,title) VALUES(?,?,?,'tv',?,'Privado')",
  );
  for (const name of ['ana', 'bea', 'carla']) {
    add.run(name, crypto.randomUUID(), Date.now(), '42');
    add.run(name, crypto.randomUUID(), Date.now() - 8 * 86400000, '43');
    add.run('ana', crypto.randomUUID(), Date.now(), '44');
  }
  const result = await call('trends', { headers });
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { items: [{ type: 'tv', id: '42' }] });
});
