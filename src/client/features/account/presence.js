import { quotaProviders } from '../../../shared/quotas.js';

const format = (options) =>
  new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', ...options });
const clock = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const date = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function historyButton(node, user, request, dialog, authorized) {
  const button = node('button', 'Ver historial');
  button.type = 'button';
  button.className = 'view-history';
  button.setAttribute('aria-label', 'Ver historial de ' + user.username);
  button.onclick = () => {
    if (!authorized()) return;
    const modal = node('dialog'),
      head = node('header'),
      close = node('button', 'Cerrar'),
      body = node('div'),
      status = node('small'),
      more = node('button', 'Ver más'),
      form = node('form'),
      input = node('input'),
      find = node('button', 'Buscar');
    modal.className = 'watch-log';
    modal.setAttribute('aria-label', 'Historial de ' + user.username);
    head.append(node('h3', 'Historial de ' + user.username), close);
    input.type = 'search';
    input.placeholder = 'Buscar por título';
    input.maxLength = 120;
    input.setAttribute('aria-label', 'Buscar por título');
    form.append(input, find);
    status.setAttribute('role', 'status');
    modal.append(
      head,
      node('small', 'Hora de inicio en Argentina · Más recientes primero'),
      form,
      body,
      status,
      more,
    );
    dialog.append(modal);
    let cursor = null,
      lastDay = '',
      ticket = 0,
      query = '';
    const dismiss = () => modal.close();
    dialog.addEventListener('close', dismiss);
    modal.onclose = () => {
      ticket++;
      dialog.removeEventListener('close', dismiss);
      modal.remove();
    };
    close.onclick = dismiss;
    async function load(reset) {
      const id = ++ticket;
      if (reset) {
        body.replaceChildren();
        cursor = null;
        lastDay = '';
        query = input.value.trim();
      }
      const params = new URLSearchParams({ viewings: user.id });
      if (cursor) params.set('before', cursor);
      if (query) params.set('q', query);
      more.hidden = true;
      status.textContent = 'Cargando historial…';
      try {
        const data = await request('admin/control?' + params);
        if (id !== ticket || !modal.open || !authorized()) return;
        if (data.owner !== user.id) throw Error('La cuenta cambió.');
        for (const item of data.items) {
          const day = date.format(item.started);
          if (day !== lastDay) {
            body.append(node('h4', day));
            lastDay = day;
          }
          const row = node('div'),
            title = node('div');
          title.append(
            node('strong', item.title),
            node(
              'small',
              item.type === 'tv' ? 'Serie · T' + item.season + ' E' + item.episode : 'Película',
            ),
          );
          for (const u of item.usage || [])
            title.append(
              node(
                'small',
                (quotaProviders[u.provider] || u.provider) +
                  ' · ' +
                  Math.floor(u.seconds / 60) +
                  ' min ' +
                  (u.seconds % 60) +
                  ' s · ' +
                  (u.bytes / 1e9).toFixed(3) +
                  ' GB',
              ),
            );
          row.append(
            node('time', clock.format(item.started)),
            title,
            node('span', item.completed ? 'Completado' : 'Sin completar'),
          );
          if (item.completed) row.className = 'finished';
          body.append(row);
        }
        cursor = data.next;
        more.hidden = !cursor;
        more.textContent = 'Ver más';
        status.textContent = body.childElementCount
          ? ''
          : query
            ? 'Sin resultados para ese título.'
            : 'Sin reproducciones registradas.';
      } catch {
        if (id !== ticket) return;
        status.textContent = 'No se pudo cargar el historial.';
        more.hidden = false;
        more.textContent = 'Reintentar';
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      void load(true);
    };
    input.oninput = () => {
      if (!input.value && query) void load(true);
    };
    more.onclick = () => load(false);
    modal.showModal();
    void load(true);
  };
  return button;
}

export function presence(node, data, connected, refresh, request, dialog, authorized) {
  const panel = node('article'),
    header = node('header');
  panel.className = 'presence';
  header.append(
    node('h3', 'Actividad en vivo'),
    node('small', 'Actualización cada ' + refresh + ' s'),
  );
  panel.append(header);
  const live = data.live || [];
  const names = [...connected].sort(
    (a, b) =>
      Number(live.some((x) => x.username === b)) - Number(live.some((x) => x.username === a)) ||
      a.localeCompare(b, 'es'),
  );
  for (const name of names) {
    const user = data.users.find((x) => x.username === name);
    if (!user) continue;
    const plays = live.filter((x) => x.username === name);
    const recent = data.devices
      .filter((d) => d.id === user.id && d.seen > Date.now() - 90000)
      .sort((a, b) => b.seen - a.seen)[0];
    const row = node('div'),
      person = node('div'),
      details = node('div');
    person.append(node('strong', name), node('small', plays.length ? 'Reproduciendo' : 'En línea'));
    row.className = plays.length ? 'watching' : 'online';
    for (const play of plays.length ? plays : [null]) {
      const item = node('div');
      const seen = play?.seen || recent?.seen;
      item.append(
        node('strong', play ? play.title || 'Título no disponible' : 'Sin reproducción activa'),
        node(
          'small',
          [
            quotaProviders[play?.provider] || play?.provider,
            play ? play.device : recent?.label,
            seen ? 'Última señal ' + clock.format(seen) : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      );
      if (play?.player) {
        const stop = node('button', 'Detener');
        stop.type = 'button';
        stop.onclick = async () => {
          if (
            !authorized() ||
            !dialog.ownerDocument.defaultView.confirm('¿Detener la reproducción de ' + name + '?')
          )
            return;
          stop.disabled = true;
          try {
            await request('admin/control', {
              action: 'stop-player',
              id: user.id,
              player: play.player,
            });
            stop.textContent = 'Orden enviada';
          } catch {
            stop.textContent = 'Reintentar';
            stop.disabled = false;
          }
        };
        item.append(stop);
      }
      details.append(item);
    }
    row.append(
      node('span', name.slice(0, 2).toUpperCase()),
      person,
      details,
      historyButton(node, user, request, dialog, authorized),
    );
    panel.append(row);
  }
  if (!names.length) panel.append(node('p', 'No hay cuentas conectadas.'));
  panel.append(
    node('small', 'Conexión reciente en los últimos 90 s · Reproducción en los últimos 75 s'),
  );
  return panel;
}
