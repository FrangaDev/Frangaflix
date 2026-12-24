const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('frangaflixDesktop', {
  open: (values) => ipcRenderer.invoke('portable:open', values),
  status: (id) => ipcRenderer.invoke('portable:status', id),
  geometry: (id, geometry) => ipcRenderer.invoke('portable:geometry', id, geometry),
  command: (id, name, value) => ipcRenderer.invoke('portable:command', id, name, value),
  subtitles: (id, cues) => ipcRenderer.invoke('portable:subtitles', id, cues),
  close: (id) => ipcRenderer.invoke('portable:close', id),
  copyDiagnostic: (report) => ipcRenderer.invoke('portable:copy-diagnostic', report),
});
