// @ts-check
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { onRequest } from '../../functions/api/subtitlecat/[[path]].js';

describe('subtitlecat-api', () => {
  it('conserva los casos de regresión existentes', async () => {
    const handler = (request) => onRequest({ request });
    const saved = globalThis.fetch;
    globalThis.fetch = async (address) => {
      const u = new URL(address);
      assert.equal(u.origin, 'https://www.subtitlecat.com');
      if (u.pathname === '/index.php')
        return new Response('<a href="/subs/1/Prueba.html">Prueba 2026</a>');
      if (u.pathname.endsWith('.html'))
        return new Response(
          '<a id="download_es-419" href="/subs/1/Prueba-es-419.srt">Descargar</a>',
        );
      return new Response('1\n00:00:01,000 --> 00:00:02,000\nHola\n');
    };
    try {
      let response = await handler(
        new Request('https://frangaflix.test/api/subtitlecat/search?q=Prueba'),
      );
      assert.equal(response.status, 200);
      assert.equal((await response.json()).results[0].path, '/subs/1/Prueba.html');
      response = await handler(
        new Request(
          'https://frangaflix.test/api/subtitlecat/load?path=' +
            encodeURIComponent('/subs/1/Prueba.html'),
        ),
      );
      assert.equal(response.status, 200);
      assert.equal((await response.json()).lang, 'es-419');
      response = await handler(
        new Request(
          'https://frangaflix.test/api/subtitlecat/load?path=' +
            encodeURIComponent('https://evil.test/file.srt'),
        ),
      );
      assert.equal(response.status, 502);
      response = await handler(
        new Request('https://frangaflix.test/api/subtitlecat/search?q=Prueba', {
          headers: { origin: 'https://evil.test' },
        }),
      );
      assert.equal(response.status, 403);
      response = await handler(
        new Request('https://frangaflix.test/api/subtitlecat/search?q=Prueba', { method: 'POST' }),
      );
      assert.equal(response.status, 405);
      console.log(
        'Pasó Subtitle Cat en Cloudflare: búsqueda, descarga latina, validación de dominio, origen y método.',
      );
    } finally {
      globalThis.fetch = saved;
    }
  });
});
