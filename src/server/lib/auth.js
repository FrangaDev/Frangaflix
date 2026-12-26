import { cleanUsage } from './usage-cleanup.js';
export const SESSION_COOKIE = '__Host-frangaflix-session';
export const PASSWORD_ITERATIONS = 100000; // Maximum supported by Workers Web Crypto PBKDF2.
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();
export const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, '0')).join('');
export const randomHex = (size) => hex(crypto.getRandomValues(new Uint8Array(size)));
export async function hash(value) {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}
export async function passwordHash(password, salt, iterations = PASSWORD_ITERATIONS) {
  if (!/^[a-f0-9]{32}$/.test(salt) || iterations !== PASSWORD_ITERATIONS)
    throw Error('Password configuration invalid');
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return hex(
    await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: Uint8Array.from(salt.match(/../g), (v) => parseInt(v, 16)),
        iterations,
      },
      key,
      256,
    ),
  );
}
export function configured(env) {
  return env.ACCOUNTS_ENABLED === 'true' && !!env.DB;
}
export function ensureConfigured(env) {
  if (env.ACCOUNTS_ENABLED === 'true' && !env.DB)
    throw Object.assign(new Error('No se pudo abrir la biblioteca. Reintentá más tarde.'), {
      status: 503,
    });
  if (!configured(env))
    throw Object.assign(new Error('Las cuentas todavía no están configuradas.'), {
      status: 503,
      code: 'NOT_CONFIGURED',
    });
}
export function sessionToken(request) {
  const token =
    (request.headers.get('Cookie') || '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(SESSION_COOKIE + '='))
      ?.slice(SESSION_COOKIE.length + 1) || '';
  return /^[a-f0-9]{64}$/.test(token) ? token : '';
}
export function sessionCookie(token, maxAge = SESSION_SECONDS) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
/**
 * Cuentas administradoras: `ADMIN_USERNAME` acepta uno o varios nombres separados por coma.
 * @param {any} env Bindings de Pages.
 * @returns {Set<string>}
 */
export function adminUsernames(env) {
  return new Set(
    String(env.ADMIN_USERNAME || '')
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean),
  );
}
export function publicUser(account, env) {
  return {
    id: account.id,
    username: account.username,
    isAdmin: adminUsernames(env).has(account.username),
  };
}
export async function authenticate(request, env, { now = Date.now(), retryLookup = false } = {}) {
  ensureConfigured(env);
  const token = sessionToken(request);
  if (!token)
    throw Object.assign(new Error('Iniciá sesión para acceder a tu biblioteca.'), { status: 401 });
  const tokenHash = await hash(token);
  const lookup = async () =>
    env.DB.prepare(
      `SELECT accounts.id, accounts.username FROM account_sessions
      JOIN accounts ON accounts.id = account_sessions.user_id
      WHERE account_sessions.token_hash = ? AND account_sessions.expires_at > ? AND accounts.active = 1`,
    )
      .bind(tokenHash, now)
      .first();
  const user = await lookup().catch((error) => {
    if (!retryLookup || request.signal.aborted) throw error;
    return lookup();
  });
  if (!user) throw Object.assign(new Error('Tu sesión venció. Volvé a ingresar.'), { status: 401 });
  return publicUser(user, env);
}
export async function verifyCredentials(request, env, credentials, { now = Date.now() } = {}) {
  ensureConfigured(env);
  const username =
    typeof credentials?.username === 'string' ? credentials.username.trim().toLowerCase() : '';
  const password = credentials?.password;
  if (
    !/^[a-z0-9][a-z0-9._-]{1,31}$/.test(username) ||
    username.length > 32 ||
    typeof password !== 'string' ||
    password.length < 1 ||
    password.length > 256
  )
    throw Object.assign(new Error('Usuario o contraseña incorrectos.'), { status: 401 });
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const buckets = [
    { id: await hash('username:' + username), max: 10 },
    { id: await hash('ip:' + ip), max: 30 },
  ];
  // Atomic counters prevent concurrent guesses bypassing the limit.
  await env.DB.prepare('DELETE FROM login_attempts WHERE resets_at <= ?').bind(now).run();
  for (const bucket of [buckets[1], buckets[0]]) {
    const result = await env.DB.prepare(
      `INSERT INTO login_attempts(bucket, attempts, resets_at) VALUES (?, 1, ?)
      ON CONFLICT(bucket) DO UPDATE SET attempts = CASE WHEN resets_at <= ? THEN 1 ELSE attempts + 1 END,
      resets_at = CASE WHEN resets_at <= ? THEN excluded.resets_at ELSE resets_at END RETURNING attempts`,
    )
      .bind(bucket.id, now + 15 * 60 * 1000, now, now)
      .first();
    if (result.attempts > bucket.max)
      throw Object.assign(new Error('Demasiados intentos. Esperá 15 minutos e intentá de nuevo.'), {
        status: 429,
      });
  }
  const account = await env.DB.prepare(
    'SELECT id, username, password_hash, password_salt, password_iterations, active FROM accounts WHERE username = ?',
  )
    .bind(username)
    .first();
  const calculated = await passwordHash(
    password,
    account?.password_salt || '0'.repeat(32),
    account?.password_iterations || PASSWORD_ITERATIONS,
  );
  const expected = account?.password_hash || '0'.repeat(64);
  let difference = calculated.length ^ expected.length;
  for (let i = 0; i < 64; i++) difference |= calculated.charCodeAt(i) ^ expected.charCodeAt(i);
  if (!account || account.active !== 1 || difference !== 0)
    throw Object.assign(new Error('Usuario o contraseña incorrectos.'), { status: 401 });
  return account;
}
export async function login(request, env, credentials, { now = Date.now() } = {}) {
  const account = await verifyCredentials(request, env, credentials, { now });
  const token = randomHex(32);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM account_sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM login_attempts WHERE resets_at <= ?').bind(now),
    env.DB.prepare(
      'INSERT INTO account_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    ).bind(await hash(token), account.id, now + SESSION_SECONDS * 1000),
  ]);
  if (adminUsernames(env).has(account.username)) await cleanUsage(env, now);
  return { user: publicUser(account, env), cookie: sessionCookie(token) };
}
export async function logout(request, env) {
  ensureConfigured(env);
  const token = sessionToken(request);
  if (token)
    await env.DB.prepare('DELETE FROM account_sessions WHERE token_hash = ?')
      .bind(await hash(token))
      .run();
  return sessionCookie('', 0);
}

export async function changePassword(request, env, user, body, options = {}) {
  if (typeof body?.password !== 'string' || body.password.length < 6 || body.password.length > 256)
    throw Object.assign(new Error('La contraseña debe tener entre 6 y 256 caracteres.'), {
      status: 400,
    });
  if (body.password !== body.confirmPassword)
    throw Object.assign(new Error('Las contraseñas nuevas no coinciden.'), { status: 400 });
  let account;
  try {
    account = await verifyCredentials(
      request,
      env,
      { username: user.username, password: body.currentPassword },
      options,
    );
  } catch (error) {
    if (error.status === 401) error.message = 'La contraseña actual es incorrecta.';
    throw error;
  }
  const salt = randomHex(16),
    digest = await passwordHash(body.password, salt);
  const result = await env.DB.batch([
    env.DB.prepare(
      'UPDATE accounts SET password_hash = ?, password_salt = ?, password_iterations = ? WHERE id = ? AND password_hash = ? AND active = 1',
    ).bind(digest, salt, PASSWORD_ITERATIONS, user.id, account.password_hash),
    env.DB.prepare(
      'DELETE FROM account_sessions WHERE user_id = ? AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND password_hash = ?)',
    ).bind(user.id, user.id, digest),
  ]);
  if (!result[0].meta.changes)
    throw Object.assign(
      new Error('La cuenta cambió. Volvé a ingresar antes de intentarlo de nuevo.'),
      { status: 409 },
    );
  return sessionCookie('', 0);
}
