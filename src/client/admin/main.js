import { createAccountAdmin } from '../features/account/admin.js';
import { createPasswords } from '../features/account/passwords.js';
import { createSourceHealth } from '../features/player/health.js';
import '../styles/00-base.css';
import '../styles/12-account.css';
import '../styles/13-account-admin.css';
import '../styles/17-passwords.css';
import '../styles/28-account-dashboard.css';
import '../styles/35-experience.css';
import '../styles/38-activity.css';
import './page.css';
import '../styles/43-dropdowns.css';

const gate = document.getElementById('gate');
let account;
function deny(message) {
  if (account) account.mode = 'locked';
  document.getElementById('admin-dialog')?.remove();
  gate.hidden = false;
  gate.textContent = message;
}
async function verify() {
  try {
    const response = await fetch('/api/account/session', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 401)
      return deny('Iniciá sesión en Frangaflix para acceder a la administración.');
    if (!response.ok) throw Error();
    const { user } = await response.json();
    if (user?.isAdmin !== true) return deny('Esta página está reservada a administradores.');
    if (account) {
      if (account.user.id !== user.id || account.mode !== 'account') location.reload();
      return;
    }
    gate.hidden = true;
    const health = createSourceHealth();
    account = {
      user,
      mode: 'account',
      ready: Promise.resolve(),
      flush: async () => true,
      refreshSession: verify,
    };
    createAccountAdmin({
      page: true,
      account,
      passwords: createPasswords(),
      diagnostics: () => health.readSources(),
    });
  } catch {
    deny('No se pudo verificar la sesión. Recargá la página para reintentar.');
  }
}
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void verify();
});
void verify();
