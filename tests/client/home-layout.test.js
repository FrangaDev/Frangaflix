import { it, expect, vi } from 'vitest';
import { browserFixture } from '../helpers/browser.js';
import { homeLayout } from '../../src/client/features/catalog/home-layout.js';
it('recuerda orden y terminados por cuenta y excluye TV', async () => {
  const { document, window, get } = browserFixture();
  const deps = {
    account: { user: { id: 1 } },
    catalog: { render: vi.fn() },
    store: { playbackHistory: { 'movie:1': { completed: true } } },
  };
  const env = { document, localStorage: window.localStorage };
  const layout = homeLayout(env, deps),
    content = get('content'),
    panel = get('home-layout');
  const reset = () => {
    content.innerHTML =
      '<section class="discovery-section" aria-label="A"></section><section class="discovery-section" aria-label="B"></section>';
  };
  reset();
  layout.arrange(content);
  panel.querySelector('li button:last-child').click();
  panel.querySelector('input').click();
  const movie = { id: 1, type: 'movie' };
  reset();
  const next = homeLayout(env, deps);
  next.arrange(content);
  expect(content.firstElementChild.getAttribute('aria-label')).toBe('B');
  expect(next.visible(movie)).toBe(false);
  document.body.classList.add('tv-mode');
  expect(next.visible(movie)).toBe(true);
  document.body.classList.remove('tv-mode');
  deps.account.user.id = 2;
  reset();
  next.arrange(content);
  expect(next.visible(movie)).toBe(true);
  expect(content.firstElementChild.getAttribute('aria-label')).toBe('A');
  await window.happyDOM.close();
});
