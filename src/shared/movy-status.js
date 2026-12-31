// @ts-check
// Mensajes controlados: nunca reenviar excepciones ni respuestas originales del proveedor.
export const MOVY_ERRORS = Object.freeze({
  MOVY_BROWSER_CONFIG: 'Falta configurar el navegador remoto de Movy.',
  MOVY_BROWSER_AUTH: 'Cloudflare rechazó la credencial del navegador de Movy.',
  MOVY_BROWSER_TIMEOUT: 'El navegador remoto de Movy tardó demasiado en responder.',
  MOVY_BROWSER_FAILED: 'No se pudieron recuperar las fuentes de Movy con el navegador remoto.',
  MOVY_BROWSER_LIMITED: 'El navegador remoto alcanzó su límite temporal. Reintentá más tarde.',
  MOVY_RATE_LIMITED:
    'Movy limita temporalmente las consultas. Probá otro proveedor o reintentá más tarde.',
  MOVY_SEED_FAILED: 'Movy no pudo iniciar la consulta de fuentes.',
  MOVY_SEED_INVALID: 'Movy devolvió una respuesta inicial no válida.',
  MOVY_SOURCES_FAILED: 'Falló la consulta a los servidores de Movy.',
  MOVY_NO_SOURCES: 'Movy no devolvió fuentes para este título.',
});

/** Código HTTP observable, sin convertir datos externos en mensajes. */
export function movyHttpStatus(value) {
  return Number.isInteger(value) && value >= 100 && value <= 599 ? value : 0;
}

/** Datos de diagnóstico permitidos; nunca copia mensajes, enlaces ni credenciales. */
export function movyAttempt(via, error) {
  return {
    via,
    http: movyHttpStatus(error?.status),
    ...(via === 'browser_run' &&
    [
      'usuario_activo',
      'cuenta_activa',
      'vencido',
      'deshabilitado',
      'rechazado_en_ambos',
      'indeterminado',
    ].includes(error?.credentialState)
      ? { estadoCredencial: error.credentialState }
      : {}),
    ...(via === 'browser_run' &&
    Number.isInteger(error?.cloudflareCode) &&
    error.cloudflareCode > 0 &&
    error.cloudflareCode <= 999999
      ? { codigoCloudflare: error.cloudflareCode }
      : {}),
    ...(Object.hasOwn(MOVY_ERRORS, error?.code || '')
      ? { codigo: error.code, httpProveedor: movyHttpStatus(error.upstreamStatus) }
      : {}),
  };
}
