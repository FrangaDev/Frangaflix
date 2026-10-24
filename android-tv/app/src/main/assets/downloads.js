// @ts-check
(() => {
  if (!window.FrangaFiles || document.documentElement.dataset.tvDownloads) return;
  document.documentElement.dataset.tvDownloads = 'ready';
  const DOWNLOAD_TIMEOUT_MS = 2 * 60 * 60 * 1000;
  let busy = false;
  function send(message) {
    return new Promise((resolve, reject) => {
      window.FrangaFiles.onmessage = (event) => {
        if (['ready', 'next', 'saved'].includes(event.data)) resolve();
        else reject(new Error('cancelled'));
      };
      window.FrangaFiles.postMessage(JSON.stringify(message));
    });
  }
  document.addEventListener(
    'click',
    async (event) => {
      const link = event.target.closest('a[download]');
      if (!link) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || !['https:', 'blob:'].includes(url.protocol)) return;
      event.preventDefault();
      if (busy) return;
      busy = true;
      let reader;
      try {
        await send({ op: 'start', name: link.download || 'Frangaflix' });
        const response = await fetch(url, {
          credentials: 'same-origin',
          signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
        });
        if (!response.ok || !response.body) throw new Error('download');
        reader = response.body.getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          for (let offset = 0; offset < value.length; offset += 49152) {
            const chunk = value.subarray(offset, offset + 49152);
            const data = btoa(String.fromCharCode(...chunk));
            await send({ op: 'chunk', data });
          }
        }
        await send({ op: 'end' });
      } catch {
        window.FrangaFiles.postMessage(JSON.stringify({ op: 'cancel' }));
      } finally {
        if (reader) await reader.cancel().catch(() => {});
        busy = false;
      }
    },
    true,
  );
})();
