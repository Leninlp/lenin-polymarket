// Puente seguro: la interfaz solo puede llamar métodos permitidos del motor y escuchar sus avisos.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lenin', {
  call: (method, args) => ipcRenderer.invoke('api', method, args),
  on: handler => {
    const fn = (_e, channel, data) => handler(channel, data);
    ipcRenderer.on('push', fn);
    return () => ipcRenderer.removeListener('push', fn);
  },
});
