/** Wąski most między stroną a procesem głównym (window.pdfDesk). Strona nie ma dostępu do Node. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, handler) {
  const listener = (_event, ...args) => handler(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('pdfDesk', {
  /** Strona gotowa; zwraca plik do otwarcia (z linii poleceń) albo null. */
  ready: () => ipcRenderer.invoke('pdf:ready').then((file) => file && window.dispatchEvent(new CustomEvent('pdfdesk-open', { detail: file }))),
  onOpenFile: (handler) => {
    const listener = (event) => handler(event.detail);
    window.addEventListener('pdfdesk-open', listener);
    return () => window.removeEventListener('pdfdesk-open', listener);
  },
  openDialog: () => ipcRenderer.invoke('pdf:open-dialog'),
  recentFiles: () => ipcRenderer.invoke('pdf:recent'),
  openRecent: (filePath) => ipcRenderer.invoke('pdf:open-recent', filePath),
  saveFile: (filePath, bytes) => ipcRenderer.invoke('pdf:save', filePath, bytes),
  saveAsDialog: (suggestedName, bytes) => ipcRenderer.invoke('pdf:save-as', suggestedName, bytes),
  /** Zapis eksportu do nowego pliku; nie zmienia ścieżki dokumentu w oknie. */
  exportDialog: (suggestedName, bytes) => ipcRenderer.invoke('pdf:export', suggestedName, bytes),
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file) || null; } catch { return null; }
  },
  setDirty: (dirty) => ipcRenderer.send('pdf:dirty', dirty),
  setTitle: (title) => ipcRenderer.send('pdf:title', title),
  onCommand: (handler) => subscribe('pdf:command', handler),
  /** Zamknięcie okna: handler pyta o niezapisane zmiany i zwraca true, gdy okno może się zamknąć. */
  onCloseRequest: (handler) => subscribe('pdf:close-request', async (channel) => {
    let ok = false;
    try { ok = await handler(); } finally { ipcRenderer.send(channel, ok); }
  }),
  defaultAppStatus: () => ipcRenderer.invoke('pdf:default-status'),
  makeDefault: () => ipcRenderer.invoke('pdf:make-default'),
});
