import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/server/index.js';
import { SESSION_COOKIE, hash } from '../../src/server/lib/auth.js';
import { nuveTicketSigner } from '../../src/server/lib/nuve-private-media.js';
import { database } from '../fixtures/d1-fixture.mjs';

const origin = 'https://frangaflix.test';
const video = 'https://media.example/fixture-private-key/video.mkv';
const alice = 'a'.repeat(64);
const bob = 'b'.repeat(64);

async function fixture() {
  const { env, sqlite, user } = await database();
  env.ADDONS_ENCRYPTION_KEY = 'a1'.repeat(32);
  env.ADMIN_USERNAME = 'alice';
  for (const [name, token] of [
    ['alice', alice],
    ['bob', bob],
  ]) {
    await user(name, name);
    sqlite
      .prepare('INSERT INTO account_sessions VALUES (?, ?, ?)')
      .run(await hash(token), name, Date.now() + 3600000);
  }
  const signer = await nuveTicketSigner(
    new Request(origin, { headers: { Cookie: `${SESSION_COOKIE}=${alice}` } }),
    env.ADDONS_ENCRYPTION_KEY,
  );
  const source = async (ranges = true) =>
    new URL(
      await signer(video, { Referer: 'https://media.example/library' }, ranges),
      origin,
    ).searchParams.get('n');
  const prepare = (ticket, token = alice, from = origin) =>
    app.fetch(
      new Request(origin + '/api/vlc/prepare', {
        method: 'POST',
        headers: {
          Origin: from,
          'Content-Type': 'application/json',
          ...(token && { Cookie: `${SESSION_COOKIE}=${token}` }),
        },
        body: JSON.stringify({ ticket }),
      }),
      env,
    );
  const redeem = (url, options) => app.fetch(new Request(url, options), env);
  return { env, sqlite, source, prepare, redeem };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Lista temporal para VLC', () => {
  it('sirve el archivo y sus rangos originales a un reproductor sin cookies', async () => {
    const { source, prepare, redeem } = await fixture();
    const contents = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 33, 45, 56, 89);
    const upstream = vi.fn(async (target, { headers, redirect }) => {
      expect(target.href).toBe(video);
      expect(redirect).toBe('manual');
      expect(headers.Referer).toBe('https://media.example/library');
      expect(headers.Cookie).toBeUndefined();
      const range = headers.Range;
      if (!range) return new Response(contents, { headers: { 'Content-Length': '8' } });
      const [start, end] = range === 'bytes=0-0' ? [0, 0] : [4, 7];
      return new Response(contents.slice(start, end + 1), {
        status: 206,
        headers: { 'Content-Range': `bytes ${start}-${end}/8` },
      });
    });
    vi.stubGlobal('fetch', upstream);
    const ticket = await source();
    const response = await prepare(ticket);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toContain('frangaflix-vlc.m3u');
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    const playlist = await response.text();
    expect(playlist).toMatch(/^#EXTM3U\n#EXTINF:-1,Frangaflix\n/);
    expect(playlist).not.toContain(ticket);
    expect(playlist).not.toContain(alice);
    expect(playlist).not.toMatch(/fixture-private-key|media\.example|Referer/i);
    const address = playlist.trim().split('\n').at(-1);
    const head = await redeem(address, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('Content-Length')).toBe('8');
    expect(head.headers.get('Accept-Ranges')).toBe('bytes');
    expect(head.body).toBeNull();
    const full = await redeem(address);
    expect(full.status).toBe(200);
    expect(full.headers.get('Content-Type')).toBe('video/x-matroska');
    expect(new Uint8Array(await full.arrayBuffer())).toEqual(contents);
    const part = await redeem(address, { headers: { Range: 'bytes=4-' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe('bytes 4-7/8');
    expect(part.headers.get('Content-Length')).toBe('4');
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(contents.slice(4));
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it('exige una fuente de la sesión administradora y revoca el pase al cerrar sesión', async () => {
    const { env, sqlite, source, prepare, redeem } = await fixture();
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);
    const ticket = await source();
    expect((await prepare(ticket, '')).status).toBe(401);
    expect((await prepare(ticket, bob)).status).toBe(403);
    expect((await prepare(ticket, alice, 'https://other.test')).status).toBe(403);
    env.ADMIN_USERNAME = 'alice,bob';
    expect((await prepare(ticket, bob)).status).toBe(422);
    expect((await prepare(await source(false))).status).toBe(422);
    const response = await prepare(ticket);
    const address = (await response.text()).trim().split('\n').at(-1);
    expect((await redeem(address.replace(origin, 'https://other.test'))).status).toBe(401);
    expect((await redeem(address + '&url=https://other.test')).status).toBe(401);
    expect((await redeem(address, { headers: { Range: 'bytes=0-1,3-4' } })).status).toBe(400);
    const issuedAt = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(issuedAt + 31 * 60000);
    expect((await redeem(address)).status).toBe(401);
    clock.mockRestore();
    sqlite.prepare('DELETE FROM account_sessions WHERE user_id = ?').run('alice');
    expect((await redeem(address)).status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });
});
