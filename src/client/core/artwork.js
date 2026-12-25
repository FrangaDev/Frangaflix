// @ts-check

// Sólo se generan variantes de imágenes del CDN que admite tamaños conocidos.
function tmdbVariant(value, size) {
  try {
    const url = new URL(value);
    if (
      url.origin !== 'https://image.tmdb.org' ||
      url.username ||
      url.password ||
      !/^\/t\/p\/(?:w\d+|original)\/[^/]+$/.test(url.pathname)
    )
      return '';
    url.pathname = url.pathname.replace(/^\/t\/p\/[^/]+\//, '/t/p/' + size + '/');
    return url.href;
  } catch {
    return '';
  }
}

export function posterArtwork(img, url, sizes) {
  const small = tmdbVariant(url, 'w342');
  if (small) {
    img.sizes = sizes;
    img.srcset =
      small + ' 342w, ' + tmdbVariant(url, 'w500') + ' 500w, ' + tmdbVariant(url, 'w780') + ' 780w';
  }
}

export function backdropArtwork(img, url, environment) {
  const medium = tmdbVariant(url, 'w780');
  if (medium) {
    if (
      environment.window.matchMedia?.(
        '(min-width: 1440px), (min-width: 950px) and (min-resolution: 1.5dppx)',
      ).matches
    )
      img.src = tmdbVariant(url, 'original');
    else {
      img.sizes = '(max-width: 760px) 770px, 100vw';
      img.srcset = medium + ' 780w, ' + tmdbVariant(url, 'w1280') + ' 1280w';
      img.src = url;
    }
    const onerror = img.onerror;
    img.onerror = () => {
      img.onerror = onerror;
      img.removeAttribute('srcset');
      img.src = url;
    };
  } else img.src = url;
}

export function resumeArtwork(img, url) {
  const small = tmdbVariant(url, 'w300');
  if (!small) return;
  img.sizes = '(max-width: 600px) 75vw, (max-width: 1100px) 42vw, 360px';
  img.srcset =
    small + ' 300w, ' + tmdbVariant(url, 'w780') + ' 780w, ' + tmdbVariant(url, 'w1280') + ' 1280w';
}
