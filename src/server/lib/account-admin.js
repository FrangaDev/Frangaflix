import { audit } from './activity.js';
import { ownedGrants, setGrant } from './addon-shares.js';
import { addonsEnabled, ownAddons } from './account-addons.js';
import { usesTorBoxTransport } from '../../shared/personal-addons.js';
import { passwordHash, randomHex, PASSWORD_ITERATIONS, sessionCookie } from './auth.js';
import { limitConfig, saveLimit } from './torbox-limit.js';
import { readSettings, saveFrameProxy } from './settings.js';
const reply = (data, status = 200, headers = {}) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      Vary: 'Cookie',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
function credentials(body) {
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9._-]{1,31}$/.test(username))
    throw Error('El usuario debe tener de 2 a 32 letras, números, puntos o guiones.');
  validatePassword(body.password);
  return { username, password: body.password };
}
function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 6 || password.length > 256)
    throw Error('La contraseña debe tener entre 6 y 256 caracteres.');
}
export async function bodyJSON(request, maxBytes = 4096) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || ''))
    throw Error('Se requiere JSON.');
  const reader = request.body?.getReader();
  if (!reader) throw Error('Faltan los datos.');
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > maxBytes) throw Error('Demasiados datos.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const body = JSON.parse(new TextDecoder().decode(bytes));
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('Datos no válidos.');
  return body;
}
export async function adminRoute(request, env, user) {
  if (user?.isAdmin !== true)
    return reply({ error: 'Solo el administrador puede gestionar usuarios.' }, 403);
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT id, username, active, created_at AS createdAt FROM accounts ORDER BY username',
    ).all();
    const sharing = addonsEnabled(env);
    const grants = sharing ? await ownedGrants(env, user) : [];
    return reply({
      ...(sharing ? { shareable: (await ownAddons(env, user)).filter(usesTorBoxTransport) } : {}),
      users: results.map((account) => ({
        ...account,
        ...(sharing
          ? { shared: grants.filter((g) => g.recipient_id === account.id).map((g) => g.provider) }
          : {}),
        active: account.active === 1,
        isSelf: account.id === user.id,
      })),
    });
  }
  if (!['POST', 'PATCH'].includes(request.method))
    return reply({ error: 'Método no permitido.' }, 405);
  // Browser writes must carry their real Origin; this also rejects cross-site form submissions.
  if (request.headers.get('Origin') !== new URL(request.url).origin)
    return reply({ error: 'Origen no permitido.' }, 403);
  let body;
  try {
    body = await bodyJSON(request);
  } catch (error) {
    return reply({ error: error instanceof SyntaxError ? 'JSON no válido.' : error.message }, 400);
  }
  if (request.method === 'PATCH' && body.action === 'share') {
    if (!addonsEnabled(env) || !(await setGrant(env, user, body)))
      return reply(
        {
          error:
            'No se pudo compartir. Verificá la cuenta, la conexión del complemento y los permisos existentes.',
        },
        400,
      );
    await audit(env.DB, user, (body.enabled ? 'Compartió ' : 'Retiró ') + body.provider, body.id);
    return reply({ ok: true });
  }
  if (request.method === 'POST') {
    if (Object.keys(body).some((key) => !['username', 'password'].includes(key)))
      return reply({ error: 'Campos no permitidos.' }, 400);
    let input;
    try {
      input = credentials(body);
    } catch (error) {
      return reply({ error: error.message }, 400);
    }
    const salt = randomHex(16),
      digest = await passwordHash(input.password, salt),
      id = crypto.randomUUID();
    const result = await env.DB.prepare(
      `INSERT INTO accounts (id, username, password_hash, password_salt, password_iterations, active, created_at)
   VALUES (?, ?, ?, ?, ?, 1, ?) ON CONFLICT(username) DO NOTHING`,
    )
      .bind(id, input.username, digest, salt, PASSWORD_ITERATIONS, Date.now())
      .run();
    if (!result.meta.changes) return reply({ error: 'Ese nombre de usuario ya existe.' }, 409);
    await audit(env.DB, user, 'Creó cuenta', id);
    return reply({ user: { id, username: input.username, active: true } }, 201);
  }
  if (
    Object.keys(body).some((key) => !['id', 'action', 'password'].includes(key)) ||
    typeof body.id !== 'string' ||
    body.id.length > 100 ||
    !['password', 'enable', 'disable'].includes(body.action)
  )
    return reply({ error: 'Operación no válida.' }, 400);
  const target = await env.DB.prepare('SELECT id, username FROM accounts WHERE id = ?')
    .bind(body.id)
    .first();
  if (!target) return reply({ error: 'El usuario ya no existe.' }, 404);
  if (target.id === user.id && body.action === 'disable')
    return reply({ error: 'No podés deshabilitar tu propia cuenta de administrador.' }, 400);
  if (body.action === 'password') {
    try {
      validatePassword(body.password);
    } catch (error) {
      return reply({ error: error.message }, 400);
    }
    const salt = randomHex(16),
      digest = await passwordHash(body.password, salt);
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE accounts SET password_hash = ?, password_salt = ?, password_iterations = ? WHERE id = ?',
      ).bind(digest, salt, PASSWORD_ITERATIONS, target.id),
      env.DB.prepare('DELETE FROM account_sessions WHERE user_id = ?').bind(target.id),
    ]);
    await audit(env.DB, user, 'Restableció contraseña', target.id);
    const signedOut = target.id === user.id;
    return reply(
      { ok: true, signedOut },
      200,
      signedOut ? { 'Set-Cookie': sessionCookie('', 0) } : {},
    );
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE accounts SET active = ? WHERE id = ?').bind(
      body.action === 'enable' ? 1 : 0,
      target.id,
    ),
    env.DB.prepare('DELETE FROM account_sessions WHERE user_id = ?').bind(target.id),
  ]);
  await audit(
    env.DB,
    user,
    body.action === 'enable' ? 'Habilitó cuenta' : 'Deshabilitó cuenta',
    target.id,
  );
  return reply({ ok: true });
}

/**
 * Ajustes globales de reproducción. Solo los administradores los leen con detalle y los cambian.
 * @param {Request} request Request autenticado.
 * @param {any} env Bindings de Pages.
 * @param {{isAdmin?: boolean, username: string}} user Usuario verificado.
 * @returns {Promise<Response>}
 */
export async function adminSettingsRoute(request, env, user) {
  if (user?.isAdmin !== true)
    return reply({ error: 'Solo un administrador puede cambiar los ajustes.' }, 403);
  if (request.method === 'GET')
    return reply({
      settings: { ...(await readSettings(env)), ...(await limitConfig(env, true)) },
    });
  if (request.method !== 'PUT') return reply({ error: 'Método no permitido.' }, 405);
  if (request.headers.get('Origin') !== new URL(request.url).origin)
    return reply({ error: 'Origen no permitido.' }, 403);
  let body;
  try {
    body = await bodyJSON(request);
  } catch (error) {
    return reply({ error: error instanceof SyntaxError ? 'JSON no válido.' : error.message }, 400);
  }
  if (
    Object.keys(body).every((k) => ['torboxLimit', 'limitGB'].includes(k)) &&
    typeof body.torboxLimit === 'boolean' &&
    (body.limitGB === undefined ||
      (Number.isInteger(body.limitGB) && body.limitGB >= 1 && body.limitGB <= 999))
  ) {
    {
      const settings = await saveLimit(env, body.torboxLimit, user, body.limitGB);
      await audit(env.DB, user, 'Cambió límite de TorBox');
      return reply({ settings });
    }
  }
  if (Object.keys(body).some((key) => key !== 'frameProxy') || typeof body.frameProxy !== 'boolean')
    return reply({ error: 'Ajuste no válido.' }, 400);
  {
    const settings = await saveFrameProxy(env, body.frameProxy, user);
    await audit(env.DB, user, 'Cambió respaldo de FrameXTV');
    return reply({ settings });
  }
}
