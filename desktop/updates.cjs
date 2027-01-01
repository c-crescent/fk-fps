// Which version of the game to play, and getting newer ones. No Electron in here.
//
// The game is one HTML file, so the app updates itself by fetching a newer file from the GitHub
// releases: 10 MB instead of a whole new app, and no installer to run. The app around it stays as installed.
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

/** Goes up when a game needs something from the app that older apps do not have. Those then ask for a new install. */
const SHELL = 1
const RELEASES = 'https://github.com/c-crescent/fk-fps/releases'
/** How often a fetched game may start without reaching its menu before the app goes back to its own. */
const TRIES = 2

const isVersion = (v) => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v)
/** 0.4.0 is called 0.4. */
const short = (v) => v.replace(/^(\d+\.\d+)\.0$/, '$1')
function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}

class Updates {
  /** `own` is the game that came with the app: { version, file }. `dir` is where fetched ones go. */
  constructor(own, dir, releases = RELEASES) {
    this.own = own; this.dir = dir; this.releases = releases
    this.stateFile = path.join(dir, 'state.json')
    this.state = { version: null, tries: 0, bad: null }
    try {
      const s = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'))
      if (isVersion(s.version)) this.state.version = s.version
      if (isVersion(s.bad)) this.state.bad = s.bad
      if (Number.isInteger(s.tries)) this.state.tries = s.tries
    } catch { /* first start, or a damaged file: play the app's own game */ }
  }

  /** The game to play now. Call it once for each time the game loads. */
  pick() {
    const s = this.state
    if (s.version && s.tries >= TRIES) { s.bad = s.version; s.version = null }
    const file = s.version && this.file(s.version)
    if (file && newer(s.version, this.own.version) && fs.existsSync(file)) {
      s.tries++; this.save()
      return this.playing = { version: s.version, file }
    }
    s.version = null; s.tries = 0; this.save(); this.clean()
    return this.playing = this.own
  }

  /** The game reached its menu. */
  started() { if (this.state.version === this.playing.version && this.state.tries) { this.state.tries = 0; this.save() } }

  /** Looks for a newer game and fetches it. Returns { version, app }, where `app` means it needs a new install, or null. */
  async check() {
    const info = await (await this.get('latest/download/update.json', 20_000)).json()
    if (!isVersion(info.version) || !/^[0-9a-f]{64}$/.test(info.sha256)) throw new Error('The update file is damaged')
    const { version } = info
    if (!newer(version, this.playing.version) || version === this.state.bad) return null
    if (info.shell > SHELL) return { version, app: true }
    if (this.state.version !== version) {
      const game = Buffer.from(await (await this.get(`download/v${version}/fk-fps-${short(version)}.html`, 600_000)).arrayBuffer())
      if (createHash('sha256').update(game).digest('hex') !== info.sha256) throw new Error(`Version ${version} arrived damaged`)
      fs.mkdirSync(this.dir, { recursive: true })
      // Under another name first, so that a half-written file is never played
      fs.writeFileSync(this.file(version) + '.part', game)
      fs.renameSync(this.file(version) + '.part', this.file(version))
      this.state.version = version; this.state.tries = 0; this.save(); this.clean()
    }
    return { version, app: false }
  }

  async get(what, timeout) {
    const r = await fetch(`${this.releases}/${what}`, { signal: AbortSignal.timeout(timeout) })
    if (!r.ok) throw new Error(`${what}: ${r.status}`)
    return r
  }
  file(version) { return path.join(this.dir, `${version}.html`) }
  save() {
    fs.mkdirSync(this.dir, { recursive: true })
    fs.writeFileSync(this.stateFile + '.part', JSON.stringify(this.state))
    fs.renameSync(this.stateFile + '.part', this.stateFile)
  }
  /** Deletes fetched games that are neither played now nor next. */
  clean() {
    const keep = [this.state.version, this.playing?.version].map((v) => `${v}.html`)
    for (const f of fs.readdirSync(this.dir)) if (/\.html(\.part)?$/.test(f) && !keep.includes(f)) fs.rmSync(path.join(this.dir, f), { force: true })
  }
}
module.exports = { Updates, newer, short, SHELL, RELEASES }
