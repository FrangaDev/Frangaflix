import { releaseTime } from '../../core/release-date.js';
const shortcuts = {
  ' ': 'Reproducir o pausar',
  ArrowLeft: 'Retroceder',
  ArrowRight: 'Avanzar',
  f: 'Pantalla completa',
  c: 'Modo cine',
  m: 'Silenciar',
  '[': 'Adelantar subtítulos',
  ']': 'Retrasar subtítulos',
  n: 'Siguiente episodio',
  p: 'Imagen en imagen',
};
const keys = Object.keys(shortcuts);
export function mountWatchTools(doc, prefs, getSeries, play) {
  const hub = doc.querySelector?.('.settings-hub');
  if (!hub) return (key) => key;
  const box = doc.createElement('div');
  box.className = 'watch-tools';
  box.innerHTML =
    '<details hidden><summary>Episodios</summary><select aria-label="Elegir temporada"></select><select aria-label="Elegir episodio"></select><button type="button">Reproducir episodio</button></details><details><summary>Atajos de teclado</summary><div></div><p role="status"></p><button type="button">Restablecer atajos</button></details>';
  hub.append(box);
  const [episodes, editor] = box.querySelectorAll('details');
  const [season, episode] = episodes.querySelectorAll('select');
  const start = episodes.querySelector('button');
  const option = (value, text) => {
    const node = doc.createElement('option');
    node.value = String(value);
    node.textContent = text;
    return node;
  };
  function populate() {
    const rows = getSeries() || [];
    episodes.hidden = !rows.length;
    season.replaceChildren(
      ...[...new Set(rows.map((e) => e.season))].map((n) => option(n, 'Temporada ' + n)),
    );
    season.value = doc.getElementById('season').value;
    if (!season.value) season.selectedIndex = 0;
    season.onchange = () => {
      const options = rows
        .filter((e) => e.season === Number(season.value))
        .map((e) => {
          const item = option(e.episode, e.episode + ' · ' + (e.title || 'Episodio ' + e.episode));
          item.disabled = releaseTime(e.released) > Date.now();
          item.selected =
            e.season === Number(doc.getElementById('season').value) &&
            e.episode === Number(doc.getElementById('episode').value);
          return item;
        });
      episode.replaceChildren(...options);
      episode.onchange = () => {
        start.disabled = !episode.value || episode.selectedOptions[0]?.disabled === true;
      };
      episode.onchange();
    };
    season.onchange();
  }
  hub.addEventListener('watch-tools-open', () => {
    episodes.open = false;
    editor.open = false;
    populate();
  });
  start.onclick = () => {
    if (!start.disabled) play(Number(season.value), Number(episode.value));
  };
  const status = editor.querySelector('p');
  const display = (k) => (k === ' ' ? 'Espacio' : k);
  const read = () => {
    let saved = prefs?.get('shortcuts');
    if (Array.isArray(saved) && saved.length === 8) {
      saved = [...saved];
      for (const key of ['n', 'p'])
        saved.push([...(key + 'abcdefghijklmnopqrstuvwxyz')].find((k) => !saved.includes(k)));
    }
    return Array.isArray(saved) &&
      saved.length === keys.length &&
      new Set(saved).size === keys.length &&
      saved.every((k) => typeof k === 'string' && (keys.includes(k) || /^[a-z0-9]$/.test(k)))
      ? saved
      : keys;
  };
  function paint() {
    const bindings = read();
    editor.querySelector('div').replaceChildren(
      ...keys.map((key, index) => {
        const label = doc.createElement('label'),
          input = doc.createElement('input');
        input.readOnly = true;
        input.value = display(bindings[index]);
        label.append(shortcuts[key], input);
        input.onkeydown = (event) => {
          if (
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            ['Tab', 'Escape'].includes(event.key)
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          const value = event.key.length === 1 ? event.key.toLowerCase() : event.key;
          if (!keys.includes(value) && !/^[a-z0-9]$/.test(value)) {
            status.textContent = 'Usá una letra, número, espacio, flecha lateral o corchete.';
            return;
          }
          const next = [...read()],
            other = next.indexOf(value);
          if (other !== -1 && other !== index) {
            status.textContent = 'Esa tecla ya está asignada.';
            return;
          }
          next[index] = value;
          prefs.set('shortcuts', next);
          input.value = display(value);
          status.textContent = 'Guardado';
        };
        return label;
      }),
    );
  }
  editor.ontoggle = () => {
    if (editor.open) {
      status.textContent = 'Seleccioná un campo y presioná una tecla.';
      paint();
    }
  };
  editor.querySelector('button').onclick = () => {
    prefs.set('shortcuts', []);
    paint();
    status.textContent = 'Atajos restablecidos';
  };
  return (key) => keys[read().indexOf(key)] || '';
}
