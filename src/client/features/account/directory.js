import { historyButton } from './presence.js';
import { gb, nearTorbox } from './torbox.js';
import { chart } from './charts.js';
import { accountControls } from './dashboard.js';

export function directory(env, dialog, list, reload, authorized) {
  const doc = env.document;
  const node = (tag, text = '') => {
    const el = doc.createElement(tag);
    el.textContent = text;
    return el;
  };
  const toolbar = node('div');
  toolbar.className = 'directory-tools';
  toolbar.innerHTML =
    '<input type="search" placeholder="Buscar usuario" aria-label="Buscar usuario"><select aria-label="Estado de cuenta"><option value="all">Todas las cuentas</option><option value="on">Activas</option><option value="off">Suspendidas</option><option value="near">Desde el 80 % del límite</option><option value="torbox">LatinoBrid + AIOStreams ≥ 80 %</option><option value="online">Conexión reciente</option></select><select aria-label="Orden"><option value="name">Nombre</option><option value="used">Mayor consumo</option><option value="torbox">Mayor consumo de LatinoBrid + AIOStreams</option><option value="hours">Más tiempo visto</option><option value="errors">Más errores</option></select>';
  list.before(toolbar);
  const [search, filter, sort] = toolbar.children;
  let records = [],
    selected;
  const empty = node('p', 'No hay cuentas que coincidan.');
  list.after(empty);
  function apply() {
    const order = { torbox: 'torboxUsed', used: 'used', hours: 'seconds30', errors: 'errors30' }[
      sort.value
    ];
    let total = 0;
    for (const r of [...records].sort((a, b) =>
      order
        ? b.stats[order] - a.stats[order]
        : a.user.username.localeCompare(b.user.username, 'es'),
    )) {
      const u = r.stats;
      const passes = {
        all: true,
        on: r.user.active,
        off: !r.user.active,
        near: u.monthly > 0 && u.used >= u.monthly * 8e8,
        torbox: nearTorbox(u),
        online: r.online,
      };
      r.row.hidden =
        !passes[filter.value] ||
        !r.user.username.toLowerCase().includes(search.value.trim().toLowerCase());
      if (!r.row.hidden) total++;
      list.append(r.row);
    }
    empty.hidden = !!total;
    dialog.querySelector('[data-admin-count]').textContent =
      total + ' de ' + records.length + ' cuentas';
  }
  search.oninput = filter.onchange = sort.onchange = apply;
  async function request(path, body) {
    const res = await env.fetch('/api/account/' + path, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: env.AbortSignal.timeout(12000),
      ...(body
        ? {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || 'No se pudo actualizar la cuenta.');
    return result;
  }
  function render(users, data) {
    const stats = new Map(data?.users.map((u) => [u.id, u]));
    records = users.map((user, i) => {
      const row = list.children[i],
        u = stats.get(user.id);
      const sessions = data?.devices.filter((d) => d.id === user.id) || [];
      const online = sessions.some((d) => d.seen > Date.now() - 90000);
      const [identity, ...actions] = row.children;
      const summary = node('button');
      summary.type = 'button';
      summary.className = 'member-summary';
      const avatar = node('span', user.username.slice(0, 2).toUpperCase());
      avatar.className = 'member-avatar';
      const quota = node('span'),
        meter = node('progress');
      meter.setAttribute('aria-label', 'Cuota mensual de ' + user.username);
      function usage() {
        quota.textContent = u
          ? (u.used / 1e9).toFixed(2) + ' GB / ' + (u.monthly ? u.monthly + ' GB' : 'sin tope')
          : 'Consumo no disponible';
        if (u)
          quota.append(
            node(
              'small',
              'LatinoBrid + AIOStreams · ' +
                gb(u.torboxUsed) +
                (u.quotas?.torbox ? ' / ' + u.quotas.torbox + ' GB' : ''),
            ),
          );
        if (u?.monthly) {
          meter.max = u.monthly * 1e9;
          meter.value = u.used;
          quota.append(meter);
        }
      }
      usage();
      const content = node('div');
      content.className = 'member-content';
      summary.append(
        avatar,
        identity,
        quota,
        node(
          'span',
          !data
            ? 'Sin datos'
            : online
              ? 'En línea'
              : sessions.length === 1
                ? '1 sesión'
                : sessions.length + ' sesiones',
        ),
        node('span'),
      );
      row.replaceChildren(summary, content);
      function expand(open) {
        content.hidden = !open;
        summary.setAttribute('aria-expanded', String(open));
      }
      expand(selected === user.id);
      summary.onclick = () => {
        const open = content.hidden;
        for (const r of records) r.expand(false);
        selected = open ? user.id : null;
        expand(open);
      };
      const personal = node('div');
      const date = user.createdAt ? new Date(user.createdAt).toLocaleDateString('es-AR') : '—';
      personal.append(
        node('h3', 'Cuenta'),
        node('p', 'Alta · ' + date),
        historyButton(node, user, request, dialog, authorized),
        ...actions,
      );
      content.append(personal);
      if (u) {
        const metrics = node('div');
        metrics.className = 'member-metrics';
        for (const [label, value] of [
          ['Hoy', (u.today / 1e9).toFixed(2) + ' GB'],
          ['Últimos 30 días', (u.bytes / 1e9).toFixed(2) + ' GB'],
          ['Tiempo · 30 días', (u.seconds30 / 3600).toFixed(1) + ' h'],
          ['Días activos', u.days30],
          ['Errores · 30 días', u.errors30],
        ]) {
          const item = node('div');
          item.append(node('small', label), node('strong', value));
          metrics.append(item);
        }
        content.prepend(metrics);
        const box = accountControls({
          node,
          env,
          valid: () => authorized() && row.isConnected,
          request,
          u,
          data,
          onChange: (device, simultaneous, monthly) => {
            if (device !== undefined) return void reload();
            Object.assign(u, { simultaneous, monthly });
            usage();
            apply();
          },
        });
        box.querySelector('h3').textContent = 'Límites y dispositivos';
        content.append(box);
        const timeline = node('details');
        timeline.className = 'member-history';
        timeline.append(node('summary', 'Ver evolución del consumo y la reproducción'));
        const graph = node('div');
        timeline.append(graph);
        content.append(timeline);
        let loading = false;
        timeline.ontoggle = async () => {
          if (!timeline.open || loading || graph.querySelector('.activity-chart')) return;
          loading = true;
          graph.textContent = 'Cargando actividad…';
          try {
            const activity = await request('admin/control?activity=' + encodeURIComponent(user.id));
            if (row.isConnected && authorized())
              graph.replaceChildren(chart(node, activity, 0, () => {}));
          } catch (error) {
            graph.textContent = error.message;
          } finally {
            loading = false;
          }
        };
      } else
        content.append(node('p', 'Estadísticas y límites no disponibles. Volvé a actualizar.'));
      return { user, row, stats: u || {}, online, expand };
    });
    apply();
  }
  return { render, load: () => request('admin/control?devices=1').catch(() => null) };
}
