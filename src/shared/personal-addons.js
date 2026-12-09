// @ts-check
export const personalAddons = Object.freeze({
  nuve: { name: 'Nuve+', website: 'https://nuvehub.app/' },
  addon_latam: { name: 'Addon Latam', website: 'https://addonlatampagina.duckdns.org/' },
});

export const isPersonalAddon = (id) => typeof id === 'string' && Object.hasOwn(personalAddons, id);

export const personalAddonErrors = Object.freeze({
  ADDON_NEEDS_IMDB:
    'Ingresá el ID IMDb del título (tt seguido de números) o un título identificable.',
  ADDON_REDIRECT: 'El complemento redirigió la consulta a un destino no permitido.',
  ADDON_NO_STREAMS: 'Nuve+ no devolvió una fuente de video HTTPS para este título.',
  ADDON_UHD_ONLY: 'Nuve+ no devolvió ninguna fuente compatible fuera de 4K para este título.',
  ADDON_RESPONSE_FORMAT: 'El complemento no devolvió una lista de fuentes válida.',
  ADDON_RATE_LIMITED: 'El complemento limitó las consultas. Reintentá en unos minutos.',
  ADDON_TIMEOUT: 'El servidor del complemento tardó demasiado en responder.',
  ADDON_NETWORK: 'Frangaflix no pudo conectarse con el servidor del complemento.',
});
