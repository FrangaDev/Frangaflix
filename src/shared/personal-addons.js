// @ts-check
export const personalAddons = Object.freeze({
  latinobrid: { name: 'LatinoBrid', website: 'https://latinobrid.stremx.net/' },
  aiostreams: { name: 'AIOStreams', website: 'https://aiostreams.org/' },
  nuve: { name: 'Nuve+', website: 'https://nuvehub.app/' },
  addon_latam: { name: 'Addon Latam', website: 'https://addonlatampagina.duckdns.org/' },
  lat_add: { name: 'LAT-ADD', website: 'https://lat-add.lzid.me/' },
});

// Conservar configuraciones anteriores sin ofrecer Nuve+ ni LAT-ADD en la interfaz.
export const visibleProvider = (id, name = '') =>
  id !== 'nuve' &&
  id !== 'lat_add' &&
  !/^(?:lat[._ -]*add|nuve\s*(?:\+|plus)?)$/i.test(String(name).trim());
export const isPersonalAddon = (id) => typeof id === 'string' && Object.hasOwn(personalAddons, id);
export const usesAddonRanges = (id) => id === 'nuve' || id === 'lat_add' || usesTorBoxTransport(id);
export const usesTorBoxTransport = (id) => id === 'aiostreams' || id === 'latinobrid';

const sizeErrors = {
  TORBOX_SIZE_LIMIT: 'La fuente supera el límite configurado por archivo.',
  TORBOX_SIZE_UNKNOWN: 'No se pudo verificar el tamaño del archivo para el límite configurado.',
};
export const personalAddonErrors = Object.freeze({
  ...sizeErrors,
  ADDON_SESSION_REQUIRED: 'Iniciá sesión en esta versión de Frangaflix y volvé a reproducir.',
  ADDON_NOT_CONNECTED: 'Conectá el complemento desde Tu cuenta → Administrar complementos.',
  ADDON_RECONNECT: 'Frangaflix no pudo abrir el enlace guardado. Volvé a conectar el complemento.',
  ADDON_LINK_REJECTED: 'El complemento rechazó el enlace de instalación. Revisalo en Tu cuenta.',
  ADDON_UPSTREAM_HTTP: 'El servidor del complemento no pudo entregar la lista de fuentes.',
  ADDON_LOOKUP_HTTP: 'Frangaflix no pudo completar la consulta de fuentes del complemento.',
  ADDON_INVALID_EPISODE: 'El complemento necesita un número válido de temporada y episodio.',
  ADDON_NEEDS_IMDB:
    'Ingresá el ID IMDb del título (tt seguido de números) o un título identificable.',
  ADDON_REDIRECT: 'El complemento redirigió la consulta a un destino no permitido.',
  ADDON_NO_STREAMS: 'Nuve+ no devolvió una fuente de video HTTPS para este título.',
  LAT_ADD_NO_STREAMS: 'LAT-ADD no devolvió fuentes para este título.',
  LAT_ADD_UNSUPPORTED_STREAMS: 'LAT-ADD devolvió fuentes que Frangaflix no puede reproducir.',
  AIOSTREAMS_INSTANCE: 'La instancia de AIOStreams todavía no está habilitada en Frangaflix.',
  AIOSTREAMS_NO_STREAMS: 'AIOStreams no devolvió fuentes para este título.',
  AIOSTREAMS_NO_HD: 'El complemento solo devolvió resoluciones fuera de 1080p y 720p.',
  AIOSTREAMS_NO_1080P: 'AIOStreams no devolvió fuentes identificadas como 1080p para este título.',
  AIOSTREAMS_NOTICES:
    'AIOStreams devolvió avisos para este título. Revisá el resultado en Midnight para ver el detalle.',
  AIOSTREAMS_P2P_ONLY:
    'AIOStreams solo devolvió fuentes P2P para este título. Revisá que Midnight ofrezca una fuente reproducible de TorBox.',
  AIOSTREAMS_UNSUPPORTED_STREAMS:
    'AIOStreams no devolvió enlaces de video compatibles con esta conexión.',
  AIOSTREAMS_RESPONSE_TOO_LARGE:
    'La lista de AIOStreams supera el tamaño admitido. Reducí el máximo de resultados en AIOStreams y volvé a intentar.',
  AIOSTREAMS_RESPONSE_HTML:
    'La instancia de AIOStreams devolvió una página web al consultar las fuentes. Revisá la instancia y volvé a intentar.',
  AIOSTREAMS_RESPONSE_JSON: 'Frangaflix no pudo leer la respuesta de AIOStreams como JSON.',
  AIOSTREAMS_RESPONSE_SCHEMA:
    'La respuesta JSON de AIOStreams llegó sin una lista de fuentes utilizable.',
  ADDON_UHD_ONLY: 'Nuve+ no devolvió ninguna fuente compatible fuera de 4K para este título.',
  ADDON_RESPONSE_FORMAT: 'El complemento no devolvió una lista de fuentes válida.',
  ADDON_RATE_LIMITED: 'Se alcanzó el límite de consultas de fuentes del complemento.',
  ADDON_TIMEOUT: 'El servidor del complemento tardó demasiado en responder.',
  ADDON_NETWORK: 'Frangaflix no pudo conectarse con el servidor del complemento.',
});

export const aioStreamsMediaErrors = Object.freeze({
  ...sizeErrors,
  AIOSTREAMS_MEDIA_REDIRECT_CHAIN: 'La fuente de AIOStreams no completó la redirección al video.',
  AIOSTREAMS_MEDIA_REDIRECT_DESTINATION:
    'La fuente de AIOStreams redirigió a un servidor de video sin compatibilidad.',
  AIOSTREAMS_MEDIA_PENDING: 'El proveedor indicó que el archivo todavía se está preparando.',
  AIOSTREAMS_MEDIA_NOTICE: 'El proveedor devolvió un aviso de reproducción para esta fuente.',
  AIOSTREAMS_MEDIA_TIMEOUT: 'El servidor del video de AIOStreams tardó demasiado en responder.',
  AIOSTREAMS_MEDIA_READ: 'Frangaflix no pudo leer el inicio del video de AIOStreams.',
  AIOSTREAMS_MEDIA_NETWORK: 'Frangaflix no pudo conectarse al servidor del video de AIOStreams.',
});

const aioStreamCounterNames = [
  'total',
  'revisadas',
  'avisos',
  'p2p',
  'externas',
  'sinEnlace',
  'destino',
  'formato',
  'encabezados',
  'calidad',
];

export function aioStreamCounters(value) {
  if (!value || !Number.isSafeInteger(value.total) || value.total < 0) return null;
  return Object.fromEntries(
    [
      ...aioStreamCounterNames,
      ...[
        'disponibles1080',
        'disponibles720',
        'sinResolucion',
        'tamano',
        'duplicadas',
        'limiteLista',
        'rutaLatinoBrid',
        'apiTorBox',
        'cdnTorBox',
        'otroStremx',
        'otroDominio',
      ].filter((name) => Object.hasOwn(value, name)),
    ].map((name) => {
      const count = value[name];
      return [name, Number.isSafeInteger(count) && count >= 0 && count <= value.total ? count : 0];
    }),
  );
}

export function personalAddonLookupMessage(error) {
  if (!Object.hasOwn(personalAddonErrors, error?.code || '')) return '';
  const message =
    error.provider === 'latinobrid'
      ? personalAddonErrors[error.code]
          .replaceAll('AIOStreams', 'LatinoBrid')
          .replaceAll('Midnight', 'LatinoBrid')
      : personalAddonErrors[error.code];
  const http = error.upstreamStatus || error.status;
  return ['ADDON_UPSTREAM_HTTP', 'ADDON_LOOKUP_HTTP', 'ADDON_RATE_LIMITED'].includes(error.code) &&
    Number.isInteger(http) &&
    http >= 400 &&
    http <= 599
    ? `${message.replace(/\.$/, '')} (HTTP ${http}).`
    : message;
}
