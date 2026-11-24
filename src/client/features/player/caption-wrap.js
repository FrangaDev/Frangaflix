// @ts-check

/** Ajusta los saltos de línea visibles sin alterar las marcas de formato WebVTT. */
export function wrapCaptionText(text, maxCharacters) {
  const limit = Math.max(16, Math.floor(maxCharacters));
  return text
    .replace(/[\u00a0\u202f]/g, ' ')
    .split('\n')
    .map((line) => {
      let result = '',
        visible = 0,
        spaces = '';
      for (const token of line.match(/<[^>]*>|[^\s<]+|[ \t]+/gu) || []) {
        if (/^[ \t]+$/.test(token)) {
          spaces = token;
          continue;
        }
        if (token.startsWith('<')) {
          result += token;
          continue;
        }
        const length = Array.from(token).length;
        if (visible && visible + spaces.length + length > limit) {
          result += '\n';
          visible = 0;
        } else if (visible) {
          result += spaces;
          visible += spaces.length;
        }
        result += token;
        visible += length;
        spaces = '';
      }
      return result;
    })
    .join('\n');
}

/** Usa el ancho y tamaño actuales para fijar un máximo conservador por línea. */
export function captionLineLimit(width, size) {
  const pixels = width > 0 ? width : 960;
  const font = captionFontSize(pixels, size);
  return Math.max(16, Math.min(42, Math.floor((pixels * 0.82) / (font * 0.6))));
}

export function captionFontSize(width, size) {
  return Math.max(14, Math.min(size * 1.5, (size * width) / 960));
}
