const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('frangaflixDesktop', {
  open: (values) => ipcRenderer.invoke('portable:open', values),
  status: (id) => ipcRenderer.invoke('portable:status', id),
  close: (id) => ipcRenderer.invoke('portable:close', id),
});
