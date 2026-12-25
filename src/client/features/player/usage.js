// Solo tiempo de reproducción efectiva. No contar saltos ni esperas.
export function trackUsage(video, source, account, env, current, onDenied, title = '') {
  const owner = account?.user?.id;
  if (!owner || !account?.reportUsage) return;
  let since = 0,
    elapsed = 0,
    active = false,
    reported = false,
    closed = false;
  const player = env.crypto?.randomUUID?.() || env.window.crypto.randomUUID();
  const provider = source.provider || 'otro';
  function accrue() {
    const now = env.Date.now();
    if (since) elapsed += Math.min(60000, Math.max(0, now - since));
    since = active ? now : 0;
  }
  function send(playing, failure = false) {
    const seconds = Math.round(elapsed / 1000);
    const bytes = source.details?.bytes;
    const rate =
      bytes && Number.isFinite(video.duration) && video.duration > 0
        ? bytes / video.duration
        : 500000;
    Promise.resolve(
      account.reportUsage({
        player,
        ...(title && playing && !seconds ? { title } : {}),
        owner,
        provider,
        playing,
        failure,
        seconds,
        bytes: Math.min(5e9, Math.round(rate * seconds * (video.playbackRate || 1))),
      }),
    ).catch((error) => {
      if (!closed && current() && [401, 403, 429].includes(error.status)) {
        video.pause();
        onDenied?.(error.message);
      }
    });
    elapsed = 0;
    reported = playing;
  }
  const start = () => {
    if (closed || !current() || active) return;
    active = true;
    since = env.Date.now();
    if (!reported) send(true);
  };
  const pause = () => {
    if (!active) return;
    active = false;
    accrue();
  };
  video.addEventListener('playing', start);
  for (const event of ['waiting', 'seeking']) video.addEventListener(event, pause);
  for (const event of ['pause', 'ended'])
    video.addEventListener(event, () => {
      pause();
      if (reported) send(false);
    });
  video.addEventListener('timeupdate', () => {
    if (!active || !current()) return;
    accrue();
    if (elapsed >= 30000) send(true);
  });
  const finish = (failure = false) => {
    if (closed) return;
    closed = true;
    pause();
    if (reported || failure) send(false, failure);
    env.window.removeEventListener('pagehide', hide);
  };
  function hide() {
    pause();
    if (reported) send(false);
  }
  env.window.addEventListener('pagehide', hide);
  return finish;
}
