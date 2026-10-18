// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { database } from '../fixtures/d1-fixture.mjs';
import { accountRoute } from '../../src/server/routes/account.js';

describe('account-admin', () => {
  it('conserva los casos de regresión existentes', async () => {
    const { env, sqlite, user } = await database();
    env.ADMIN_USERNAME = 'fran';
    await user('owner', 'fran', 'owner6pass');
    await user('friend', 'juan', 'amigo6');
    const origin = 'https://frangaflix.pages.dev';
    const call = (path, method = 'GET', body, headers = {}) =>
      accountRoute(
        new Request(origin + '/api/account/' + path, {
          method,
          headers: {
            ...(body ? { 'Content-Type': 'application/json', Origin: origin } : {}),
            ...headers,
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
        env,
      );
    async function signIn(username, password) {
      const response = await call('login', 'POST', { username, password });
      assert.equal(response.status, 200);
      return { Cookie: response.headers.get('Set-Cookie').split(';')[0] };
    }
    const owner = await signIn('fran', 'owner6pass'),
      friend = await signIn('juan', 'amigo6');
    assert.equal((await (await call('session', 'GET', null, owner)).json()).user.isAdmin, true);
    assert.equal((await (await call('session', 'GET', null, friend)).json()).user.isAdmin, false);
    assert.equal((await call('admin/users')).status, 401);
    assert.equal((await call('admin/users', 'GET', null, friend)).status, 403);
    assert.equal(
      (
        await call(
          'admin/users',
          'POST',
          { username: 'fake', password: 'secret6' },
          { ...friend, 'X-Admin': 'true' },
        )
      ).status,
      403,
      'client flags cannot grant administration',
    );
    assert.equal(
      (
        await call(
          'admin/users',
          'POST',
          { username: 'fake', password: 'secret6' },
          { ...owner, Origin: 'https://evil.test' },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await call(
          'admin/users',
          'POST',
          { username: 'fake', password: 'secret6' },
          { ...owner, Origin: '' },
        )
      ).status,
      403,
      'admin writes require a real same-origin header',
    );
    assert.equal(
      (await call('admin/users', 'POST', { username: 'a', password: 'secret6' }, owner)).status,
      400,
    );
    assert.equal(
      (await call('admin/users', 'POST', { username: 'ana', password: 'short' }, owner)).status,
      400,
    );
    assert.equal(
      (
        await call(
          'admin/users',
          'POST',
          { username: 'ana', password: 'secret6', isAdmin: true },
          owner,
        )
      ).status,
      400,
    );
    let response = await call(
      'admin/users',
      'POST',
      { username: 'Ana', password: 'secret6' },
      owner,
    );
    assert.equal(response.status, 201);
    const created = (await response.json()).user;
    assert.equal(created.username, 'ana');
    assert.equal(
      (await call('admin/users', 'POST', { username: 'ana', password: 'secret6' }, owner)).status,
      409,
      'duplicate creation must not overwrite an account',
    );
    const ana = await signIn('ana', 'secret6');
    response = await call('admin/users', 'GET', null, owner);
    let data = await response.json();
    assert.equal(data.users.length, 3);
    assert.equal(data.users.find((item) => item.id === 'owner').isSelf, true);
    assert.ok(
      !JSON.stringify(data).includes('password'),
      'admin responses never expose credential fields',
    );
    await call(
      'library',
      'PATCH',
      {
        operations: [
          {
            collection: 'favorites',
            key: 'movie:1',
            baseVersion: 0,
            value: { id: '1', type: 'movie', title: 'Keep my list' },
          },
        ],
      },
      ana,
    );
    assert.equal(
      (
        await call(
          'admin/users',
          'PATCH',
          { id: created.id, action: 'password', password: 'changed6' },
          owner,
        )
      ).status,
      200,
    );
    assert.equal(
      (await call('session', 'GET', null, ana)).status,
      401,
      'password reset revokes existing sessions',
    );
    assert.equal(
      (await call('login', 'POST', { username: 'ana', password: 'secret6' })).status,
      401,
    );
    const anaNew = await signIn('ana', 'changed6');
    assert.equal(
      (await (await call('library', 'GET', null, anaNew)).json()).records[0].value.title,
      'Keep my list',
      'administration preserves the library',
    );
    assert.equal(
      (await call('admin/users', 'PATCH', { id: created.id, action: 'disable' }, owner)).status,
      200,
    );
    assert.equal((await call('session', 'GET', null, anaNew)).status, 401);
    assert.equal(
      (await call('login', 'POST', { username: 'ana', password: 'changed6' })).status,
      401,
    );
    assert.equal(
      (await call('admin/users', 'PATCH', { id: created.id, action: 'enable' }, owner)).status,
      200,
    );
    await signIn('ana', 'changed6');
    assert.equal(
      (await call('admin/users', 'PATCH', { id: 'owner', action: 'disable' }, owner)).status,
      400,
      'administrator cannot lock themselves out',
    );
    assert.equal(
      (
        await call(
          'admin/users',
          'PATCH',
          { id: 'missing', action: 'password', password: 'secret6' },
          owner,
        )
      ).status,
      404,
    );
    env.ADMIN_USERNAME = 'nobody';
    assert.equal(
      (await call('admin/users', 'GET', null, owner)).status,
      403,
      'permissions are checked on each request',
    );
    env.ADMIN_USERNAME = 'fran';
    response = await call(
      'admin/users',
      'PATCH',
      { id: 'owner', action: 'password', password: 'newowner6' },
      owner,
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).signedOut, true);
    assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
    assert.equal((await call('session', 'GET', null, owner)).status, 401);
    await signIn('fran', 'newowner6');
    sqlite.close();
    console.log(
      'Passed admin: owner-only access, no privilege escalation, CSRF, create/list, duplicates, password reset, session revocation, disable/enable, library preservation and self-protection.',
    );
  });
});
