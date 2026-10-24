// @ts-check
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { browserFixture } from '../helpers/browser.js';

const script = readFileSync(
  resolve('android-tv/app/src/main/assets/downloads.js'),
  'utf8',
);
function fixture(reply = 'ready') {
  const { window, document } = browserFixture();
  const messages = [];
  const bytes = new Uint8Array(100000).fill(75);
  const fetch = vi.fn(async () => new Response(bytes));
  const bridge = {
    postMessage(raw) {
      const message = JSON.parse(raw);
      messages.push(message);
      const response = message.op === 'start' ? reply : message.op === 'end' ? 'saved' : 'next';
      if (message.op !== 'cancel') bridge.onmessage({ data: response });
    },
  };
  window.FrangaFiles = bridge;
  runInNewContext(script, {
    window,
    document,
    URL,
    location: window.location,
    fetch,
    btoa,
    AbortSignal,
  });
  function click(url) {
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Película.mp4';
    document.body.append(link);
    const event = new window.MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(event);
    return event;
  }
  return { fetch, messages, bytes, click };
}

describe('descargas Android TV', () => {
  it('envía archivos por bloques con confirmación y conserva los bytes', async () => {
    const f = fixture();
    expect(f.click('blob:https://frangaflix.test/fixture').defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(f.messages.at(-1)?.op).toBe('end'));
    const chunks = f.messages.filter((message) => message.op === 'chunk');
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.data.length <= 65536)).toBe(true);
    expect(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk.data, 'base64')))).toEqual(
      Buffer.from(f.bytes),
    );
    expect(f.fetch.mock.calls[0][1].credentials).toBe('same-origin');
  });
  it('cancelar el selector evita solicitar el archivo', async () => {
    const f = fixture('cancelled');
    f.click('blob:https://frangaflix.test/fixture');
    await vi.waitFor(() => expect(f.messages.at(-1)?.op).toBe('cancel'));
    expect(f.fetch).not.toHaveBeenCalled();
  });
  it('no captura archivos de otro origen ni protocolos ajenos', () => {
    const f = fixture();
    expect(f.click('https://otro.test/video.mp4').defaultPrevented).toBe(false);
    expect(f.click('blob:https://otro.test/file').defaultPrevented).toBe(false);
    expect(f.messages).toHaveLength(0);
    expect(f.fetch).not.toHaveBeenCalled();
  });
});
