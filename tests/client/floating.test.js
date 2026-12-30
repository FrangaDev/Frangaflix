import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { floatingPlayer } from '../../src/client/features/player/floating.js';

it('traslada el mismo video con su pista y restaura posición y controles al cerrar', async () => {
  const main = browserFixture(),
    mini = browserFixture();
  const video = main.document.createElement('video');
  const track = main.document.createElement('track');
  video.append(track);
  const stage = main.get('player');
  stage.prepend(video);
  const host = { documentPictureInPicture: { requestWindow: async () => mini.window } };
  const player = floatingPlayer(host, video, vi.fn());
  expect(await player.toggle()).toBe(true);
  expect(video.parentNode).toBe(mini.document.body);
  expect(video.controls).toBe(true);
  expect(video.firstChild).toBe(track);
  mini.window.dispatchEvent(new mini.window.Event('pagehide'));
  expect(stage.firstChild).toBe(video);
  expect(video.controls).toBe(false);
  player.destroy();
  await mini.window.happyDOM.close();
  await main.window.happyDOM.close();
});
it('cierra la ventana pendiente si se cambia de fuente antes de abrirla', async () => {
  const main = browserFixture(),
    close = vi.fn();
  const video = main.document.createElement('video');
  main.get('player').append(video);
  const player = floatingPlayer(
    { documentPictureInPicture: { requestWindow: async () => ({ close }) } },
    video,
    vi.fn(),
  );
  const opening = player.toggle();
  player.destroy();
  await opening;
  expect(close).toHaveBeenCalledOnce();
  expect(video.parentNode).toBe(main.get('player'));
  await main.window.happyDOM.close();
});
