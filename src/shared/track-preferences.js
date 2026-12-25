// @ts-check
export function languageTag(value) {
  if (typeof value !== 'string' || value.length > 35) return '';
  const tag = value
    .toLowerCase()
    .replaceAll('_', '-')
    .replace(/^spa\b/, 'es')
    .replace(/^eng\b/, 'en');
  return tag !== 'und' && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(tag) ? tag : '';
}

export function matchingLanguage(tracks, wanted, language) {
  const tag = languageTag(wanted);
  if (!tag) return undefined;
  const base = tag.split('-')[0];
  const latin = tag === 'es-419' || /^es-(mx|ar|co|cl|pe|uy|ve|ec|bo|py|us)$/.test(tag);
  return (
    tracks.find((t) => languageTag(language(t)) === tag) ??
    (latin
      ? tracks.find((t) =>
          /^es-(419|mx|ar|co|cl|pe|uy|ve|ec|bo|py|us)$/.test(languageTag(language(t))),
        )
      : undefined) ??
    tracks.find((t) => languageTag(language(t)) === base) ??
    tracks.find((t) => languageTag(language(t)).split('-')[0] === base)
  );
}

export function nextEpisodeSettings(state) {
  if (!state) return null;
  const {
    audio,
    subtitle,
    subtitlePreference,
    autoSubtitles,
    showOtherSubtitleLanguages,
    appearance,
  } = state;
  return {
    audio,
    subtitle: subtitle?.source === 'embedded' || subtitle?.enabled === false ? subtitle : null,
    subtitlePreference,
    autoSubtitles,
    showOtherSubtitleLanguages,
    appearance,
  };
}
