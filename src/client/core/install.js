// El navegador gestiona la instalación desde su propia interfaz.
export function mountInstall({ navigator }) {
  navigator.serviceWorker?.register('/sw.js').catch(() => {});
}
