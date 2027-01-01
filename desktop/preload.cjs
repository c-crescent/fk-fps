// What the game can ask of the app. The game's side is src/ui/desktop.ts
const { contextBridge, ipcRenderer } = require('electron')
ipcRenderer.on('free-mouse', () => { if (document.pointerLockElement) document.exitPointerLock() })
contextBridge.exposeInMainWorld('desktop', {
  version: () => ipcRenderer.invoke('version'),
  started: () => ipcRenderer.send('started'),
  onUpdate: (f) => { ipcRenderer.on('update', (_, found) => f(found)) },
  update: () => ipcRenderer.send('update'),
  full: () => ipcRenderer.send('full'),
  quit: () => ipcRenderer.send('quit'),
})
