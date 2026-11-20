const playerIcons = {
  play: '<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  back: '<path d="M4 11a8 8 0 1 1 2.6 7.1M4 5v6h6"/>',
  forward: '<path d="M20 11a8 8 0 1 0-2.6 7.1M20 5v6h-6"/>',
  volume: '<path d="M3 9v6h4l5 4V5L7 9H3zm13 0a4 4 0 0 1 0 6m2.8-8.8a8 8 0 0 1 0 11.6"/>',
  mute: '<path d="M3 9v6h4l5 4V5L7 9H3zm13 0 5 6m0-6-5 6"/>',
  next: '<path d="m5 5 11 7-11 7zM19 5v14"/>',
  settings:
    '<path d="M4 6h4m4 0h8M4 12h9m4 0h3M4 18h2m4 0h10"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  cinema: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M3 15h18"/>',
  cast: '<path d="M4 7V5h16v14h-5M3 11a10 10 0 0 1 10 10M3 16a5 5 0 0 1 5 5M3 21h.01"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="6" height="5" rx="1"/>',
  fullscreen: '<path d="M8 3H3v5m13-5h5v5m0 8v5h-5m-8 0H3v-5"/>',
  servers:
    '<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01"/>',
  quality: '<path d="M4 20v-5m5 5v-8m5 8V8m5 12V4"/>',
  subtitles:
    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h3m4 0h3M7 15h6m3 0h1"/>',
  type: '<path d="M4 5h16M12 5v14m-4 0h8"/>',
  aspect: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 11V9h2m6 6h2v-2"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  chevron: '<path d="m10 6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12m0-12L6 18"/>',
};

export function playerIcon(name) {
  return `<svg class="fx-icon fx-icon-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${playerIcons[name]}</svg>`;
}
