import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { passwordHash, randomHex, PASSWORD_ITERATIONS } from '../../src/server/lib/auth.js';
export async function database() {
  const sqlite = new DatabaseSync(':memory:');
  for (const name of [
    '0001_user_library.sql',
    '0002_accounts.sql',
    '0003_app_settings.sql',
    '0004_account_addons.sql',
    '0005_production_addons.sql',
    '0006_lat_add.sql',
    '0007_aiostreams.sql',
    '0008_latinobrid.sql',
    '0009_addon_shares.sql',
    '0010_viewing_sessions.sql',
    '0011_playback_usage.sql',
    '0012_controls.sql',
    '0013_activity.sql',
    '0014_viewing_usage.sql',
    '0015_personal_lists.sql',
  ])
    sqlite.exec(await readFile(new URL('../../migrations/' + name, import.meta.url), 'utf8'));
  const DB = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) {
          values = args;
          return this;
        },
        async first() {
          return sqlite.prepare(sql).get(...values) || null;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...values) };
        },
        async run() {
          const result = sqlite.prepare(sql).run(...values);
          return { meta: { changes: Number(result.changes) } };
        },
        async execute() {
          if (/^\s*SELECT\b/i.test(sql)) return this.all();
          if (/RETURNING/i.test(sql))
            return { results: sqlite.prepare(sql).all(...values), meta: { changes: 1 } };
          return this.run();
        },
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  async function user(id, username, password = 'test password with sufficient length') {
    const salt = randomHex(16),
      digest = await passwordHash(password, salt);
    sqlite
      .prepare('INSERT INTO accounts VALUES(?,?,?,?,?,1,?)')
      .run(id, username, digest, salt, PASSWORD_ITERATIONS, Date.now());
  }
  return { DB, sqlite, user, env: { DB, ACCOUNTS_ENABLED: 'true' } };
}
