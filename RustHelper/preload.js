const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('rusthelper', {
  list: table => ipcRenderer.invoke('list', table),
  addPlayer: p => ipcRenderer.invoke('add-player', p),
  addServer: s => ipcRenderer.invoke('add-server', s),
  addRaid: r => ipcRenderer.invoke('add-raid', r),
  addMarker: m => ipcRenderer.invoke('add-marker', m),
  remove: (table,id) => ipcRenderer.invoke('delete', {table,id}),
  toggleTeam: id => ipcRenderer.invoke('toggle-team', id),
  openExternal: url => ipcRenderer.invoke('open-external', url)
});
