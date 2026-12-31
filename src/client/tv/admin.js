import { parsePlaylist, webAddress } from '../../shared/live-tv.js';
import { readText, xmlGuide } from './guide.js';
export function admin(data, api) {
  const get = (id) => document.getElementById(id);
  const panel = get('panel'),
    msg = get('feedback');
  const open = () => {
    panel.showModal();
  };
  get('setup').hidden = get('manage').hidden = false;
  get('setup').onclick = get('manage').onclick = open;
  get('close').onclick = () => panel.close();
  const manifest = get('nauta-url'),
    options = get('nauta-options'),
    choice = get('nauta-choice'),
    add = get('nauta-add');
  function reset() {
    options.hidden = true;
    choice.replaceChildren();
    add.textContent = 'Consultar catálogos';
  }
  manifest.oninput = reset;
  get('nauta').onsubmit = async (event) => {
    event.preventDefault();
    const value = manifest.value.trim();
    const publish = !options.hidden;
    if (
      publish &&
      !confirm(
        '¿Compartir «' +
          choice.selectedOptions[0].textContent +
          '» con las cuentas habilitadas para TV?',
      )
    )
      return;
    add.disabled = manifest.disabled = choice.disabled = true;
    msg.textContent = publish ? 'Importando canales…' : 'Consultando NautaTV…';
    try {
      const result = await api({
        action: 'nauta',
        manifest: value,
        ...(publish
          ? { choice: Number(choice.value), expected: choice.selectedOptions[0].textContent }
          : {}),
      });
      if (publish) {
        history.replaceState(null, '', '/tv/');
        location.reload();
        return;
      }
      if (!panel.open || manifest.value.trim() !== value) return;
      result.catalogs.forEach((name, i) => choice.add(new Option(name, String(i))));
      options.hidden = false;
      add.textContent = 'Publicar canales';
      msg.textContent = 'Elegí el catálogo que querés compartir.';
    } catch (e) {
      msg.textContent = e.message;
    } finally {
      add.disabled = manifest.disabled = choice.disabled = false;
    }
  };
  panel.onclose = () => {
    manifest.value = '';
    reset();
    msg.textContent = '';
    if (location.hash === '#admin') history.replaceState(null, '', location.pathname);
  };
  if (location.hash === '#admin') open();
  for (const tab of ['users', 'lists'])
    get(tab + '-tab').onclick = () => {
      for (const pane of ['users', 'lists']) {
        get(pane + '-tab').setAttribute('aria-pressed', String(pane === tab));
        get(pane + '-pane').hidden = tab !== pane;
      }
      msg.textContent = '';
    };
  for (const user of data.users) {
    const label = document.createElement('label'),
      input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = user.allowed || user.admin;
    input.disabled = user.admin;
    label.append(user.username, input);
    get('users').append(label);
    input.onchange = async () => {
      input.disabled = true;
      try {
        await api({ action: 'access', id: user.id, allowed: input.checked });
        msg.textContent = 'Permisos actualizados.';
      } catch (e) {
        input.checked = !input.checked;
        msg.textContent = e.message;
      } finally {
        input.disabled = false;
      }
    };
  }
  for (const list of data.lists) {
    const row = document.createElement('div'),
      button = document.createElement('button');
    button.textContent = 'Quitar';
    button.onclick = async () => {
      if (!confirm('¿Quitar «' + list.name + '» y sus canales para todos?')) return;
      try {
        await api({ action: 'delete', id: list.id });
        location.reload();
      } catch (e) {
        msg.textContent = e.message;
      }
    };
    const upload = document.createElement('input'),
      refresh = document.createElement('button');
    upload.type = 'file';
    upload.accept = '.xml,.gz';
    upload.hidden = true;
    refresh.textContent = 'Actualizar guía';
    refresh.onclick = () => upload.click();
    upload.onchange = async () => {
      const file = upload.files[0];
      if (!file) return;
      refresh.disabled = true;
      try {
        const events = xmlGuide(await readText(file), list.channels);
        if (!events.length) throw Error('No hay horarios vigentes para esta lista.');
        if (
          !confirm('¿Reemplazar la guía de ' + list.name + ' por ' + events.length + ' horarios?')
        )
          return;
        await api({ action: 'guide', id: list.id, events });
        location.reload();
      } catch (e) {
        msg.textContent = e.message;
      } finally {
        refresh.disabled = false;
        upload.value = '';
      }
    };
    row.append(
      list.name +
        ' · ' +
        list.channels.length +
        ' canales' +
        (list.epg ? ' · Guía web' : list.programs ? ' · Guía local' : ''),
      refresh,
      upload,
      button,
    );
    get('lists').append(row);
  }
  get('import').onsubmit = async (event) => {
    event.preventDefault();
    get('publish').disabled = true;
    msg.textContent = 'Leyendo canales…';
    try {
      const file = get('playlist').files[0] || webAddress(get('playlist-url').value);
      if (!file) throw Error('Elegí un archivo o una dirección HTTPS.');
      const parsed = parsePlaylist(await readText(file));
      if (!parsed.channels.length)
        throw Error(
          'No encontramos canales HTTPS con nombre. Usá una lista M3U con etiquetas EXTINF.',
        );
      const xml = get('xml').files[0];
      const epg = xml ? '' : webAddress(get('epg').value);
      if (!xml && get('epg').value && !epg) throw Error('La URL de la guía debe ser HTTPS.');
      const events = xml ? xmlGuide(await readText(xml), parsed.channels) : [];
      if (xml && !events.length)
        throw Error('No hay horarios vigentes que coincidan con la lista.');
      const payload = {
        action: 'import',
        name: get('name').value.trim(),
        channels: parsed.channels,
        events,
        epg,
      };
      if (new Blob([JSON.stringify(payload)]).size > 1250000)
        throw Error(
          'La lista y la guía superan 1,25 MB. Dividí la lista o usá una URL pública para la guía.',
        );
      if (
        !confirm(
          '¿Publicar ' +
            parsed.channels.length +
            ' canales para las cuentas habilitadas? Se omitieron ' +
            parsed.skipped +
            ' entradas duplicadas o incompatibles.',
        )
      ) {
        msg.textContent = 'Importación cancelada.';
        return;
      }
      await api(payload);
      history.replaceState(null, '', '/tv/');
      location.reload();
    } catch (e) {
      msg.textContent = e.message;
    } finally {
      get('publish').disabled = false;
    }
  };
}
