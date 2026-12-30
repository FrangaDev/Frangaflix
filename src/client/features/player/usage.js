// Solo tiempo de reproducción efectiva. No contar saltos ni esperas.
export function trackUsage(
  video,
  source,
  account,
  env,
  current,
  onDenied,
  title = '',
  readRanges,
  session,
  genre,
) {
  let counted = 0;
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
  const last = new Map();
  let measured = 0;
  function transferred() {
    const ranges = readRanges?.();
    for (const key of ['binario', 'bloques']) {
      const n = ranges?.[key]?.bytes;
      if (!Number.isSafeInteger(n) || n < 0) continue;
      const before = last.get(key) || 0;
      measured += n < before ? n : n - before;
      last.set(key, n);
    }
    return last.size ? measured : null;
  }
  function send(playing, failure = false) {
    const seconds = Math.round(elapsed / 1000);
    const received = transferred();
    const bytes = source.details?.bytes;
    const rate =
      bytes && Number.isFinite(video.duration) && video.duration > 0
        ? bytes / video.duration
        : 500000;
    Promise.resolve(
      account.reportUsage({
        player,
        ...(session ? { session } : {}),
        ...(typeof genre === 'string' ? { genre: genre.slice(0, 48) } : {}),
        ...(title && playing && !seconds ? { title } : {}),
        owner,
        provider,
        playing,
        failure,
        seconds,
        bytes: Math.min(
          5e9,
          received === null
            ? Math.round(rate * seconds * (video.playbackRate || 1))
            : Math.max(0, received - counted),
        ),
      }),
    ).catch((error) => {
      if (!closed && current() && [401, 403, 429].includes(error.status)) {
        video.pause();
        onDenied?.(error.message);
      }
    });
    if (received !== null) counted = received;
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
    if (reported || failure || hasPending()) send(false, failure);
    env.window.removeEventListener('pagehide', hide);
  };
  function hasPending() {
    return transferred() > counted;
  }
  function hide() {
    pause();
    if (reported || hasPending()) send(false);
  }
  env.window.addEventListener('pagehide', hide);
  return finish;
}
