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
  let mode = 0;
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
      const data = await request(index === 2 ? 'admin/control?devices=1' : 'admin/control');
      if (!valid()) return;
      const restoreTab = root.querySelector('.activity-chart')?.contains(doc.activeElement);
      root.replaceChildren();
      if (index === 0) {
        const live = data.live ?? [];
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
          node('h3', 'Conectados'),
          node('p', [...connected].join(' · ') || 'Sin conexiones recientes'),
          node('h3', 'Reproduciendo ahora'),
          node(
            'p',
            live
              .map((u) => [u.username, u.title, u.provider].filter(Boolean).join(' · '))
              .join(' / ') || 'Sin actividad reciente',
          ),
          node(
            'small',
            'Actualización cada 30 s · Conexiones recientes (90 s) · Reproducción (75 s)',
          ),
        );
        root.append(
          chart(node, data, mode, (i) => {
            mode = i;
          }),
        );
        const alerts = consumptionAlerts(data.users);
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
        for (const type of ['movie', 'tv'])
          block(
            (type === 'tv' ? 'Series' : 'Películas') + ' · 30 días',
            data.top
              .filter((t) => t.type === type)
              .slice(0, 10)
              .map((t) => t.title + ' · ' + t.views),
          );
        block(
          'Errores · 30 días',
          (data.series || [])
            .filter((r) => r.day >= data.day - 29 && r.failures)
            .reverse()
            .slice(0, 60)
            .map(
              (e) =>
                new Date(e.day * 86400000).toLocaleDateString('es-AR', { timeZone: 'UTC' }) +
                ' · ' +
                e.provider +
                ' · ' +
                e.failures,
            ),
        );
        const providers = new Map();
        for (const r of data.series || []) {
          if (r.day < data.day - 29) continue;
          const p = providers.get(r.provider) || { seconds: 0, failures: 0 };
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
                name + ' · ' + (p.seconds / 3600).toFixed(1) + ' h · ' + p.failures + ' errores',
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
        if (restoreTab)
          root
            .querySelector('.activity-chart [aria-pressed="true"]')
            ?.focus({ preventScroll: true });
        timer = env.setTimeout(() => load(index), 30000);
        return;
      }
      root.append(
        node(
          'p',
          'Cero indica sin límite. El consumo mensual es estimado y se reinicia el primer día del mes (Argentina).',
        ),
      );
      for (const u of data.users) {
        const box = node('article'),
          msg = node('p');
        msg.setAttribute('role', 'status');
        box.append(
          node('h3', u.username),
          node('p', 'Este mes · ' + ((u.used || 0) / 1e9).toFixed(2) + ' GB estimados'),
        );
        function field(text, value, max) {
          const label = node('label', text),
            input = node('input');
          input.type = 'number';
          input.min = '0';
          input.max = max;
          input.required = true;
          input.value = value;
          label.append(input);
          box.append(label);
          return input;
        }
        const simultaneous = field('Reproducciones simultáneas', u.simultaneous, 100),
          monthly = field('GB mensuales', u.monthly, 100000);
        function action(label, device) {
          const btn = node('button', label);
          btn.onclick = async () => {
            if (!valid()) return;
            if (
              device !== undefined &&
              !env.window.confirm(
                '¿Cerrar ' +
                  (device ? 'esta sesión' : 'las otras sesiones') +
                  ' de ' +
                  u.username +
                  '?',
              )
            )
              return;
            if (
              device === undefined &&
              (!simultaneous.reportValidity() || !monthly.reportValidity())
            )
              return;
            btn.disabled = true;
            try {
              await request('admin/control', {
                id: u.id,
                ...(device !== undefined
                  ? { action: 'logout', device }
                  : {
                      action: 'limits',
                      simultaneous: Number(simultaneous.value),
                      monthly: Number(monthly.value),
                    }),
              });
              msg.textContent = 'Límites guardados';
              if (device !== undefined && valid()) void load(index);
            } catch (e) {
              msg.textContent = e.message;
            } finally {
              btn.disabled = false;
            }
          };
          return btn;
        }
        box.append(action('Guardar límites'), msg);
        const sessions = data.devices.filter((d) => d.id === u.id);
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
  return () => select(0);
}
