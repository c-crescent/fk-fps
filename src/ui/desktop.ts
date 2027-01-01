import { $ } from './dom'

/** What the desktop app offers, see desktop/preload.cjs. In a browser it is not there. */
interface Desktop {
  version(): Promise<string>
  /** Tells the app that this version works. Without it, the app goes back to an older one after two starts. */
  started(): void
  /** A newer version is ready to play, or needs a new install of the app. */
  onUpdate(f: (found: { version: string; app: boolean }) => void): void
  update(): void
  full(): void
  quit(): void
}

export function showDesktop(): void {
  // No element may have the id "desktop": browsers would put it in window.desktop
  const app = (window as { desktop?: Desktop }).desktop
  if (!app) return
  const name = (v: string) => v.replace(/^(\d+\.\d+)\.0$/, '$1'), update = $('app-update')
  void app.version().then((v) => { $('app-version').textContent = `Version ${name(v)}. Updates arrive by themselves.` })
  app.onUpdate(({ version, app: install }) => {
    update.textContent = install ? `Download the new app for ${name(version)}` : `Restart to play ${name(version)}`
    update.hidden = false
  })
  update.addEventListener('click', () => app.update())
  $('app-full').addEventListener('click', () => app.full())
  $('app-quit').addEventListener('click', () => app.quit())
  $('in-app').hidden = false
  app.started()
}
