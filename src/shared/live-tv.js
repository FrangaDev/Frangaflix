export function webAddress(value) {
  if (typeof value !== 'string' || value.length > 3000) return '';
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hostname === 'localhost' ||
      url.hostname.endsWith('.local') ||
      !url.hostname.includes('.') ||
      /^[\d.]+$/.test(url.hostname) ||
      url.hostname.includes(':')
    )
      return '';
    return url.href;
  } catch {
    return '';
  }
}
export function channel(raw) {
  const name = String(raw?.name || '')
      .trim()
      .slice(0, 120),
    url = webAddress(raw?.url);
  if (!name || !url) return null;
  return {
    name,
    url,
    group:
      String(raw.group || 'General')
        .trim()
        .slice(0, 70) || 'General',
    logo: webAddress(raw.logo),
    guide: String(raw.guide || '')
      .trim()
      .slice(0, 150),
    language: String(raw.language || '').slice(0, 45),
  };
}
export function parsePlaylist(text) {
  const channels = [],
    seen = new Set();
  let meta = {},
    skipped = 0,
    epg = '';
  for (const input of text.split(/\r?\n/)) {
    const line = input.trim();
    if (!line) continue;
    if (/^#EXTM3U/i.test(line))
      epg = webAddress(line.match(/(?:url-tvg|x-tvg-url)="([^",]+)"/i)?.[1]);
    if (/^#EXTINF:/i.test(line)) {
      const attr = Object.fromEntries(
        [...line.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1].toLowerCase(), m[2]]),
      );
      const name = line
        .replace(/"[^"]*"/g, '')
        .split(',')
        .slice(1)
        .join(',')
        .trim();
      meta = {
        name: name || attr['tvg-name'],
        logo: attr['tvg-logo'],
        guide: attr['tvg-id'],
        group: attr['group-title'],
        language: attr['tvg-language'],
      };
    } else if (/^#EXTGRP:/i.test(line)) meta.group = line.slice(8);
    else if (!line.startsWith('#')) {
      const item = channel({ ...meta, url: line });
      if (item && !seen.has(item.url)) {
        channels.push(item);
        seen.add(item.url);
      } else skipped++;
      meta = {};
    }
  }
  return { channels, skipped, epg };
}
