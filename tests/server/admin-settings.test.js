// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { database } from '../fixtures/d1-fixture.mjs';
import { accountRoute } from '../../src/server/routes/account.js';
import { adminUsernames } from '../../src/server/lib/auth.js';

const ORIGIN = 'https://frangaflix.pages.dev';

async function setup() {
  const fixture = await database();
  fixture.env.ADMIN_USERNAME = 'frangallardo, FranLopez';
  await fixture.user('a1', 'frangallardo', 'admin6pass');
  await fixture.user('a2', 'franlopez', 'admin6pass');
  await fixture.user('u1', 'juan', 'amigo6');
  const call = (path, method = 'GET', body, headers = {}) =>
    accountRoute(
      new Request(ORIGIN + '/api/account/' + path, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json', Origin: ORIGIN } : {}),
          ...headers,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
      fixture.env,
    );
  const signIn = async (username, password) => {
    const response = await call('login', 'POST', { username, password });
    assert.equal(response.status, 200);
    return { Cookie: response.headers.get('Set-Cookie').split(';')[0] };
  };
  return { ...fixture, call, signIn };
}

describe('varios administradores y ajustes globales', () => {
  it('ADMIN-H01 ADMIN_USERNAME acepta una lista separada por comas', () => {
    assert.deepEqual(
      [...adminUsernames({ ADMIN_USERNAME: ' frangallardo, FranLopez ,' })],
      ['frangallardo', 'franlopez'],
    );
    assert.equal(adminUsernames({}).size, 0);
  });

  it('ADMIN-H02 los dos administradores lo son y un amigo no', async () => {
    const { call, signIn } = await setup();
    for (const [name, expected] of [
      ['frangallardo', true],
      ['franlopez', true],
    ]) {
      const session = await (
        await call('session', 'GET', undefined, await signIn(name, 'admin6pass'))
      ).json();
      assert.equal(session.user.isAdmin, expected, name);
      assert.equal(session.settings.frameProxy, true);
    }
    const friend = await (
      await call('session', 'GET', undefined, await signIn('juan', 'amigo6'))
    ).json();
    assert.equal(friend.user.isAdmin, false);
  });

  it('ADMIN-H03 un administrador apaga FrameXTV y el otro ve el cambio', async () => {
    const { call, signIn } = await setup();
    const first = await signIn('frangallardo', 'admin6pass'),
      second = await signIn('franlopez', 'admin6pass');
    const saved = await call('admin/settings', 'PUT', { frameProxy: false }, first);
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).settings.updatedBy, 'frangallardo');
    const read = await (await call('admin/settings', 'GET', undefined, second)).json();
    assert.equal(read.settings.frameProxy, false);
    const session = await (await call('session', 'GET', undefined, second)).json();
    assert.equal(session.settings.frameProxy, false);
  });

  it('ADMIN-N01 un usuario común no puede leer ni cambiar los ajustes', async () => {
    const { call, signIn } = await setup();
    const friend = await signIn('juan', 'amigo6');
    assert.equal((await call('admin/settings', 'GET', undefined, friend)).status, 403);
    assert.equal((await call('admin/settings', 'PUT', { frameProxy: false }, friend)).status, 403);
    assert.equal((await call('admin/settings')).status, 401);
  });

  it('ADMIN-N02 rechaza origen ajeno, campos extra y tipos inválidos', async () => {
    const { call, signIn } = await setup();
    const admin = await signIn('frangallardo', 'admin6pass');
    const foreign = await call(
      'admin/settings',
      'PUT',
      { frameProxy: false },
      {
        ...admin,
        Origin: 'https://evil.test',
      },
    );
    assert.equal(foreign.status, 403);
    for (const body of [{ frameProxy: 'no' }, { frameProxy: false, extra: 1 }, {}])
      assert.equal((await call('admin/settings', 'PUT', body, admin)).status, 400);
    assert.equal((await call('admin/settings', 'DELETE', undefined, admin)).status, 405);
  });
});
it('guarda el límite personalizado y separa las estadísticas por cuenta', async () => {
  const { call, signIn } = await setup();
  const admin = await signIn('franlopez', 'admin6pass'),
    friend = await signIn('juan', 'amigo6');
  const update = (limitGB) => call('admin/settings', 'PUT', { torboxLimit: true, limitGB }, admin);
  assert.equal((await update(0)).status, 400);
  assert.equal((await update(8)).status, 200);
  assert.equal(
    (await (await call('admin/settings', 'GET', undefined, admin)).json()).settings.limitGB,
    8,
  );
  const pulse = {
    owner: 'u1',
    provider: 'latinobrid',
    seconds: 30,
    bytes: 15000000,
    player: 'a'.repeat(36),
    playing: true,
    failure: false,
  };
  assert.equal((await call('usage', 'POST', pulse, admin)).status, 403);
  for (const failure of [true, false])
    assert.equal((await call('usage', 'POST', { ...pulse, failure }, friend)).status, 200);
  const read = async (who) => (await call('usage', 'GET', undefined, who)).json();
  assert.deepEqual(await read(friend), { week: 60, month: 60 });
  const summary = await read(admin);
  assert.equal(summary.week, 0);
  assert.equal(summary.users[0].live, 1);
  assert.equal(summary.users[0].bytes, 30000000);
  assert.equal(summary.errors[0].failures, 1);
  const overview = await (await call('admin/control', 'GET', undefined, admin)).json();
  assert.equal(overview.users.find((u) => u.id === 'u1').bytes, 30000000);
  assert.equal(overview.series[0].failures, 1);
  assert.equal(overview.series[0].bytes, 30000000);
  assert.equal(overview.errors[0].username, overview.users.find((u) => u.id === 'u1').username);
  assert.ok(overview.queryMs >= 0);
  const simple = await (await call('admin/control?devices=1', 'GET', undefined, admin)).json();
  assert.equal(simple.series, undefined);
  assert.ok(simple.devices.length);
  assert.equal((await call('library?presence=1', 'GET', undefined, friend)).status, 200);
});
it('controla dispositivos, sesiones, concurrencia y cuota mensual', async () => {
  const { call, signIn } = await setup();
  const admin = await signIn('franlopez', 'admin6pass'),
    one = await signIn('juan', 'amigo6'),
    two = await signIn('juan', 'amigo6');
  const control = (body) => call('admin/control', 'PUT', { id: 'u1', ...body }, admin);
  assert.equal((await call('admin/control', 'GET', undefined, one)).status, 403);
  assert.equal((await control({ action: 'limits', simultaneous: 1, monthly: 1 })).status, 200);
  const pulse = (who, playing, bytes = 0) =>
    call(
      'usage',
      'POST',
      {
        player: 'b'.repeat(36),
        owner: 'u1',
        provider: 'aiostreams',
        playing,
        bytes,
        seconds: 0,
        failure: false,
      },
      who,
    );
  assert.equal((await pulse(one, true)).status, 200);
  assert.equal((await pulse(two, true)).status, 429);
  assert.equal((await pulse(one, false)).status, 200);
  assert.equal((await pulse(two, true, 1000000000)).status, 200);
  assert.equal((await pulse(two, true)).status, 429);
  const data = await (await call('admin/control', 'GET', undefined, admin)).json();
  assert.equal(data.users.find((u) => u.id === 'u1').used, 1e9);
  const device = data.devices.find((d) => d.id === 'u1' && d.device);
  assert.ok(device);
  assert.equal((await control({ action: 'logout', device: device.device })).status, 200);
  const sessions = await Promise.all(
    [one, two].map(async (auth) => (await call('session', 'GET', undefined, auth)).status),
  );
  assert.deepEqual(sessions.sort(), [200, 401]);
  assert.equal((await control({ action: 'logout', device: null })).status, 200);
  assert.equal((await call('session', 'GET', undefined, one)).status, 401);
  assert.equal((await call('session', 'GET', undefined, two)).status, 401);
});

it('la actividad y la bitácora son privadas y al pausar se borra el título', async () => {
  const { call, signIn, sqlite } = await setup();
  const admin = await signIn('frangallardo', 'admin6pass'),
    viewer = await signIn('juan', 'amigo6');
  assert.equal((await call('admin/control', 'GET', undefined, viewer)).status, 403);
  const body = {
    owner: 'u1',
    provider: 'latinobrid',
    seconds: 0,
    bytes: 0,
    playing: true,
    failure: false,
    title: 'Serie · T2 E3',
    player: '00000000-0000-0000-0000-000000000001',
  };
  assert.equal((await call('usage', 'POST', body, viewer)).status, 200);
  assert.equal(
    (
      await call(
        'admin/control',
        'PUT',
        { action: 'limits', id: 'u1', monthly: 25, simultaneous: 1 },
        admin,
      )
    ).status,
    200,
  );
  const data = await (await call('admin/control', 'GET', undefined, admin)).json();
  assert.equal(data.live[0].title, body.title);
  assert.equal(data.history[0].target, 'juan');
  assert.equal(data.history[0].actor, 'frangallardo');
  assert.equal(data.series[0].provider, 'latinobrid');
  assert.equal((await call('usage', 'POST', { ...body, playing: false }, viewer)).status, 200);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM live_titles').get().n, 0);
  sqlite.close();
});

it('compara días activos por cuenta sin duplicar proveedores y conserva el historial al depurar', async () => {
  const { sqlite, env, call, signIn } = await setup();
  const day = Math.floor((Date.now() - 10800000) / 86400000);
  const insert = sqlite.prepare(
    "INSERT INTO playback_usage(user_id,day,provider,estimated_bytes,updated,playing) VALUES('u1',?,?,?,0,0)",
  );
  for (const ago of [0, 1, 3, 7, 8, 180, 181]) insert.run(day - ago, 'latinobrid', 1e9);
  insert.run(day - 3, 'aiostreams', 1e9);
  sqlite
    .prepare(
      "INSERT INTO viewing_sessions(user_id,session_id,started_at,media_type,media_id,title) VALUES('u1','old',1,'movie','1','Historia')",
    )
    .run();
  const old = () =>
    sqlite.prepare('SELECT COUNT(*) AS n FROM playback_usage WHERE day<=?').get(day - 180).n;
  env.USAGE_CLEANUP = 'false';
  const admin = await signIn('franlopez', 'admin6pass');
  assert.equal(old(), 2);
  const data = await (await call('admin/control', 'GET', undefined, admin)).json();
  const u = data.users.find((x) => x.id === 'u1');
  assert.equal(u.today, 1e9);
  assert.equal(u.baseline, 4e9);
  assert.equal(u.activeDays, 3);
  env.USAGE_CLEANUP = 'true';
  await signIn('juan', 'amigo6');
  assert.equal(old(), 2);
  await signIn('frangallardo', 'admin6pass');
  assert.equal(old(), 1);
  assert.equal(sqlite.prepare('SELECT MIN(day) AS day FROM playback_usage').get().day, day - 180);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM viewing_sessions').get().n, 1);
});

it('restringe la actividad individual al administrador y separa cuentas, días y proveedores', async () => {
  const { sqlite, call, signIn } = await setup();
  const day = Math.floor((Date.now() - 10800000) / 86400000);
  const insert = sqlite.prepare(
    'INSERT INTO playback_usage(user_id,day,provider,seconds,estimated_bytes,failures,updated,playing) VALUES(?,?,?,120,350,1,0,0)',
  );
  insert.run('u1', day, 'latinobrid');
  insert.run('u1', day, 'aiostreams');
  insert.run('a1', day, 'latinobrid');
  insert.run('u1', day - 30, 'latinobrid');
  insert.run('u1', day - 93, 'latinobrid');
  const admin = await signIn('franlopez', 'admin6pass');
  const normal = await signIn('juan', 'amigo6');
  const get = (path, cookie) => call('admin/control?' + path, 'GET', undefined, cookie);
  assert.equal((await get('activity=u1', normal)).status, 403);
  const data = await (await get('activity=u1', admin)).json();
  assert.deepEqual(data.series, [
    { day: day - 30, bytes: 350, seconds: 120, failures: 1 },
    { day, bytes: 700, seconds: 240, failures: 2 },
  ]);
  const listing = await (await get('devices=1', admin)).json();
  const user = listing.users.find((x) => x.id === 'u1');
  assert.equal(user.days30, 1);
  assert.equal(user.seconds30, 240);
  assert.equal(user.errors30, 2);
});

it('comparte GB entre LatinoBrid y AIOStreams por usuario y por mes, sin afectar otros proveedores', async () => {
  const { call, signIn, sqlite, env } = await setup();
  const admin = await signIn('franlopez', 'admin6pass'),
    user = await signIn('juan', 'amigo6');
  const save = (torbox) =>
    call(
      'admin/control',
      'PUT',
      {
        id: 'u1',
        action: 'limits',
        monthly: 0,
        simultaneous: 0,
        quotas: { torbox, aiostreams: 1, latinobrid: 0 },
      },
      admin,
    );
  assert.equal((await save(-2)).status, 400);
  assert.equal((await save(2)).status, 200);
  const local = new Date(Date.now() - 10800000);
  const first = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) / 86400000;
  sqlite
    .prepare(
      "INSERT INTO playback_usage(user_id,day,provider,estimated_bytes,updated,playing) VALUES('u1',?,'latinobrid',9000000000,0,0)",
    )
    .run(first - 1);
  const pulse = (provider, bytes) =>
    call(
      'usage',
      'POST',
      { owner: 'u1', provider, seconds: 30, playing: true, bytes, failure: false },
      user,
    );
  assert.equal((await pulse('addon_latam', 3e9)).status, 200);
  assert.equal((await pulse('aiostreams', 1.2e9)).status, 200);
  assert.equal((await pulse('aiostreams', 0)).status, 200);
  assert.equal((await pulse('latinobrid', 8e8)).status, 429);
  const { playbackBlock } = await import('../../src/server/lib/control.js');
  const request = new Request(ORIGIN, { headers: user });
  for (const provider of ['latinobrid', 'aiostreams']) {
    assert.equal((await pulse(provider, 0)).status, 429);
    assert.match(
      await playbackBlock(request, env, { id: 'u1' }, provider),
      /LatinoBrid y AIOStreams/,
    );
  }
  assert.equal((await pulse('addon_latam', 0)).status, 200);
  const data = await (await call('admin/control?devices=1', 'GET', undefined, admin)).json();
  const row = data.users.find((u) => u.id === 'u1');
  assert.deepEqual(
    [row.latinobrid, row.aiostreams, row.torboxUsed, row.used],
    [8e8, 1.2e9, 2e9, 5e9],
  );
  assert.equal(data.users.find((u) => u.id === 'a2').torboxUsed, 0);
  await save(0);
  assert.equal((await pulse('latinobrid', 0)).status, 200);
  assert.equal((await pulse('aiostreams', 0)).status, 429);
});

it('restringe el historial ampliado al admin y pagina por cuenta, hora y título', async () => {
  const { call, signIn, sqlite } = await setup();
  const admin = await signIn('franlopez', 'admin6pass'),
    viewer = await signIn('juan', 'amigo6');
  const url = 'admin/control?viewings=u1';
  assert.equal((await call(url, 'GET', undefined, viewer)).status, 403);
  const insert = sqlite.prepare(
    "INSERT INTO viewing_sessions(user_id,session_id,started_at,media_type,media_id,title,season,episode,completed) VALUES(?,?,?,'tv','1',?,2,6,1)",
  );
  for (let i = 1; i <= 26; i++) insert.run('u1', crypto.randomUUID(), 100000 + i, 'Serie ' + i);
  insert.run('a2', crypto.randomUUID(), 200000, 'Privada');
  const read = async (path) => (await call(path, 'GET', undefined, admin)).json();
  const first = await read(url);
  assert.equal(first.items.length, 25);
  assert.equal(first.items[0].started, 100026);
  assert.equal(first.items[0].episode, 6);
  const second = await read(url + '&before=' + first.next);
  assert.equal(second.items.length, 1);
  assert.equal(second.items[0].title, 'Serie 1');
  assert.equal((await read(url + '&q=serie%2026')).items.length, 1);
  assert.equal((await call(url + '&before=bad', 'GET', undefined, admin)).status, 400);
  sqlite.close();
});

it('separa permisos, orden de pausa, uso por sesión y cuota global', async () => {
  const { call, signIn, sqlite } = await setup();
  const admin = await signIn('frangallardo', 'admin6pass'),
    viewer = await signIn('juan', 'amigo6');
  const update = (body, headers = admin) => call('admin/control', 'PUT', body, headers);
  const cap = { action: 'global-torbox', gb: 2 };
  assert.equal((await update(cap, viewer)).status, 403);
  assert.equal((await update(cap)).status, 200);
  const session = crypto.randomUUID(),
    player = crypto.randomUUID();
  const data = {
    owner: 'u1',
    session,
    player,
    provider: 'aiostreams',
    genre: 'Drama',
    seconds: 30,
    bytes: 1e9,
    playing: true,
    failure: false,
  };
  const pulse = (changes) => call('usage', 'POST', { ...data, ...changes }, viewer);
  const limits = (blocked) =>
    update({ id: 'u1', action: 'limits', monthly: 0, simultaneous: 0, quotas: { blocked } });
  assert.equal((await limits(['aiostreams'])).status, 200);
  assert.equal((await pulse({})).status, 429);
  assert.equal((await limits([])).status, 200);
  assert.equal((await pulse({})).status, 200);
  const action = { action: 'stop-player', id: 'u1', player };
  assert.equal((await update(action, viewer)).status, 403);
  assert.equal((await update(action)).status, 200);
  assert.equal((await pulse({ bytes: 0 })).status, 429);
  assert.equal((await pulse({ bytes: 0 })).status, 200);
  const viewing = {
    owner: 'u1',
    session,
    started: Date.now(),
    type: 'movie',
    id: '1',
    title: 'Ficha',
    completed: false,
  };
  assert.equal((await call('viewings', 'POST', viewing, viewer)).status, 200);
  const history = await (await call('admin/control?viewings=u1', 'GET', undefined, admin)).json();
  assert.equal(history.items[0].usage[0].bytes, 1e9);
  const summary = await (await call('usage?summary=1', 'GET', undefined, viewer)).json();
  assert.equal(summary.genres[0].genre, 'Drama');
  assert.equal(summary.days[0].torbox, 1e9);
  const other = await call(
    'usage',
    'POST',
    {
      ...data,
      owner: 'a1',
      session: crypto.randomUUID(),
      player: crypto.randomUUID(),
      provider: 'latinobrid',
    },
    admin,
  );
  assert.equal(other.status, 429);
  assert.equal((await pulse({ bytes: 0 })).status, 429);
  assert.equal((await pulse({ provider: 'addon_latam', bytes: 0 })).status, 200);
  await update({ ...cap, gb: 0 });
  assert.equal((await pulse({ bytes: 0 })).status, 200);
  sqlite.close();
});
it('comparte solo títulos, valida propietario y versión y permite revocar', async () => {
  const { call, signIn } = await setup(),
    a = await signIn('juan', 'amigo6'),
    b = await signIn('franlopez', 'admin6pass'),
    c = await signIn('frangallardo', 'admin6pass');
  const save = (who, data) => call('lists', 'PUT', data, who);
  const read = async (who) => (await (await call('lists', 'GET', undefined, who)).json()).lists;
  const data = {
    name: 'Viernes',
    titles: [
      {
        id: '7',
        type: 'movie',
        title: 'Una peli',
        progress: 100,
        poster: 'https://example.com/secret',
      },
    ],
    readers: ['franlopez'],
  };
  const { id } = await (await save(a, data)).json();
  assert.ok(id);
  const [shared] = await read(b);
  assert.equal(shared.mine, 0);
  assert.equal(shared.titles[0].progress, undefined);
  assert.equal(shared.titles[0].poster, '');
  assert.deepEqual(shared.readers, []);
  assert.deepEqual(await read(c), []);
  const edit = { ...data, id, revision: 1, readers: [] };
  assert.equal((await save(b, edit)).status, 409);
  assert.equal((await save(b, { ...edit, remove: true })).status, 409);
  assert.equal((await save(a, edit)).status, 200);
  assert.deepEqual(await read(b), []);
  assert.equal((await save(a, edit)).status, 409);
  assert.equal((await save(a, { id, revision: 2, remove: true })).status, 200);
  assert.deepEqual(await read(a), []);
});
