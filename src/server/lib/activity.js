// Solo acciones ya validadas. No persistir cuerpos, credenciales ni enlaces.
export async function audit(db, user, action, target = null) {
  await db
    .prepare(
      'INSERT INTO admin_events(actor,action,target,created) VALUES(?,?,(SELECT username FROM accounts WHERE id=?),?)',
    )
    .bind(user.username, action, target, Date.now())
    .run();
}
export async function activity(db, now) {
  const day = Math.floor((now - 10800000) / 86400000);
  const [live, history, series, errors] = await Promise.all([
    db
      .prepare(
        'SELECT p.player,a.username,t.title,t.provider,d.label AS device,p.expires-75000 AS seen FROM active_players p JOIN accounts a ON a.id=p.user_id JOIN account_sessions s ON s.token_hash=p.token_hash LEFT JOIN session_devices d ON d.token_hash=p.token_hash LEFT JOIN live_titles t ON t.token_hash=p.token_hash AND t.player=p.player WHERE p.expires>? AND s.expires_at>? ORDER BY p.expires DESC',
      )
      .bind(now, now)
      .all(),
    db
      .prepare('SELECT actor,action,target,created FROM admin_events ORDER BY id DESC LIMIT 60')
      .all(),
    db
      .prepare(
        'SELECT day,provider,SUM(estimated_bytes) AS bytes,SUM(seconds) AS seconds,SUM(failures) AS failures FROM playback_usage WHERE day>=? GROUP BY day,provider ORDER BY day',
      )
      .bind(day - 92)
      .all(),
    db
      .prepare(
        'SELECT a.username,p.provider,p.day,p.failures FROM playback_usage p JOIN accounts a ON a.id=p.user_id WHERE p.day>=? AND p.failures>0 ORDER BY p.day DESC,p.last_error DESC LIMIT 60',
      )
      .bind(day - 29)
      .all(),
  ]);
  return {
    errors: errors.results,
    live: live.results,
    history: history.results,
    series: series.results,
    day,
  };
}
