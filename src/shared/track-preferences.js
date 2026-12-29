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

// Sólo identificadores opacos. Nunca persistir la URL firmada ni el manifiesto.
export function safeResumeSource(value) {
  return typeof value === 'string' && /^(?:[a-f0-9]{32}|meta-[a-f0-9]{8}-\d{1,5})$/.test(value)
    ? { resumeSource: value }
    : {};
}
export function resumeSourceKey(source, list) {
  if (!source) return '';
  if (/^[a-f0-9]{32}$/.test(source.sourceId)) return source.sourceId;
  const descriptor = (s) =>
    JSON.stringify([s.server, s.name, s.quality, s.language, s.type, s.mime]);
  const label = descriptor(source);
  let hash = 2166136261;
  for (const char of label) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const matches = list.filter((s) => descriptor(s) === label);
  return (
    'meta-' +
    (hash >>> 0).toString(16).padStart(8, '0') +
    '-' +
    (matches.length === 1 ? 0 : (source.sourceIndex ?? matches.indexOf(source)) + 1)
  );
}
