// @ts-check
export const personalAddons = Object.freeze({
  nuve: { name: 'Nuve+', website: 'https://nuvehub.app/' },
  addon_latam: { name: 'Addon Latam', website: 'https://addonlatampagina.duckdns.org/' },
});

export const isPersonalAddon = (id) => typeof id === 'string' && Object.hasOwn(personalAddons, id);
