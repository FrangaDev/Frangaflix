// Solo categorías conocidas. El texto del complemento puede incluir enlaces privados.
export function videoFormat(value = '') {
  const text = String(value).replaceAll('_', ' ');
  if (/\b(?:avc1?|[hx][. -]?264)\b/i.test(text)) return 'H.264';
  if (/\b(?:hevc|hvc1|hev1|[hx][. -]?265)\b/i.test(text)) return 'HEVC';
  if (/\bav0?1\b/i.test(text)) return 'AV1';
  if (/\bvp0?9\b/i.test(text)) return 'VP9';
  return '';
}
export function audioFormat(text) {
  if (/\b(?:e[. -]?ac[. -]?3|ddp(?:[. ]?5\.1)?|dolby digital plus)\b|dd\+/i.test(text))
    return 'Dolby Digital Plus';
  if (/\b(?:ac-?3|dolby digital)\b/i.test(text)) return 'Dolby Digital';
  if (/\btruehd\b/i.test(text)) return 'TrueHD';
  return /\b(?:aac|dts|opus|flac|mp3)\b/i.exec(text)?.[0].toUpperCase() || '';
}
export function audioLanguages(text = '') {
  const value = String(text).toLowerCase().replaceAll('_', ' ');
  const langs = [];
  if (/\b(?:latino|latina|latam|latin|es[- ](?:419|mx|ar|cl|co|pe|uy))\b|🇲🇽|🇦🇷/.test(value))
    langs.push('Latino');
  if (/\b(?:castellano|es-es)\b|🇪🇸/.test(value)) langs.push('Castellano');
  if (!langs.length && /\b(?:es|spa|español|spanish)\b/.test(value)) langs.push('Español');
  if (/\b(?:en|eng|english|ingl[eé]s)\b|🇺🇸|🇬🇧/.test(value)) langs.push('Inglés');
  return langs;
}
export function addonDetails(raw, presentation) {
  const text = (
    presentation +
    ' ' +
    String(raw.streamData?.filename || '').slice(0, 400) +
    ' ' +
    [raw.videoCodec, raw.audioCodec, raw.codec]
      .filter((v) => typeof v === 'string')
      .join(' ')
      .slice(0, 100)
  ).replaceAll('_', ' ');
  const size = Number(raw.behaviorHints?.videoSize ?? raw.streamData?.size ?? raw.size);
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(Gi?B|Mi?B)\b/i);
  const bytes =
    size > 0
      ? size
      : match
        ? Number(match[1].replace(',', '.')) *
          (/i/i.test(match[2]) ? 1024 : 1000) ** (/^g/i.test(match[2]) ? 3 : 2)
        : 0;
  const languages = audioLanguages(
    text.replace(/\b(?:subs?|subtitles?|subtítulos?)\s*[:=-]?[^\n|]*/gi, '').replace(/\ben\b/g, ''),
  );
  return {
    torbox:
      /\btorbox\b/i.test(presentation) ||
      /^https:\/\/(?:[\w-]+\.)*(?:torbox\.app|tb-cdn\.io)\//i.test(raw.url),
    video: videoFormat(text),
    audio: audioFormat(text),
    languages,
    dual: languages.length > 1 || /\bdual(?:[ .-]?audio)?\b/i.test(text),
    release: /\bweb[ .-]?dl\b/i.test(text)
      ? 'WEB-DL'
      : /\bwebrip\b/i.test(text)
        ? 'WEBRip'
        : /\bblu[ .-]?ray\b/i.test(text)
          ? 'Blu-ray'
          : '',
    bytes: Number.isFinite(bytes) && bytes > 0 && bytes < 1e13 ? Math.round(bytes) : 0,
    subtitles: /\b(?:embedded subs?|subt[ií]tulos integrados)\b/i.test(text),
  };
}

export const unknownQuality = 'Sin identificar';

export function sourceTier(quality, info, compatible = true) {
  if (quality === unknownQuality) return 10;
  const latino = info.languages?.includes('Latino');
  if (quality === '720p') return latino ? 6 : 7;
  if (quality !== '1080p') return 0;
  if (!latino) return 4;
  if (info.video === 'H.264') return info.dual ? 1 : 0;
  if (info.video === 'HEVC') return compatible ? 2 : 5;
  return 3;
}
