// @ts-check
import { Window, EventTarget as DOMEventTarget } from 'happy-dom';
import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';

/**
 * DOM real de la aplicación. Solo se simulan las APIs multimedia que happy-dom no reproduce.
 * @returns {any} Ventana, documento y acceso a los nodos de la ficha real.
 */
export function browserFixture() {
  const window = new Window({ url: 'https://frangaflix.test/' });
  const document = window.document;
  document.write(readFileSync(new FileURL('../../src/client/index.html', import.meta.url), 'utf8'));
  const create = document.createElement.bind(document);
  document.createElement = (tag, options) => {
    const node = create(tag, options);
    if (tag === 'video') {
      for (const [key, value] of Object.entries({
        paused: true,
        seeking: false,
        ended: false,
        duration: NaN,
        readyState: 0,
        buffered: { length: 0 },
        textTracks: [],
      }))
        Object.defineProperty(node, key, { configurable: true, writable: true, value });
      node.play = async () => {
        node.paused = false;
      };
      node.pause = () => {
        node.paused = true;
      };
      node.load = () => {};
      node.canPlayType = () => 'probably';
      node.addTextTrack = () => {
        const track = {
          cues: [],
          mode: 'disabled',
          addCue(cue) {
            this.cues.push(cue);
          },
          removeCue(cue) {
            this.cues = this.cues.filter((item) => item !== cue);
          },
        };
        node.track = track;
        node.textTracks.push(track);
        return track;
      };
    }
    return node;
  };
  // Los eventos pasan por EventTarget y respetan signal, bubbling y los handlers nativos.
  DOMEventTarget.prototype.emit = function (name, properties = {}) {
    const event = new window.Event(name, { bubbles: false, cancelable: true });
    for (const [key, value] of Object.entries(properties))
      if (!['target', 'preventDefault', 'stopPropagation'].includes(key))
        Object.defineProperty(event, key, { configurable: true, value });
    if (properties.target) Object.defineProperty(event, 'target', { value: properties.target });
    if (properties.preventDefault) {
      const prevent = event.preventDefault.bind(event);
      event.preventDefault = () => {
        prevent();
        properties.preventDefault();
      };
    }
    this.dispatchEvent(event);
  };
  const get = (id) => {
    let node = document.getElementById(id);
    if (!node) {
      node = document.createElement('div');
      node.id = id;
      document.body.append(node);
    }
    return node;
  };
  return { window, document, get, create: document.createElement.bind(document) };
}
