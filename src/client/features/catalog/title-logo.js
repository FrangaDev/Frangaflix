export function titleLogo(media) {
  return (
    media.logo ||
    (/^tt\d{5,12}$/.test(media.imdb)
      ? 'https://images.metahub.space/logo/medium/' + media.imdb + '/img'
      : '')
  );
}

export function showTitleLogo(container, media) {
  if (!container || container.ownerDocument.body.classList.contains('tv-mode')) return;
  const url = titleLogo(media);
  if (!url || container.firstElementChild?.getAttribute('src') === url) return;
  const logo = container.ownerDocument.createElement('img');
  logo.alt = '';
  logo.hidden = true;
  logo.decoding = 'async';
  logo.onload = () => {
    if (logo.naturalWidth > 1) logo.hidden = false;
  };
  logo.onerror = () => logo.remove();
  container.replaceChildren(logo);
  logo.src = url;
}
