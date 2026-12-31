import { it, expect, vi } from 'vitest';
import { Window } from 'happy-dom';
import { timestamp, xmlGuide } from '../../src/client/tv/guide.js';
it('interpreta XMLTV en hora argentina y filtra otras señales y horarios', () => {
  const now = Date.UTC(2026, 0, 3, 18);
  expect(timestamp('20260103150000 -0300')).toBe(now);
  const window = new Window();
  vi.stubGlobal('DOMParser', window.DOMParser);
  try {
    const xml =
      '<tv><programme channel="a" start="20260103150000 -0300" stop="20260103190000 +0000"><title>Noticias</title><desc>En vivo</desc></programme></tv>';
    expect(xmlGuide(xml, [{ guide: 'a' }], now)).toEqual([
      ['a', now, now + 3600000, 'Noticias', 'En vivo'],
    ]);
    expect(xmlGuide(xml, [{ guide: 'b' }], now)).toEqual([]);
    expect(xmlGuide(xml, [{ guide: 'a' }], now + 86400000)).toEqual([]);
    expect(() => xmlGuide('<!ENTITY foo>', [], now)).toThrow();
  } finally {
    vi.unstubAllGlobals();
    window.close();
  }
});
