// Drives the built page in a real browser: real mouse and key events, screenshots, error capture.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('test-output', { recursive: true })
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = [], requests = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text()) })
page.on('request', (r) => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
await page.addInitScript(() => { window.__test = true })
const shot = (n) => page.screenshot({ path: `test-output/${n}.png` })
const get = (f) => page.evaluate(f)
const step = async (name, fn) => { await fn(); console.log('ok  ' + name) }
const wait = (f) => page.waitForFunction(f, null, { timeout: 20000 })
try {
  // Opened straight from disk: proves it works offline with no server
  await page.goto(pathToFileURL(process.argv[2] ?? 'dist/index.html').href)
  await step('loads', async () => { await page.waitForSelector('#play:enabled', { timeout: 30000 }); await page.waitForTimeout(700); await shot('1-menu') })
  await step('play captures the mouse', async () => { await page.click('#play'); await wait(() => __game.mode === 'play') })
  await step('mouse turns the view', async () => {
    const a = await get(() => __game.input.yaw); await page.mouse.move(700, 360); await page.mouse.move(760, 340)
    assert.notEqual(await get(() => __game.input.yaw), a); await get(() => { __game.input.yaw = 0; __game.input.pitch = 0 })
  })
  await step('W moves, Space jumps, Shift dashes', async () => {
    const z = await get(() => __game.world.player.z)
    await page.keyboard.down('KeyW'); await wait(() => __game.world.player.z < 17); await page.keyboard.up('KeyW')
    assert.ok(await get(() => __game.world.player.z) < z)
    await page.keyboard.press('Space'); await wait(() => __game.world.player.y > 0.4)
    await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.player.dashCooldown > 0)
  })
  await step('firing hits a target and scores', async () => {
    await wait(() => __game.world.player.grounded)
    await get(() => { const g = __game; g.world.player.teleport(-3.5, 0.05, 8); g.input.yaw = 0; g.input.pitch = -0.08 })
    await page.mouse.down(); await wait(() => __game.world.stats.hits > 1); await shot('2-firing')
    await wait(() => __game.world.stats.kills > 0); await shot('3-kill'); await page.mouse.up()
  })
  await step('R reloads', async () => { await page.keyboard.press('KeyR'); await wait(() => __game.world.weapon.reloading > 0); await wait(() => __game.world.weapon.ammo === 30) })
  await step('platform view', async () => { await get(() => { const g = __game; g.world.player.teleport(-19, 3.05, -6); g.input.yaw = -1; g.input.pitch = -0.12 }); await page.waitForTimeout(500); await shot('4-platform') })
  await step('T opens tuning and a change sticks', async () => {
    await page.keyboard.press('KeyT'); await wait(() => __game.mode === 'tuning')
    await page.locator('#t-runSpeed').fill('14'); assert.equal(await get(() => __game.tuning.runSpeed), 14); await shot('5-tuning')
    await page.mouse.click(300, 300); await wait(() => __game.mode === 'play')
    await get(() => { document.exitPointerLock() }); await wait(() => __game.mode === 'menu')
    await page.click('#open-tuning'); await page.click('#t-reset'); await page.click('#t-close')
    assert.equal(await get(() => __game.tuning.runSpeed), 9.5)
  })
  await step('pause menu offers Continue', async () => { assert.equal(await page.textContent('#play'), 'Continue'); await shot('6-paused') })
  await step('stress test runs and reports', async () => {
    await get(() => __game.startBench(0.1)); await page.waitForTimeout(3000); await shot('7-stress')
    console.log('    draw calls', await get(() => __game.view.renderer.info.render.calls), 'triangles', await get(() => __game.view.renderer.info.render.triangles))
    await page.waitForSelector('#report:not([hidden])', { timeout: 60000 }); await page.waitForTimeout(300); await shot('8-report')
    console.log((await page.innerText('#r-list')).replace(/\n+/g, ' | ')); await page.click('#r-close')
  })
  await step('small window menu', async () => { await page.setViewportSize({ width: 720, height: 600 }); await page.waitForTimeout(300); await shot('9-small') })
  await step('no errors, no network requests', async () => { assert.deepEqual(errors, []); assert.deepEqual(requests, []) })
} catch (e) { await shot('failure'); console.error(e, errors); process.exitCode = 1 } finally { await browser.close() }
