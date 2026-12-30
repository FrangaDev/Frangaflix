// Solo en producción. Los despliegues de prueba comparten la base de cuentas.
const lastRun = new WeakMap();
export async function cleanUsage(env, now) {
  const db = env.DB;
  if (env.USAGE_CLEANUP !== 'true') return;
  const day = Math.floor((now - 10800000) / 86400000);
  if (lastRun.get(db) === day) return;
  lastRun.set(db, day);
  try {
    await db.batch([
      db
        .prepare(
          'DELETE FROM playback_usage WHERE rowid IN (SELECT rowid FROM playback_usage WHERE day < ? LIMIT 500)',
        )
        .bind(day - 180),
      db
        .prepare("DELETE FROM app_settings WHERE setting_key LIKE 'stop:%' AND updated_at<?")
        .bind(now - 180000),
      db.prepare('DELETE FROM active_players WHERE expires <= ?').bind(now),
    ]);
  } catch {
    lastRun.delete(db);
    // La limpieza no puede impedir el acceso ni registrar datos de cuentas.
    console.warn('No se completó la limpieza de métricas antiguas.');
  }
}
