// Starts the packaged app and takes it through updates from a server on this computer. Run `npm run pack` first.
// Talks to the app through Chromium's debugging port, so it needs nothing installed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const EXE = { win32: 'out/win-unpacked/fk-fps.exe', linux: 'out/linux-unpacked/fk-fps-desktop' }[process.platform]
const game = readFileSync(here('game/index.html'), 'utf8'), { version: own } = JSON.parse(readFileSync(here('../package.json'), 'utf8'))
const data = mkdtempSync(join(tmpdir(), 'fk-fps-')), PORT = 9377
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// The release that the app finds: { version, html, sha256?, shell? }
let release = null
const server = createServer((q, s) => {
  if (release && q.url === '/latest/download/update.json') s.end(JSON.stringify({ version: release.version, sha256: release.sha256 ?? createHash('sha256').update(release.html).digest('hex'), shell: release.shell ?? 1 }))
  else if (release && q.url === `/download/v${release.version}/fk-fps-${release.version}.html`) s.end(release.html)
  else s.writeHead(404).end()
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

/** Starts the app; the result runs code in its page. */
async function start() {
  const child = spawn(here(EXE), [`--user-data-dir=${data}`, `--updates=http://127.0.0.1:${server.address().port}`, `--remote-debugging-port=${PORT}`, '--enable-unsafe-swiftshader', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { stdio: 'inherit' })
  const gone = new Promise((r) => child.on('exit', r))
  let target
  for (let i = 0; !target; i++) {
    if (i > 120) throw new Error('The app did not open a window')
    await sleep(500)
    target = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page' && t.url.startsWith('game:'))).catch(() => null)
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(); let n = 0
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no })
  ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id) }
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
  const run = async (expression) => {
    const d = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (d.error || d.result.exceptionDetails) throw new Error(JSON.stringify(d.error ?? d.result.exceptionDetails))
    return d.result.result.value
  }
  const until = async (expression, seconds = 60) => {
    for (let i = 0; i < seconds * 4; i++) { if (await run(expression).catch(() => false)) return; await sleep(250) }
    throw new Error(`Waited in vain for ${expression}; the status is "${await run("document.getElementById('status')?.textContent")}"`)
  }
  const quit = async () => { void send('Browser.close'); await Promise.race([gone, sleep(15000).then(() => child.kill())]); await gone; ws.close() }
  return { run, until, quit, send }
}
const text = (id) => `document.getElementById('${id}').textContent`
const READY = `document.getElementById('status')?.textContent === 'Ready'`, OFFER = `!document.getElementById('app-update').hidden`
const version = (v) => `${text('app-version')}.startsWith('Version ${v.replace(/^(\d+\.\d+)\.0$/, '$1')}. ')`
const fetched = () => JSON.parse(readFileSync(join(data, 'games/state.json'), 'utf8'))
const step = async (name, f) => { await f(); console.log(`ok  ${name}`) }

try {
  let app = await start()
  await step('starts with its own game, without a release to find', async () => {
    await app.until(READY); await app.until(version(own)); assert.equal(await app.run(OFFER), false)
    await app.run(`localStorage.setItem('gray-room:unlocks', '["tinker"]')`)
    await app.run(`document.getElementById('play').click()`); await app.until(`document.pointerLockElement?.id === 'game'`)
    await app.run('document.exitPointerLock()')
    const { result } = await app.send('Page.captureScreenshot'); writeFileSync(here('out/check.png'), Buffer.from(result.data, 'base64'))
    await app.quit()
  })
  release = { version: '77.1.1', html: game.replace('<title>fk-fps', '<title>newer') }
  app = await start()
  await step('fetches a newer game, and plays it after one click with the saves kept', async () => {
    await app.until(OFFER); assert.equal(await app.run(text('app-update')), 'Restart to play 77.1.1'); assert.equal(await app.run('document.title'), 'fk-fps')
    await app.run(`document.getElementById('app-update').click()`)
    await app.until(`document.title === 'newer' && ${READY}`); await app.until(version('77.1.1'))
    assert.equal(await app.run(`localStorage.getItem('gray-room:unlocks')`), '["tinker"]'); await app.quit()
  })
  release = null
  app = await start()
  await step('keeps the newer game without a connection', async () => {
    await app.until(READY); await app.until(version('77.1.1')); assert.equal(await app.run(`localStorage.getItem('gray-room:unlocks')`), '["tinker"]'); await app.quit()
  })
  release = { version: '77.1.2', html: game, sha256: '0'.repeat(64) }
  app = await start()
  await step('refuses a file that does not match', async () => {
    await app.until(READY); await sleep(3000); assert.equal(await app.run(OFFER), false); assert.equal(existsSync(join(data, 'games/77.1.2.html')), false); await app.quit()
  })
  release = { version: '77.1.3', html: game, shell: 99 }
  app = await start()
  await step('asks for a new install when the game needs one', async () => { await app.until(OFFER); assert.equal(await app.run(text('app-update')), 'Download the new app for 77.1.3'); await app.quit() })
  release = { version: '77.1.4', html: '<title>broken</title>' }
  app = await start(); await app.until(OFFER); await app.quit()
  await step('goes back to its own game when a fetched one fails twice, and does not fetch it again', async () => {
    for (let i = 0; i < 2; i++) { app = await start(); await app.until(`document.title === 'broken'`); await app.quit() }
    app = await start(); await app.until(READY); await app.until(version(own)); await sleep(2000)
    assert.equal(await app.run(OFFER), false); assert.equal(fetched().bad, '77.1.4')
    release = { version: '77.1.5', html: game }; await app.quit()
    app = await start(); await app.until(OFFER); await app.quit()
  })
} finally {
  server.close()
  try { rmSync(data, { recursive: true, force: true }) } catch { /* Windows may still hold a file */ }
}
process.exit(0)
