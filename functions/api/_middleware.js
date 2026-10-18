import { authenticate } from '../../server/account-auth.js';
export async function onRequest({ request, env, next }) {
  const path = new URL(request.url).pathname;
  if (
    env.ACCOUNTS_ENABLED === 'true' &&
    (path.startsWith('/api/frame/') ||
      path.startsWith('/api/subtitlecat/') ||
      path.startsWith('/api/opensubtitles/'))
  ) {
    try {
      await authenticate(request, env);
    } catch (error) {
      return Response.json(
        {
          error:
            error.status === 401
              ? 'Iniciá sesión para continuar.'
              : 'No se pudo verificar tu cuenta.',
        },
        { status: error.status || 503, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
  }
  return next();
}
