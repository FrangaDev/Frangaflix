// @ts-check
import { describe, it, expect } from 'vitest';
import { onRequest } from '../../functions/laboratorio/_middleware.js';
import { database } from '../fixtures/d1-fixture.mjs';
import { accountRoute } from '../../src/server/routes/account.js';

async function cookie(env, username) {
  const response = await accountRoute(
    new Request('https://test/api/account/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'test password with sufficient length' }),
    }),
    env,
  );
  return response.headers.get('Set-Cookie').split(';')[0];
}

describe('acceso al laboratorio', () => {
  it('permite la página solo con sesión administradora', async () => {
    const fixture = await database();
    fixture.env.ADMIN_USERNAME = 'laboratorio';
    await fixture.user('a1', 'laboratorio');
    await fixture.user('u1', 'juan');
    let served = 0;
    const context = (session) => ({
      request: new Request('https://test/laboratorio/', {
        headers: session ? { Cookie: session } : {},
      }),
      env: fixture.env,
      next: () => {
        served++;
        return new Response('laboratorio');
      },
    });
    expect((await onRequest(context())).status).toBe(401);
    expect((await onRequest(context(await cookie(fixture.env, 'juan')))).status).toBe(403);
    expect((await onRequest(context(await cookie(fixture.env, 'laboratorio')))).status).toBe(200);
    expect(served).toBe(1);
  });
});
