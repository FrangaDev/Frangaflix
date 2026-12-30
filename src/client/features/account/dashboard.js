import { presence } from './presence.js';
import { gb, nearTorbox, remaining, torboxOverview } from './torbox.js';
import { quotaProviders } from '../../../shared/quotas.js';
import { insights } from './insights.js';
import { forecast, unusualUsage, stability } from './forecast.js';
import { chart } from './charts.js';
export function consumptionAlerts(users) {
  return users
    .filter((u) => u.monthly > 0 && u.used >= u.monthly * 8e8)
    .map(
      (u) =>
        u.username +
        ' · ' +
        (u.used / 1e9).toFixed(2) +
        ' de ' +
        u.monthly +
        ' GB · ' +
        (u.used >= u.monthly * 1e9 ? 'Límite alcanzado' : 'Queda 20 % o menos'),
    );
}
export function dashboard(dialog, settings, lab, env, authorized, loadUsers) {
  const doc = env.document;
  const node = (tag, text = '') => {
    const n = doc.createElement(tag);
    n.textContent = text;
    return n;
  };
  const nav = node('nav'),
    users = node('section'),
    overview = node('section'),
    devices = node('section');
  nav.setAttribute('aria-label', 'Secciones de administración');
  dialog.querySelector('h2').textContent = 'Administración';
  for (const child of [...dialog.children].slice(1)) users.append(child);
  users.dataset.usersPane = '';
  settings.prepend(lab);
  dialog.append(nav, overview, users, devices, settings);
  let selectedProvider = '',
    mode = 0,
    metric = 'seconds';
  let timer,
    epoch = 0;
  const panes = [overview, users, devices, settings];
  const labels = ['Actividad', 'Usuarios', 'Dispositivos y límites', 'Configuración'];
  const request = async (path, body) => {
    const res = await env.fetch('/api/account/' + path, {
      cache: 'no-store',
      credentials: 'same-origin',
      ...(body
        ? {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || 'No se pudo consultar el panel.');
    return result;
  };
  const editor = node('article'),
    draft = node('textarea'),
    publish = node('button', 'Publicar'),
    remove = node('button', 'Retirar'),
    status = node('p');
  editor.className = 'announcement-editor';
  draft.maxLength = 280;
  draft.setAttribute('aria-label', 'Anuncio global');
  draft.placeholder = 'Mensaje para todas las cuentas (hasta 280 caracteres)';
  status.setAttribute('role', 'status');
  publish.type = remove.type = 'button';
  editor.append(
    node('h3', 'Anuncio global'),
    node('small', 'Aparece en el catálogo al iniciar sesión o recargar la página.'),
    draft,
    publish,
    remove,
    status,
  );
  settings.append(editor);
  async function editNotice(message) {
    const ticket = epoch;
    draft.disabled = publish.disabled = remove.disabled = true;
    status.textContent = 'Cargando…';
    try {
      const result = await request(
        'admin/control?announcement=1',
        message === undefined ? undefined : { action: 'announcement', message },
      );
      if (ticket !== epoch || !authorized()) return;
      draft.value = message ?? result.announcement?.message ?? '';
      status.textContent =
        message === undefined
          ? draft.value
            ? 'Publicado'
            : 'Sin anuncio activo'
          : message
            ? 'Anuncio publicado'
            : 'Anuncio retirado';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      if (ticket === epoch) draft.disabled = publish.disabled = remove.disabled = false;
    }
  }
  publish.onclick = () => {
    if (draft.value.trim()) void editNotice(draft.value.trim());
    else status.textContent = 'Escribí un mensaje para publicar.';
  };
  remove.onclick = () => void editNotice('');
  function stop() {
    env.clearTimeout(timer);
    epoch++;
  }
  dialog.addEventListener('close', () => {
    stop();
    overview.replaceChildren();
    devices.replaceChildren();
  });
  async function load(index) {
    stop();
    const ticket = epoch;
    const valid = () => ticket === epoch && authorized() && dialog.open;
    const root = panes[index];
    try {
      const started = Date.now();
      const data = await request(index === 2 ? 'admin/control?devices=1' : 'admin/control');
      const roundTrip = Date.now() - started;
      if (!valid()) return;
      const previousCompare = root.querySelector('.torbox-compare');
      const restoreMetric = doc.activeElement === root.querySelector('.activity-chart select');
      const restoreTab = root.querySelector('.activity-chart')?.contains(doc.activeElement);
      root.replaceChildren();
      if (index === 0) {
        const live = data.live ?? [];
        const refreshSeconds = live.length ? 30 : 60;
        const connected = new Set(
          data.devices
            .filter((d) => d.seen > Date.now() - 90000)
            .map((d) => data.users.find((u) => u.id === d.id)?.username)
            .filter(Boolean),
        );
        for (const u of live) connected.add(u.username);
        const metrics = node('div');
        metrics.className = 'dash-metrics';
        for (const [name, value] of [
          ['Cuentas', data.users.length],
          ['En reproducción', live.length],
          ['Conectados', connected.size],
        ]) {
          const card = node('div');
          card.append(node('strong', value), node('span', name));
          metrics.append(card);
        }
        root.append(
          metrics,
          presence(node, data, connected, refreshSeconds, request, dialog, authorized),
        );
        const filter = node('select');
        filter.setAttribute('aria-label', 'Proveedor del gráfico');
        const providersList = [...new Set((data.series || []).map((r) => r.provider))];
        if (!providersList.includes(selectedProvider)) selectedProvider = '';
        for (const id of ['', ...providersList]) {
          const item = node('option', quotaProviders[id] || id || 'Todos los proveedores');
          item.value = id;
          filter.append(item);
        }
        filter.value = selectedProvider;
        const plot = node('div');
        function draw() {
          selectedProvider = filter.value;
          plot.replaceChildren(
            chart(
              node,
              {
                ...data,
                series: (data.series || []).filter(
                  (r) => !selectedProvider || r.provider === selectedProvider,
                ),
              },
              mode,
              (i, m) => {
                mode = i;
                metric = m;
              },
              metric,
            ),
          );
        }
        filter.onchange = draw;
        draw();
        const overviewBox = torboxOverview(node, data.users, data.globalGB, data.breakdown);
        const comparison = overviewBox.querySelector('.torbox-compare');
        if (previousCompare?.open && comparison) {
          comparison.open = true;
          const field = comparison.querySelector('input');
          field.value = previousCompare.querySelector('input').value;
          field.oninput();
        }
        root.append(overviewBox, filter, plot);
        root.append(insights(node, data, env));
        const alerts = consumptionAlerts(data.users);
        for (const u of data.users.filter(nearTorbox))
          alerts.push(
            u.username +
              ' · LatinoBrid + AIOStreams · ' +
              gb(u.torboxUsed) +
              ' de ' +
              u.quotas.torbox +
              ' GB · ' +
              remaining(u),
          );
        const totalMonth = data.users.reduce((sum, u) => sum + (Number(u.used) || 0), 0);
        root.append(
          node(
            'p',
            'Consumo estimado del mes · ' +
              (totalMonth / 1e9).toFixed(2) +
              ' GB entre todas las cuentas',
          ),
        );
        root.append(
          node(
            'small',
            'Avisos al alcanzar el 80 % del límite mensual configurado por cuenta en Dispositivos y límites.',
          ),
        );
        if (alerts.length) {
          const box = node('article');
          box.className = 'consumption-warning';
          box.append(node('h3', 'Consumo mensual estimado · desde el 80 %'));
          for (const warning of alerts) box.append(node('p', warning));
          root.append(box);
        }
        const spikes = unusualUsage(data.users);
        if (spikes.length) {
          const warning = node('article');
          warning.className = 'consumption-warning';
          warning.append(
            node('h3', 'Consumo inusual de hoy'),
            node(
              'small',
              'Desde 1 GB y el doble del promedio de los días activos de la última semana.',
            ),
          );
          for (const spike of spikes) warning.append(node('p', spike));
          root.append(warning);
        }
        const grid = node('div');
        grid.className = 'dash-grid';
        function block(title, rows) {
          const box = node('article');
          box.append(node('h3', title));
          for (const text of rows.length ? rows : ['Sin registros']) box.append(node('p', text));
          grid.append(box);
        }
        block(
          'Consumo estimado · 30 días',
          data.users
            .filter((u) => u.bytes > 0)
            .sort((a, b) => b.bytes - a.bytes)
            .map((u) => u.username + ' · ' + (u.bytes / 1e9).toFixed(2) + ' GB'),
        );
        block(
          'Por cuenta y proveedor · 30 días',
          (data.breakdown || []).map((r) =>
            [
              r.username,
              r.provider,
              (r.bytes / 1e9).toFixed(2) + ' GB estimados',
              Math.round(r.seconds / 60) + ' min',
              r.failures + ' errores',
              r.lastError ? 'Último error ' + new Date(r.lastError).toLocaleString('es-AR') : null,
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        );
        for (const type of ['movie', 'tv'])
          block(
            (type === 'tv' ? 'Series' : 'Películas') + ' · 30 días',
            data.top
              .filter((t) => t.type === type)
              .slice(0, 10)
              .map((t) => t.title + ' · ' + t.views),
          );
        block(
          'Errores por cuenta · 30 días',
          (data.errors || [])
            .slice(0, 60)
            .map(
              (e) =>
                new Date(e.day * 86400000).toLocaleDateString('es-AR', { timeZone: 'UTC' }) +
                ' · ' +
                e.username +
                ' · ' +
                e.provider +
                ' · ' +
                e.failures,
            ),
        );
        const providers = new Map();
        for (const r of data.series || []) {
          if (r.day < data.day - 29) continue;
          const p = providers.get(r.provider) || { seconds: 0, failures: 0, bytes: 0 };
          p.bytes += Number(r.bytes) || 0;
          p.seconds += r.seconds;
          p.failures += r.failures;
          providers.set(r.provider, p);
        }
        block(
          'Proveedores · 30 días',
          [...providers]
            .sort((a, b) => b[1].seconds - a[1].seconds)
            .map(
              ([name, p]) =>
                name +
                ' · ' +
                (p.seconds / 3600).toFixed(1) +
                ' h · ' +
                (p.bytes / 1e9).toFixed(2) +
                ' GB estimados · ' +
                p.failures +
                ' errores · ' +
                stability(p),
            ),
        );
        const estimate = forecast(data.series || [], data.day);
        block(
          'Cloudflare Pages · próximos 7 días',
          estimate
            ? [
                'Si se repite el consumo de los siete días anteriores, se estiman ' +
                  (estimate.bytes / 1e9).toFixed(2) +
                  ' GB de reproducción entre todas las fuentes.',
                estimate.reports.toLocaleString('es-AR') +
                  ' reportes de uso estimados a razón de uno cada 30 s.',
                estimate.blocks.toLocaleString('es-AR') +
                  ' solicitudes de video si TorBox pasa por Pages en bloques de 2 MiB.',
                'Proyección parcial. Excluye navegación, saltos y reintentos. No representa la factura.',
              ]
            : [
                'Faltan datos. Se necesitan tres días con reproducción en los siete días anteriores.',
              ],
        );
        block('Cloudflare · consulta del panel', [
          'Ida y vuelta · ' + roundTrip + ' ms',
          'Consultas y procesamiento en Pages · ' + (data.queryMs ?? '—') + ' ms',
        ]);
        block(
          'Proveedores con fallos repetidos · 30 días',
          [...providers]
            .filter(([, p]) => p.failures >= 3)
            .sort((a, b) => b[1].failures - a[1].failures)
            .map(([name, p]) => name + ' · ' + p.failures + ' errores'),
        );
        const counts = new Map();
        for (const item of live) counts.set(item.username, (counts.get(item.username) || 0) + 1);
        block(
          'Reproducciones simultáneas',
          [...counts]
            .filter(([, n]) => n > 1)
            .map(([name, n]) => name + ' · ' + n + ' reproducciones'),
        );
        block(
          'Mis permisos compartidos',
          (data.shares || []).map(
            (s) =>
              (data.users.find((u) => u.id === s.recipient_id)?.username || 'Cuenta retirada') +
              ' · ' +
              s.provider,
          ),
        );
        root.append(grid);
        const log = node('article');
        log.className = 'audit-log';
        log.append(node('h3', 'Acciones administrativas'));
        for (const e of data.history || [])
          log.append(
            node(
              'p',
              [new Date(e.created).toLocaleString('es-AR'), e.actor, e.action, e.target]
                .filter(Boolean)
                .join(' · '),
            ),
          );
        if (!data.history?.length) log.append(node('p', 'Sin acciones registradas'));
        root.append(log);
        if (restoreMetric)
          root.querySelector('.activity-chart select')?.focus({ preventScroll: true });
        else if (restoreTab)
          root
            .querySelector('.activity-chart [aria-pressed="true"]')
            ?.focus({ preventScroll: true });
        timer = env.setTimeout(() => load(index), refreshSeconds * 1000);
        return;
      }
      root.append(
        node(
          'p',
          'Cero indica sin límite. El consumo mensual es estimado y se reinicia el primer día del mes (Argentina).',
        ),
      );
      const global = node('article'),
        cap = node('input'),
        save = node('button', 'Guardar tope global'),
        msg = node('p');
      cap.type = 'number';
      cap.min = '0';
      cap.max = '1000000';
      cap.required = true;
      cap.value = String(data.globalGB || 0);
      cap.setAttribute('aria-label', 'GB mensuales entre todas las cuentas');
      global.append(
        node('h3', 'TorBox · todas las cuentas'),
        node('p', 'GB mensuales entre LatinoBrid y AIOStreams. 0 desactiva el límite global.'),
        cap,
        save,
        msg,
      );
      save.onclick = async () => {
        if (!valid() || !cap.reportValidity()) return;
        save.disabled = true;
        try {
          await request('admin/control', { action: 'global-torbox', gb: Number(cap.value) });
          msg.textContent = 'Tope global guardado';
        } catch (e) {
          msg.textContent = e.message;
        } finally {
          save.disabled = false;
        }
      };
      root.append(global);
      for (const u of data.users) {
        const box = accountControls({
          node,
          env,
          valid,
          request,
          u,
          data,
          onChange: (device) => {
            if (device !== undefined) void load(index);
          },
        });
        root.append(box);
      }
    } catch (e) {
      if (valid()) root.textContent = e.message;
    }
  }
  let selected = 0;
  doc.addEventListener('visibilitychange', () => {
    if (!dialog.open || selected !== 0 || !authorized()) return;
    if (doc.hidden) stop();
    else void load(0);
  });
  function select(index) {
    selected = index;
    stop();
    panes.forEach((p, i) => {
      p.hidden = i !== index;
      nav.children[i].setAttribute('aria-pressed', String(i === index));
    });
    dialog.scrollTop = 0;
    if (dialog.dataset.page) {
      env.window.scrollTo(0, 0);
      dialog.querySelector('h2').textContent = labels[index];
      env.window.history.replaceState(
        null,
        '',
        '#' + ['actividad', 'usuarios', 'dispositivos', 'configuracion'][index],
      );
    }
    if (index === 3) void editNotice();
    if (index === 1) return loadUsers();
    if (index === 0 || index === 2) {
      panes[index].textContent = 'Cargando…';
      void load(index);
    }
  }
  labels.forEach((label, i) => {
    const b = node('button', label);
    b.onclick = () => select(i);
    nav.append(b);
  });
  return () =>
    select(
      dialog.dataset.page
        ? Math.max(
            0,
            ['#actividad', '#usuarios', '#dispositivos', '#configuracion'].indexOf(
              env.window.location.hash,
            ),
          )
        : 0,
    );
}

export function accountControls({ node, env, valid, request, u, data, onChange }) {
  const box = node('article'),
    msg = node('p');
  msg.setAttribute('role', 'status');
  box.append(
    node('h3', u.username),
    node('p', 'Este mes · ' + ((u.used || 0) / 1e9).toFixed(2) + ' GB estimados'),
  );
  function field(text, value, max, container = box) {
    const label = node('label', text),
      input = node('input');
    input.type = 'number';
    input.min = '0';
    input.max = max;
    input.required = true;
    input.value = value;
    label.append(input);
    container.append(label);
    return input;
  }
  const simultaneous = field('Reproducciones simultáneas', u.simultaneous, 100),
    monthly = field('GB mensuales · todos los proveedores', u.monthly, 100000);
  const shared = node('div');
  shared.className = 'torbox-editor';
  const balance = node('p');
  const meter = node('progress');
  meter.setAttribute('aria-label', 'Cuota conjunta de ' + u.username);
  shared.append(
    node('strong', 'LatinoBrid + AIOStreams'),
    node('p', 'LatinoBrid · ' + gb(u.latinobrid) + ' / AIOStreams · ' + gb(u.aiostreams)),
    balance,
    meter,
  );
  const combined = field('Tope conjunto mensual (GB)', u.quotas?.torbox ?? 0, 100000, shared);
  shared.append(
    node(
      'small',
      'Un tope conjunto reemplaza los dos topes individuales. Con 0 vuelven a regir los individuales. El límite general sigue vigente.',
    ),
  );
  box.append(shared);
  function updateBalance() {
    balance.textContent = gb(u.torboxUsed) + ' usados · ' + remaining(u);
    meter.hidden = !u.quotas?.torbox;
    meter.max = (u.quotas?.torbox || 1) * 1e9;
    meter.value = u.torboxUsed || 0;
    balance.classList.toggle('quota-warning', nearTorbox(u));
  }
  updateBalance();
  const panel = node('details');
  panel.append(node('summary', 'GB mensuales por proveedor'));
  box.append(panel);
  const access = node('details');
  access.append(node('summary', 'Proveedores permitidos'));
  const switches = Object.entries(quotaProviders).map(([key, name]) => {
    const input = node('input'),
      label = node('label', name);
    input.type = 'checkbox';
    input.checked = !u.quotas?.blocked?.includes(key);
    label.append(input);
    access.append(label);
    return [key, input];
  });
  box.append(access);
  const fields = Object.entries(quotaProviders).map(([key, name]) => [
    key,
    field(name, u.quotas?.[key] ?? 0, 100000, panel),
  ]);
  function updateIndividual() {
    for (const [key, input] of fields)
      if (key === 'latinobrid' || key === 'aiostreams') input.disabled = Number(combined.value) > 0;
  }
  combined.oninput = updateIndividual;
  updateIndividual();
  fields.push(['torbox', combined]);
  function action(label, device) {
    const btn = node('button', label);
    btn.onclick = async () => {
      if (!valid()) return;
      if (
        device !== undefined &&
        !env.window.confirm(
          '¿Cerrar ' + (device ? 'esta sesión' : 'las otras sesiones') + ' de ' + u.username + '?',
        )
      )
        return;
      if (
        device === undefined &&
        (!simultaneous.reportValidity() ||
          !monthly.reportValidity() ||
          fields.some(([, input]) => !input.reportValidity()))
      )
        return;
      btn.disabled = true;
      try {
        const quotas = Object.fromEntries(fields.map(([key, input]) => [key, Number(input.value)]));
        quotas.blocked = switches.filter(([, input]) => !input.checked).map(([key]) => key);
        await request('admin/control', {
          id: u.id,
          ...(device !== undefined
            ? { action: 'logout', device }
            : {
                action: 'limits',
                quotas,
                simultaneous: Number(simultaneous.value),
                monthly: Number(monthly.value),
              }),
        });
        if (device === undefined) {
          u.quotas = quotas;
          updateBalance();
        }
        msg.textContent = device === undefined ? 'Límites guardados' : 'Sesión cerrada';
        if (valid()) onChange(device, Number(simultaneous.value), Number(monthly.value));
      } catch (e) {
        msg.textContent = e.message;
      } finally {
        btn.disabled = false;
      }
    };
    return btn;
  }
  box.append(action('Guardar límites'), msg);
  box.append(
    node(
      'small',
      '0 = sin límite. El consumo estimado se reinicia el primer día del mes en Argentina.',
    ),
  );
  const sessions = data.devices.filter((d) => d.id === u.id);
  box.append(node('h4', 'Sesiones abiertas · ' + sessions.length));
  for (const d of sessions) {
    const row = node(
      'p',
      d.label
        ? d.label + ' · ' + new Date(d.seen).toLocaleString('es-AR')
        : 'Dispositivo sin identificar',
    );
    if (d.current) row.append(' · Esta sesión');
    else if (d.device) row.append(action('Cerrar sesión', d.device));
    box.append(row);
  }
  if (sessions.some((s) => !s.current)) box.append(action('Cerrar otras sesiones', null));
  return box;
}
