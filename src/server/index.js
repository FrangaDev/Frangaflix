// @ts-check
import { episodeMarks } from './lib/episode-marks.js';
import { Hono } from 'hono';
import { authenticate } from './lib/auth.js';
import { accountRoute } from './routes/account.js';
import { castRoute } from './routes/cast.js';
import { frameRoute } from './routes/frame.js';
import { openSubtitlesRoute } from './routes/opensubtitles.js';
import { subtitleCatRoute } from './routes/subtitlecat.js';

/**
 * Conserva el alcance del middleware anterior; Cast valida sus propios pases.
 * @param {import('hono').Context} c
 * @param {import('hono').Next} next
 * @returns {Promise<Response | void>}
 */
export async function protectProviders(c, next) {
  const request = c.req.raw;
  const { pathname: path, searchParams } = new URL(request.url);
  if (
    c.env.ACCOUNTS_ENABLED === 'true' &&
    (path.startsWith('/api/frame/') ||
      path.startsWith('/api/subtitlecat/') ||
      path.startsWith('/api/opensubtitles/'))
  ) {
    try {
      const retryLookup =
        request.method === 'GET' &&
        path === '/api/frame/direct' &&
        searchParams.has('n') &&
        ['binary', 'chunk'].includes(searchParams.get('inspect'));
      c.set('providerUser', await authenticate(request, c.env, { retryLookup }));
    } catch (error) {
      const status = error.status || 503;
      return Response.json(
        {
          error:
            error.status === 401
              ? 'Iniciá sesión para continuar.'
              : 'No se pudo verificar tu cuenta.',
          ...(status === 503 && path === '/api/frame/direct'
            ? { code: 'MEDIA_SESSION_UNAVAILABLE' }
            : {}),
        },
        { status, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
  }
  await next();
}

const app = new Hono();
app.use('/api/*', protectProviders);
// Cada handler conserva sus controles de método, origen y autorización.
app.get('/api/frame/chapters', (c) => episodeMarks(c.req.raw));
app.all('/api/frame/*', (c) => frameRoute(c.req.raw, c.env, c.get('providerUser')));
app.all('/api/account/*', (c) => accountRoute(c.req.raw, c.env));
app.all('/api/cast/*', (c) => castRoute(c.req.raw, c.env));
app.all('/api/opensubtitles/*', (c) => openSubtitlesRoute(c.req.raw));
app.all('/api/subtitlecat/*', (c) => subtitleCatRoute(c.req.raw));
app.notFound(() =>
  Response.json(
    { error: 'No encontrado' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } },
  ),
);
app.onError(() =>
  // Evitar excepciones o logs que puedan contener URL de medios o credenciales.
  Response.json(
    { error: 'No se pudo procesar la solicitud.' },
    { status: 500, headers: { 'Cache-Control': 'no-store' } },
  ),
);

export default app;
