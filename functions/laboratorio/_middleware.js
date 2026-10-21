// @ts-check
import { authenticate } from '../../src/server/lib/auth.js';

export async function onRequest(context) {
  let user;
  try {
    user = await authenticate(context.request, context.env);
  } catch (error) {
    return new Response('Iniciá sesión con una cuenta administradora.', {
      status: error?.status === 503 ? 503 : 401,
    });
  }
  if (!user.isAdmin) return new Response('Acceso reservado a administradores.', { status: 403 });
  return context.next();
}
