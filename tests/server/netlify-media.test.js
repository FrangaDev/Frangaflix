import { afterEach, expect, it, vi } from 'vitest';
import { proxyMedia } from '../../netlify/edge-functions/aiostreams-media.js';
import { netlifyMediaFetcher } from '../../src/server/lib/netlify-media.js';
import { fetchSignedMedia } from '../../src/server/lib/signed-media.js';

const origin = 'https://aiostreams.elfhosted.com';
const endpoint = 'https://test.netlify.app/api/aiostreams-media';
const secret = 'fixture-secret';
const env = {
  AIOSTREAMS_NETLIFY_URL: endpoint,
  AIOSTREAMS_NETLIFY_SECRET: secret,
};

afterEach(() => vi.unstubAllGlobals());

it('delegates AIOStreams redirects and streams the requested TorBox bytes', async () => {
  const upstream = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { Location: 'https://test.tb-cdn.io/video' },
      }),
    )
    .mockResolvedValueOnce(
      new Response('ab', {
        status: 206,
        headers: { 'Content-Range': 'bytes 0-1/20', 'Set-Cookie': 'private=1' },
      }),
    );
  const edgeEnv = { get: (name) => env[name] };
  vi.stubGlobal('fetch', (url, options) =>
    proxyMedia(new Request(url, options), edgeEnv, upstream),
  );
  const { response } = await fetchSignedMedia(new URL(origin + '/api/v1/proxy/movie'), {
    pass: { redirects: 3, aioOrigin: origin },
    headers: { Range: 'bytes=0-1' },
    fetchMedia: netlifyMediaFetcher(env, origin),
  });

  expect(upstream).toHaveBeenCalledTimes(2);
  expect(upstream.mock.calls[1][1].headers.get('range')).toBe('bytes=0-1');
  expect(response.status).toBe(206);
  expect(response.headers.get('content-range')).toBe('bytes 0-1/20');
  expect(response.headers.has('set-cookie')).toBe(false);
  expect(await response.text()).toBe('ab');
});

it('rejects requests without the shared secret or with an unapproved destination', async () => {
  const upstream = vi.fn();
  const edgeEnv = { get: (name) => env[name] };
  expect(
    (await proxyMedia(new Request(endpoint, { method: 'POST' }), edgeEnv, upstream)).status,
  ).toBe(401);
  const request = new Request(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret },
    body: JSON.stringify({ origin, target: 'https://internal.example/video' }),
  });
  expect((await proxyMedia(request, edgeEnv, upstream)).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});
