const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

const empty = [0, 0, 0, 0];
const coordinate = (value) => Math.max(-65536, Math.min(65536, Math.round(value)));
const isRect = (rect) => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite);

function startSurface(executable, window) {
  const parent = window.getNativeWindowHandle().readBigUInt64LE().toString();
  const child = spawn(executable, [parent], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  child.stdin.on('error', () => {});
  const handle = new Promise((resolve, reject) => {
    const failed = () => reject(Error('No se creó la superficie de video'));
    const timeout = setTimeout(failed, 5000);
    const lines = createInterface({ input: child.stdout });
    lines.once('line', (line) => {
      clearTimeout(timeout);
      if (/^[1-9]\d{0,18}$/.test(line)) resolve(line);
      else failed();
    });
    child.once('error', failed);
    child.once('exit', () => {
      clearTimeout(timeout);
      failed();
    });
  });
  let previous = '';
  return {
    handle,
    child,
    place(value) {
      const area = isRect(value?.area) ? value.area : empty;
      const clip = isRect(value?.clip) ? value.clip : empty;
      const cuts = Array.isArray(value?.cuts) ? value.cuts.slice(0, 4).filter(isRect) : [];
      const line = [...area, ...clip, ...cuts.flat()].map(coordinate).join(' ') + '\n';
      if (child.stdin.writable && line !== previous) {
        previous = line;
        child.stdin.write(line);
      }
    },
    close() {
      child.stdin.end();
      child.kill();
    },
  };
}

module.exports = { startSurface };
