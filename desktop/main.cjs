// The desktop app: a window for the game's single HTML file, which it keeps up to date (updates.cjs).
const { app, BrowserWindow, ipcMain, Menu, protocol, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { Updates, RELEASES } = require('./updates.cjs')

// Laptops with two graphics chips would otherwise use the slow one
app.commandLine.appendSwitch('force_high_performance_gpu')
// The game always has this address, whichever file is behind it: that keeps saves and settings through updates
const GAME = 'game://fk-fps/'
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true } }])

const HOUR = 3_600_000
let win, updates, prefs = { full: true }

function main() {
  const prefsFile = path.join(app.getPath('userData'), 'window.json')
  try { prefs = { full: JSON.parse(fs.readFileSync(prefsFile, 'utf8')).full !== false } } catch { /* first start */ }

  const own = { version: app.getVersion(), file: path.join(__dirname, 'game', 'index.html') }
  // For check.mjs: updates may also come from this computer, and from nowhere else
  const local = app.commandLine.getSwitchValue('updates')
  updates = new Updates(own, path.join(app.getPath('userData'), 'games'), /^http:\/\/127\.0\.0\.1:\d+$/.test(local) ? local : RELEASES)

  let playing = updates.pick()
  protocol.handle('game', (request) => request.url === GAME
    ? new Response(fs.readFileSync(playing.file), { headers: { 'content-type': 'text/html; charset=utf-8' } })
    : new Response('', { status: 404 }))

  const ALLOWED = ['pointerLock', 'fullscreen', 'clipboard-sanitized-write']
  session.defaultSession.setPermissionRequestHandler((_, what, answer) => answer(ALLOWED.includes(what)))
  session.defaultSession.setPermissionCheckHandler((_, what) => ALLOWED.includes(what))

  // Without the usual menu, Ctrl+W and Ctrl+R do nothing
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 800, minHeight: 500, fullscreen: prefs.full, show: false, backgroundColor: '#101a29', title: 'fk-fps',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), spellcheck: false },
  })
  win.once('ready-to-show', () => win.show())
  const setFull = (full) => { win.setFullScreen(full); prefs.full = full; try { fs.writeFileSync(prefsFile, JSON.stringify(prefs)) } catch { /* asked again next time */ } }
  const page = win.webContents
  page.on('will-navigate', (e) => e.preventDefault())
  page.setWindowOpenHandler(() => ({ action: 'deny' }))
  page.on('before-input-event', (e, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat) return
    if (key.key === 'F11') { e.preventDefault(); setFull(!win.isFullScreen()) }
    // A browser frees the mouse on Esc by itself; an app has to
    if (key.key === 'Escape') page.send('free-mouse')
  })

  let found = null, busy = false
  const check = async () => {
    if (busy) return
    busy = true
    try { found = await updates.check() ?? found } catch (e) { console.warn('No update:', e.message) }
    busy = false
    if (found && !win.isDestroyed()) page.send('update', found)
  }
  ipcMain.handle('version', () => playing.version)
  ipcMain.on('started', () => { updates.started(); void check() })
  ipcMain.on('update', () => {
    if (!found) return
    if (found.app) { void shell.openExternal(`${RELEASES}/latest`); return }
    found = null; playing = updates.pick(); page.reload()
  })
  ipcMain.on('full', () => setFull(!win.isFullScreen()))
  ipcMain.on('quit', () => app.quit())
  // Also when a game does not get as far as its menu, so that a fixed one can still arrive
  setTimeout(check, 30_000); setInterval(check, HOUR)
  void win.loadURL(GAME)
}

// Two windows would overwrite each other's saves
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(main)
}
