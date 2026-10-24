// @ts-check
/** Comparte consultas pendientes dentro de una instancia, con cancelación por consumidor. */
export function createQueryPool(Controller = AbortController) {
  const pending = new Map();
  return function query(key, signal, run) {
    signal.throwIfAborted();
    let entry = pending.get(key);
    if (!entry) {
      entry = { controller: new Controller(), waiters: 0, settled: false, promise: null };
      const current = entry;
      entry.promise = Promise.resolve()
        .then(() => {
          current.controller.signal.throwIfAborted();
          return run(current.controller.signal);
        })
        .finally(() => {
          current.settled = true;
          if (pending.get(key) === current) pending.delete(key);
        });
      pending.set(key, entry);
    }
    const current = entry;
    current.waiters++;
    return new Promise((resolve, reject) => {
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        signal.removeEventListener('abort', cancel);
        current.waiters--;
        if (!current.waiters && !current.settled) {
          if (pending.get(key) === current) pending.delete(key);
          current.controller.abort(signal.reason);
        }
      };
      const cancel = () => {
        release();
        reject(signal.reason);
      };
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) cancel();
      current.promise.then(
        (data) => {
          release();
          resolve(data);
        },
        (error) => {
          release();
          reject(error);
        },
      );
    });
  };
}
