// Run on the administrator's own computer after `npx wrangler@4.151.0 login`.
// There is deliberately no public account-creation endpoint.
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { passwordHash, randomHex, PASSWORD_ITERATIONS } from '../src/server/lib/auth.js';
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    username: { type: 'string' },
    local: { type: 'boolean', default: false },
    database: { type: 'string', default: 'frangaflix-users' },
    'persist-to': { type: 'string' },
    config: { type: 'string' },
  },
});
const action = positionals[0],
  username = (values.username || '').trim().toLowerCase();
if (
  !['add', 'password', 'disable', 'list'].includes(action) ||
  (action !== 'list' && (!/^[a-z0-9][a-z0-9._-]{1,31}$/.test(username) || username.length > 32))
) {
  console.error(
    'Uso: node scripts/manage-users.mjs add|password|disable|list --username nombre-de-usuario [--local]',
  );
  process.exit(1);
}
const quote = (value) => "'" + String(value).replaceAll("'", "''") + "'";
let sql;
if (action === 'list') {
  sql = 'SELECT username, active, created_at FROM accounts ORDER BY username;';
} else if (action === 'disable') {
  sql = `DELETE FROM account_sessions WHERE user_id IN (SELECT id FROM accounts WHERE username=${quote(username)});\nUPDATE accounts SET active=0 WHERE username=${quote(username)};`;
} else {
  if (!process.stdin.isTTY) {
    console.error(
      'Usá una terminal interactiva: la contraseña no se acepta por argumentos ni variables de entorno.',
    );
    process.exit(1);
  }
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  output.isTTY = process.stdout.isTTY;
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  let password;
  try {
    process.stdout.write('Contraseña nueva (mínimo 6 caracteres): ');
    muted = true;
    password = await terminal.question('');
    process.stdout.write('\nRepetir contraseña: ');
    const confirm = await terminal.question('');
    process.stdout.write('\n');
    if (password !== confirm || password.length < 6 || password.length > 256)
      throw Error('Las contraseñas deben coincidir y tener entre 6 y 256 caracteres.');
  } finally {
    muted = false;
    terminal.close();
  }
  const salt = randomHex(16),
    digest = await passwordHash(password, salt);
  password = '';
  const assignment = `password_hash=${quote(digest)}, password_salt=${quote(salt)}, password_iterations=${PASSWORD_ITERATIONS}, active=1`;
  sql =
    action === 'add'
      ? `INSERT INTO accounts(id,username,password_hash,password_salt,password_iterations,active,created_at) VALUES(${quote(randomUUID())},${quote(username)},${quote(digest)},${quote(salt)},${PASSWORD_ITERATIONS},1,${Date.now()}) ON CONFLICT(username) DO UPDATE SET ${assignment};`
      : `UPDATE accounts SET ${assignment} WHERE username=${quote(username)};`;
  sql += `\nDELETE FROM account_sessions WHERE user_id IN (SELECT id FROM accounts WHERE username=${quote(username)});`;
}
const directory = await mkdtemp(join(tmpdir(), 'frangaflix-admin-')),
  file = join(directory, 'account.sql');
try {
  await writeFile(file, sql, { mode: 0o600 });
  const args = [
    'exec',
    '--yes',
    '--package=wrangler@4.151.0',
    '--',
    'wrangler',
    'd1',
    'execute',
    values.database,
    values.local ? '--local' : '--remote',
    '--file',
    file,
    '--yes',
  ];
  if (values.config) args.push('--config', resolve(values.config));
  if (values['persist-to']) args.push('--persist-to', resolve(values['persist-to']));
  const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
  if (!process.exitCode && action !== 'list')
    console.log(
      'Operación enviada a D1. Si cambiaste una contraseña o deshabilitaste la cuenta, sus sesiones anteriores quedaron revocadas.',
    );
} finally {
  await rm(directory, { recursive: true, force: true });
}
