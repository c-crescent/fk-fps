// Usage: browser-check.mjs [range|fight|run|saves|settings]. Without an argument, runs all five, at most three at once.
// Drives the built page in a real browser: real mouse and key events, screenshots, error capture.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('test-output', { recursive: true })
const part = process.argv[2]
if (!part) {
  const { spawn } = await import('node:child_process')
  const parts = ['range', 'fight', 'run', 'saves', 'settings'], codes = []
  // With a fourth, the long waves of 'run' take over 20 seconds on a 4-core machine and time out
  await Promise.all([1, 2, 3].map(async () => { for (let p; (p = parts.shift());) codes.push(await new Promise((r) => spawn(process.execPath, [process.argv[1], p], { stdio: 'inherit' }).on('exit', r))) }))
  process.exit(codes.some(Boolean) ? 1 : 0)
}
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = [], requests = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text()) })
page.on('request', (r) => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
await page.addInitScript(() => { window.__test = true })
const shot = (n) => page.screenshot({ path: `test-output/${part}-${n}.png` })
const get = (f) => page.evaluate(f)
const step = async (name, fn) => { await fn(); console.log(`ok  ${part}: ${name}`) }
/** The music has reached this moment of its song. */
const heard = (moment) => wait((m) => __game.sound.song?.moment === m, moment)
// Waves are long, and without a graphics card the page runs at a third of its speed
const wait = (f, arg = null) => page.waitForFunction(f, arg, { timeout: 60000 })
try {
  // Opened straight from disk: proves it works offline with no server
  await page.goto(pathToFileURL('dist/index.html').href)
  await step('loads', async () => { await page.waitForSelector('#play:enabled', { timeout: 30000 }); await page.waitForTimeout(700); await shot('1-menu') })
  if (part === 'range') {
  await step('only Vector is open, and the testing tools are in the debug menu', async () => {
    const locked = () => page.locator('#kits button:disabled').count()
    assert.equal(await locked(), 3); for (const id of ['deadeye', 'reaver', 'tinker']) assert.match(await page.innerText(`[data-kit=${id}]`), /Each Kestrel you destroy unlocks a random class/)
    for (const id of ['range', 'open-tuning', 's-weapon', 's-room', 'bench-buttons']) assert.equal(await page.isVisible(`#${id}`), false)
    await page.click('#open-debug'); await shot('1b-debug'); assert.equal(await page.isVisible('#s-room'), true)
    for (const left of [2, 1]) { await page.click('#unlock-next'); assert.equal(await locked(), left) } await page.click('#unlock-next'); assert.equal(await locked(), 0); await page.click('[data-kit=reaver]')
    await page.click('#lock-kits'); assert.equal(await locked(), 3); assert.equal(await page.getAttribute('[data-kit=vector]', 'aria-pressed'), 'true')
    await page.check('#s-all-kits'); assert.equal(await locked(), 0)
    await page.click('#open-debug'); assert.equal(await locked(), 3); await page.click('#open-debug'); assert.equal(await locked(), 0)
    await page.reload(); await page.waitForSelector('#play:enabled', { timeout: 30000 }); assert.equal(await page.isVisible('#range'), true); assert.equal(await locked(), 0)
  })
  await step('dark by default; the look switches at once and is kept', async () => {
    const sky = () => get(() => __game.view.scene.background.getHexString()), theme = () => get(() => document.documentElement.dataset.theme)
    assert.equal(await theme(), 'dark'); const dark = await sky(); await page.click('#tab-settings')
    await page.click('#themes [data-theme=light]'); assert.equal(await sky(), 'dfe5e6'); await page.waitForTimeout(200); await shot('1c-light')
    await page.reload(); await page.waitForSelector('#play:enabled', { timeout: 30000 }); assert.equal(await theme(), 'light'); assert.equal(await sky(), 'dfe5e6')
    await page.click('#tab-settings'); await page.click('#themes [data-theme=dark]'); assert.equal(await sky(), dark)
    assert.equal(await sky(), dark); await page.click('#tab-controls')
  })
  await step('play captures the mouse', async () => { await page.click('#range'); await wait(() => __game.mode === 'play') })
  await step('mouse turns the view', async () => {
    const a = await get(() => __game.input.yaw); await page.mouse.move(700, 360); await page.mouse.move(760, 340)
    assert.notEqual(await get(() => __game.input.yaw), a); await get(() => { __game.input.yaw = 0; __game.input.pitch = 0 })
  })
  await step('W moves, Space jumps, Shift dashes', async () => {
    const z = await get(() => __game.world.player.z)
    await page.keyboard.down('KeyW'); await wait(() => __game.world.player.z < 17); await page.keyboard.up('KeyW')
    assert.ok(await get(() => __game.world.player.z) < z)
    await page.keyboard.press('Space'); await wait(() => __game.world.player.y > 0.4)
    await wait(() => __game.world.player.grounded); await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.player.dashJumpCooldown > 0)
  })
  await step('firing hits a target and scores', async () => {
    await wait(() => __game.world.player.grounded)
    await get(() => { const g = __game; g.world.player.teleport(-3.5, 0.05, 8); g.input.yaw = 0; g.input.pitch = -0.08 })
    await page.mouse.down(); await wait(() => __game.world.stats.hits > 1); await shot('2-firing')
    await wait(() => __game.world.stats.kills > 0); await shot('3-kill'); await page.mouse.up()
  })
  await step('R reloads', async () => { await page.keyboard.press('KeyR'); await wait(() => __game.world.weapon.reloading > 0); await wait(() => document.querySelector('#cross.reloading') && document.querySelector('#reticle [data-row=reload][data-level=busy]')); await wait(() => __game.world.weapon.ammo === 30); await wait(() => !document.querySelector('#cross.reloading')) })
  await step('a chosen rifle upgrade starts the range, and the right mouse button uses it', async () => {
    await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu')
    await page.selectOption('#s-weapon', 'railgun railPierce'); await page.selectOption('#s-movement', 'jetPack jetHover'); await page.selectOption('#s-special', 'cluster clusterCharge'); await page.click('#range'); await wait(() => __game.mode === 'play' && !!__game.world.fight)
    await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu'); await page.click('#range'); await wait(() => __game.mode === 'play' && !__game.world.fight)
    await get(() => { __game.world.rifle.charge = 1 }); await page.waitForTimeout(300); assert.equal(await page.innerText('#alt span'), 'Railgun'); assert.equal(await page.innerText('#dash span'), 'Jet Pack'); assert.equal(await page.innerText('#special span'), 'Cluster 2')
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); await wait(() => __game.world.rifle.charge === 0)
    assert.equal(await get(() => __game.world.player.dashTimer), 0)
    await page.keyboard.down('ShiftLeft'); await wait(() => __game.world.player.y > 2); await shot('3b-jet'); await page.keyboard.up('ShiftLeft'); await wait(() => __game.world.player.grounded)
  })
  await step('Missile Volley: hold and sweep to mark, let go to fire', async () => {
    const menu = async () => { await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu') }
    await menu(); await page.selectOption('#s-weapon', 'lockOn lockVolley'); await page.click('#range'); await wait(() => __game.mode === 'play' && !!__game.world.fight)
    // Two small machines and a big one, standing still
    await get(() => { const { world: w, input } = __game, f = w.fight, p = w.player; f.nextIn(1e9); p.teleport(0, 0.05, 24); input.yaw = 0.3; input.pitch = 0; [[f.scrappers[0], -4], [f.gunners[0], 0], [f.stompers[0], 5]].forEach(([m, x]) => { m.spawn(x, 0, 11, w.tuning); m.state = 'recover'; m.time = 0; m.step = () => {} }) })
    assert.equal(await page.innerText('#alt span'), 'Volley'); await page.mouse.down({ button: 'right' })
    for (const yaw of [0.3, 0, -0.37]) { await get(`__game.input.yaw = ${yaw}`); await wait((n) => __game.world.rifle.marks.length > n, [0.3, 0, -0.37].indexOf(yaw)) }
    await wait(() => __game.world.rifle.salvo.count === 6); assert.equal(await get(() => document.querySelector('#reticle [data-row=volley]').dataset.level), 'ready'); await get(() => { __game.input.yaw = 0 }); await page.waitForTimeout(300); await shot('3c-marks')
    await page.mouse.up({ button: 'right' }); await wait(() => __game.world.rifle.salvo.missiles.filter((m) => m.on).length > 2); await shot('3d-missiles')
    await wait(() => __game.world.rifle.cooldown > 0); assert.equal(await get(() => __game.world.stats.kills), 2)
    await menu(); await page.selectOption('#s-weapon', ''); await page.click('#range'); await wait(() => __game.mode === 'play' && !__game.world.fight)
  })
  await step('Deadeye: one shot per click, a roll, a second revolver, and no Vector upgrades', async () => {
    const menu = async () => { await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu') }
    // Alternates between a fight and the range, so it goes there and back
    const again = async () => { await page.click('#range'); await wait(() => __game.mode === 'play' && !!__game.world.fight); await menu(); await page.click('#range'); await wait(() => __game.mode === 'play' && !__game.world.fight) }
    await menu(); await page.click('[data-kit=deadeye]'); await shot('4a-deadeye-menu'); assert.equal(await page.locator('#s-weapon option').count(), 13); assert.equal(await page.innerText('#weapon-name'), 'Try a revolver'); assert.equal(await page.locator('#s-special option').count(), 13); assert.equal(await page.innerText('#special-try'), 'Try a dual wield'); assert.equal(await page.isVisible('#s-movement'), true); assert.equal(await page.locator('#s-movement option').count(), 13); assert.equal(await page.inputValue('#s-weapon'), '')
    await again(); assert.equal(await page.innerText('#rounds'), '6'); assert.equal(await page.innerText('#dash span'), 'Roll'); assert.equal(await page.innerText('#special span'), 'Dual Wield'); assert.equal(await page.isVisible('#alt'), false)
    await get(() => { const g = __game; g.world.player.teleport(-3.5, 0.05, 8); g.input.yaw = 0; g.input.pitch = -0.08 }); await page.waitForTimeout(300); await shot('4b-revolver')
    await page.mouse.down(); await wait(() => __game.world.stats.shots === 1); await page.waitForTimeout(700); assert.equal(await get(() => __game.world.stats.shots), 1); await page.mouse.up()
    await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.player.moves.stock === 0)
    await page.keyboard.press('KeyQ'); await wait(() => __game.world.weapon.guns === 2); await page.mouse.down(); await wait(() => __game.world.stats.shots >= 4); await shot('4c-dual'); await page.mouse.up()
    await wait(() => __game.world.weapon.guns === 1)
    const stand = () => get(() => { const g = __game; g.world.player.teleport(-3.5, 0.05, 8); g.input.yaw = 0; g.input.pitch = -0.08 })
    await menu(); await page.selectOption('#s-weapon', 'sniper sniperCharge'); await again(); await stand(); await page.waitForTimeout(300); await shot('4d-sniper')
    await page.mouse.down({ button: 'right' }); await wait(() => __game.world.rifle.charge === 1 && __game.input.zoom === 2.5); await shot('4e-scope'); assert.equal(await page.innerText('#alt span'), 'Charge')
    await page.mouse.down(); await page.mouse.up(); await wait(() => __game.world.rifle.charge < 1); await page.mouse.up({ button: 'right' }); await wait(() => __game.input.zoom === 1)
    await menu(); await page.selectOption('#s-weapon', 'fanning fanRicochet'); await again(); await stand(); await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); await wait(() => __game.world.stats.shots === 6); await shot('4f-fan')
    await menu(); await page.selectOption('#s-weapon', 'golden goldSilver'); await again(); await stand(); await get(() => { __game.world.weapon.chambers.set(6, 'gold') }); await page.mouse.down(); await page.mouse.up(); await wait(() => __game.world.weapon.known === 'silver'); await page.waitForTimeout(100); await shot('4g-gold'); assert.match(await get(() => document.querySelector('#ammo').className), /silver/)
    // Aiming with both guns: a click switches it on, Q fans, and with the setting it has to be held
    const right = async () => { await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }) }
    await menu(); await page.selectOption('#s-weapon', 'fanning'); await page.selectOption('#s-special', 'ads adsPierce'); await again(); await stand(); await page.keyboard.press('KeyQ'); await wait(() => __game.world.weapon.guns === 2)
    await right(); await wait(() => __game.world.dual.aim === 1 && __game.input.zoom > 1.3); await page.waitForTimeout(200); await shot('4h-ads'); assert.equal(await page.innerText('#alt span'), 'Aim'); assert.equal(await page.innerText('#special span'), 'Fanning'); assert.equal(await get(() => __game.world.stats.shots), 0)
    await page.keyboard.press('KeyQ'); await wait(() => __game.world.stats.shots === 12); await wait(() => __game.world.weapon.guns === 1 && __game.input.zoom === 1)
    await menu(); await page.selectOption('#s-weapon', ''); await page.click('#tab-settings'); await page.check('#s-hold'); await again(); await stand(); await page.keyboard.press('KeyQ'); await wait(() => __game.world.weapon.guns === 2)
    await page.mouse.down({ button: 'right' }); await wait(() => __game.world.dual.aim === 1); await page.mouse.up({ button: 'right' }); await wait(() => __game.world.dual.aim === 0)
    await menu(); await page.uncheck('#s-hold'); await page.selectOption('#s-special', 'adaptive adaptFire'); await page.click('#range'); await wait(() => __game.mode === 'play' && !!__game.world.fight)
    await get(() => { const w = __game.world, p = w.player; w.fight.nextIn(1e9); [-3, 0, 3].forEach((x, i) => { const m = w.fight.scrappers[i]; m.spawn(p.x + x, p.y, p.z - 8, w.tuning); m.hp = m.maxHp = 1e6; m.fireFor = i < 2 ? 1e3 : 0; m.shockFor = i > 0 ? 1e3 : 0; m.slowFor = 1e3; m.time = 1; m.step = () => {} }); __game.input.yaw = 0; __game.input.pitch = -0.08 })
    await page.keyboard.press('KeyQ'); await wait(() => __game.world.weapon.guns === 2); await page.mouse.down(); await wait(() => __game.world.stats.shots >= 3); await shot('4i-adaptive'); await page.mouse.up()
    // The roll's own upgrades: a flash that stuns, and a slam that throws small machines up
    const crowd = () => get(() => { const w = __game.world, p = w.player; w.fight.nextIn(1e9); for (const m of w.fight.machines) if (m.alive) m.damage(1e9); [-2.5, 0, 2.5].forEach((x, i) => { const m = w.fight.scrappers[i]; m.spawn(p.x + x, p.y, p.z - 3.5, w.tuning); m.hp = m.maxHp = 1e6; m.time = 1; m.step = () => {} }); __game.input.yaw = 0; __game.input.pitch = -0.15 })
    const next = async (nodes) => { await menu(); await page.selectOption('#s-movement', nodes); await page.click('#range'); await wait(() => __game.mode === 'play' && !__game.world.fight); await menu(); await page.click('#range'); await wait(() => __game.mode === 'play' && !!__game.world.fight); await crowd() }
    await next('rollTwo rollFlash'); assert.equal(await page.innerText('#dash span'), 'Roll 2'); await page.keyboard.down('KeyS'); await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.fight.scrappers[0].stunFor > 0); await page.keyboard.up('KeyS'); await page.waitForTimeout(150); await shot('4j-flash')
    await next('slam slamLaunch'); await page.keyboard.press('Space'); await wait(() => __game.world.player.y > 0.6); await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.fight.scrappers[1].helpless && __game.world.fight.scrappers[1].y > 0.5); await shot('4k-slam')
    await menu(); await page.selectOption('#s-movement', ''); await page.click('#range'); await wait(() => __game.mode === 'play' && !__game.world.fight)
    await menu(); await page.click('[data-kit=vector]'); await again(); assert.equal(await page.innerText('#mag' + 'size'), '/ 30')
  })
  await step('Reaver: a shotgun, Blink and Reap, and its own upgrades', async () => {
    const menu = async () => { await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu') }
    const again = async () => { await page.click('#range'); await wait(() => __game.mode === 'play' && !!__game.world.fight); await menu(); await page.click('#range'); await wait(() => __game.mode === 'play' && !__game.world.fight) }
    const stand = () => get(() => { const g = __game; g.world.player.teleport(-3.5, 0.05, 8); g.input.yaw = 0; g.input.pitch = -0.08 })
    await menu(); await page.click('[data-kit=reaver]'); await shot('4j-reaver-menu'); for (const tree of ['weapon', 'movement', 'special']) assert.equal(await page.locator(`#s-${tree} option`).count(), 13)
    await again(); await stand(); assert.equal(await page.innerText('#rounds'), '6'); assert.equal(await page.innerText('#dash span'), 'Blink'); assert.equal(await page.innerText('#special span'), 'Reap'); assert.equal(await page.isVisible('#alt'), false); await page.waitForTimeout(300); await shot('4k-shotgun')
    await page.mouse.down(); await wait(() => __game.world.stats.shots >= 1); await shot('4l-shot'); await page.mouse.up()
    await page.keyboard.press('KeyQ'); await wait(() => __game.world.reap.active > 0); await page.waitForTimeout(300); await shot('4m-reap')
    const z = await get(() => __game.world.player.z); await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.player.moves.stock === 0); assert.ok(z - await get(() => __game.world.player.z) > 3)
    const right = (down) => page.mouse[down ? 'down' : 'up']({ button: 'right' })
    await menu(); await page.selectOption('#s-weapon', 'shield shieldThrow'); await page.selectOption('#s-movement', 'tracer tracerDecoy'); await again(); await stand(); assert.equal(await page.innerText('#alt span'), 'Shield')
    await right(true); await wait(() => __game.world.rifle.arm.up); await page.waitForTimeout(400); await shot('4n-shield'); await page.mouse.down(); await page.mouse.up(); await wait(() => __game.world.rifle.arm.disc); await right(false); await wait(() => __game.world.rifle.arm.usable && __game.world.rifle.arm.wait > 0); await wait(() => document.querySelector('#reticle [data-row=trick]'))
    await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.player.moves.tracer); await page.waitForTimeout(200); await shot('4o-tracer'); await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.player.lure.left > 0)
    await menu(); await page.selectOption('#s-weapon', 'sword swordDash'); await again(); await stand(); await page.keyboard.press('Digit2'); await wait(() => __game.world.rifle.arm.out); await page.mouse.down(); await wait(() => __game.world.rifle.arm.since < 0.2); await shot('4p-sword'); await page.mouse.up(); assert.equal(await page.innerText('#alt span'), 'Dash Cut'); await right(true); await wait(() => __game.world.rifle.arm.wait > 0); await right(false); await page.keyboard.press('Digit1'); await wait(() => !__game.world.rifle.arm.out)
    await menu(); await page.selectOption('#s-weapon', 'double doubleToss'); await again(); await stand(); await wait(() => document.querySelector('#rounds').innerText === '6 | 6'); assert.equal(await page.innerText('#rounds'), '6 | 6'); await right(true); await wait(() => __game.world.weapon.twin.ammo < 6); await right(false); await page.waitForTimeout(300); await shot('4q-double')
    await page.keyboard.press('KeyR'); await wait(() => __game.world.weapon.twin.reloading > 0); await wait(() => document.querySelector('#rounds').innerText === '6 | 6')
    await menu(); await page.click('[data-kit=vector]'); await again()
  })
  await step('Tinker: a flamethrower with fuel, a turret, a drone and a hammer', async () => {
    const menu = async () => { await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu') }
    const again = async () => { await page.click('#range'); await wait(() => __game.mode === 'play' && !!__game.world.fight); await menu(); await page.click('#range'); await wait(() => __game.mode === 'play' && !__game.world.fight) }
    const stand = () => get(() => { const g = __game; g.world.player.teleport(-3.5, 0.05, 8); g.input.yaw = 0; g.input.pitch = -0.08 })
    await menu(); await page.click('[data-kit=tinker]'); await shot('4r-tinker-menu'); assert.match(await page.innerText('#shift-does'), /drone/); for (const tree of ['weapon', 'movement', 'special']) assert.equal(await page.locator(`#s-${tree} option`).count(), 13)
    for (const tree of ['weapon', 'movement', 'special']) await page.selectOption(`#s-${tree}`, ''); await again(); await stand(); assert.equal(await page.innerText('#rounds'), '100'); assert.equal(await page.innerText('#dash span'), 'Drone'); assert.equal(await page.innerText('#special span'), 'Turret'); assert.equal(await page.isVisible('#slots'), false)
    await page.mouse.down(); await wait(() => __game.world.weapon.ammo < 70); await shot('4s-flame'); await page.mouse.up(); await wait(() => document.querySelector('#rounds').innerText === '100'); assert.equal(await get(() => __game.world.weapon.reloading), 0)
    await get(() => { __game.input.pitch = -0.3 }); await page.keyboard.press('KeyQ'); await wait(() => __game.world.turrets.items[0].state === 'on'); await get(() => { __game.input.pitch = 0 }); await page.waitForTimeout(300); await shot('4t-turret')
    // Targets on rails slide away between aiming and the key on a slow computer, so it may take a second press
    const aim = () => get(() => { const g = __game, p = g.world.player, t = g.world.targets.filter((i) => i.alive).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; t.hp = 1e6; g.input.yaw = Math.atan2(p.x - t.x, p.z - t.z) })
    await wait(() => __game.world.targets.some((t) => t.alive)); for (let i = 0; i < 6 && !await get(() => __game.world.drones.busy); i++) { await aim(); await page.keyboard.press('ShiftLeft'); await page.waitForTimeout(250) }
    await wait(() => __game.world.drones.busy); assert.equal(await page.innerText('#dash span'), 'Drone attacking'); await wait(() => document.querySelector('#reticle [data-row=run]')); await shot('4u-order')
    await menu(); await page.selectOption('#s-weapon', 'repair repairBoost'); await again(); assert.match(await page.innerText('#slots'), /Flamethrower[^]*Hammer/); await page.keyboard.press('Digit2'); await wait(() => __game.world.rifle.hammer.out); await page.mouse.down(); await wait(() => __game.world.rifle.hammer.since < 0.3); await shot('4v-hammer'); await page.mouse.up()
    await menu(); await page.selectOption('#s-weapon', ''); await page.click('[data-kit=vector]'); await again()
  })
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
  await step('every rifle sound loads, equally loud, and the choice is kept', async () => {
    await page.click('#tab-settings')
    const ids = await page.locator('#s-gun option').evaluateAll((all) => all.map((o) => o.value)); assert.equal(ids.length, 9); assert.equal(await page.inputValue('#s-gun'), 'heavy')
    for (const id of ids) {
      await page.selectOption('#s-gun', id)
      const loud = await page.evaluate((g) => __game.sound.guns.get(g).map((b) => { const d = b.getChannelData(0); let s = 0; for (let i = 0; i < 3969; i++) s += d[i] ** 2; return Math.sqrt(s / 3969) }), id)
      console.log(`    ${id}: ${loud.map((l) => l.toFixed(2)).join(' ')}`); for (const l of loud) assert.ok(l > 0.18 && l < 0.4, `${id} ${l}`)
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gray-room:v1')).settings.rifleSound), id)
    }
    await page.waitForTimeout(300); await shot('10-sounds')
  })
  await step('small window menu', async () => { await page.setViewportSize({ width: 720, height: 600 }); await page.waitForTimeout(300); await shot('9-small') })
  } else if (part === 'fight') {
  await step('Fight starts a wave', async () => {
    await page.click('#play'); await wait(() => __game.mode === 'play' && !!__game.world.fight)
    await wait(() => __game.world.fight.wave === 1 && __game.world.fight.aliveCount >= 3); await shot('2-wave')
  })
  await step('the music plays, and is quieter while paused', async () => {
    const level = () => get(() => __game.sound.song.room.gain.value)
    await heard('wave'); await wait(() => { const s = __game.sound.song; window.__tap ??= (() => { const a = s.ctx.createAnalyser(); s.volume.connect(a); return a })(); const d = new Float32Array(2048); __tap.getFloatTimeDomainData(d); return d.some((x) => Math.abs(x) > 0.02) })
    assert.ok(await level() > 0.9); await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu' && __game.sound.song.room.gain.value < 0.45); await heard('wave')
    await page.click('#play'); await wait(() => __game.mode === 'play' && __game.sound.song.room.gain.value > 0.9)
  })
  await step('scrappers arrive, wind up and hurt', async () => {
    await wait(() => __game.world.fight.scrappers.some((s) => s.state === 'windup'))
    await get(() => { const { world: w, input } = __game, s = w.fight.scrappers.find((x) => x.attacking) ?? w.fight.scrappers[0]; input.yaw = Math.atan2(w.player.x - s.x, w.player.z - s.z); input.pitch = -0.25 })
    await shot('3-windup'); await wait(() => __game.world.player.hp < 100); await shot('4-hurt')
    // At a few fps the script is too slow to stay alive through the next steps by itself
    await get(() => { __game.tuning.health = __game.world.player.hp = 5000 }); assert.ok(await get(() => __game.world.deadFor < 0))
  })
  await step('E strikes, destroys and heals', async () => {
    for (let i = 0; i < 40 && !(await get(() => __game.world.stats.melee > 0)); i++) {
      await get(() => { const { world: w, input } = __game; let b, d = 99; for (const s of w.fight.scrappers) { const l = Math.hypot(s.x - w.player.x, s.z - w.player.z); if (s.alive && l < d) { d = l; b = s } } if (b) input.yaw = Math.atan2(w.player.x - b.x, w.player.z - b.z) })
      await page.keyboard.press('KeyE'); await page.waitForTimeout(150)
      if (i === 0) await shot('5-strike')
    }
    assert.ok(await get(() => __game.world.stats.kills > 0))
  })
  await step('with Dash Jump, Shift dashes and Space cancels it into a leap; Q throws a grenade', async () => {
    await get(() => { const w = __game.world; w.player.moves.learn(['dashJump']); __game.tuning.health = w.player.hp = 5000; w.player.teleport(0, 0, 24); __game.input.yaw = 0; __game.input.pitch = 0 })
    await page.keyboard.press('ShiftLeft'); await wait(() => __game.world.player.dashTimer > 0); await page.keyboard.press('Space'); await wait(() => __game.world.player.dashTimer === 0 && __game.world.player.z < 15)
    await page.keyboard.press('KeyQ'); await wait(() => __game.world.special.live.on || __game.world.special.ready(__game.tuning) < 1)
    await wait(() => !__game.world.special.live.on); await shot('8-grenade')
  })
  await step('gunner charges and shoots', async () => {
    await get(() => { const f = __game.world.fight; if (!f.gunners.some((g) => g.alive)) f.gunners[0].spawn(0, 0, 8, __game.tuning) })
    await wait(() => __game.world.fight.gunners.some((g) => g.state === 'windup')); await wait(() => __game.world.fight.bolts.items.some((b) => b.on))
    await get(() => { __game.tuning.health = 100; __game.world.player.hp = 100 })
  })
  await step('stomper rears up and sends a ring', async () => {
    await get(() => { const f = __game.world.fight; __game.tuning.health = __game.world.player.hp = 5000; f.stompers[0].spawn(0, 0, 8, __game.tuning); __game.world.player.teleport(0, 0, 20) })
    await wait(() => __game.world.fight.stompers[0].state === 'raise'); await wait(() => __game.world.fight.shocks.items.some((s) => s.on))
    await get(() => { __game.tuning.health = 100; __game.world.player.hp = 100; __game.world.fight.stompers[0].damage(1e6) })
  })
  await step('ram marks a lane, charges and stops', async () => {
    await get(() => { const f = __game.world.fight; __game.tuning.health = __game.world.player.hp = 5000; f.rams[0].spawn(0, 0, 6, __game.tuning); __game.world.player.teleport(0, 0, 20) })
    await wait(() => __game.world.fight.rams[0].state === 'aim'); await wait(() => ['crash', 'brake'].includes(__game.world.fight.rams[0].state))
    await get(() => { __game.tuning.health = 100; __game.world.player.hp = 100; __game.world.fight.rams[0].damage(1e6) })
  })
  await step('mortar marks the floor and shells it', async () => {
    await get(() => { const f = __game.world.fight; __game.tuning.health = __game.world.player.hp = 5000; f.mortars[0].spawn(0, 0, 4, __game.tuning); __game.world.player.teleport(0, 0, 20) })
    await wait(() => __game.world.fight.shells.items.some((s) => s.on)); await wait(() => __game.world.fight.shells.items.every((s) => !s.on))
    await get(() => { __game.tuning.health = 100; __game.world.player.hp = 100; __game.world.fight.mortars[0].damage(1e6) })
  })
  await step('clearing a wave offers three cards, and a key takes one', async () => {
    const picked = async (press) => {
      await get(() => { const w = __game.world, t = setInterval(() => { if (w.offer) return clearInterval(t); w.player.hp = __game.tuning.health; for (const m of w.fight.machines) if (m.alive) m.damage(1e6) }, 30) })
      await wait(() => !!__game.world.offer); await page.waitForSelector('#cards:not([hidden])'); await page.waitForTimeout(500)
      assert.equal(await page.locator('.card').count(), 3); assert.equal(await get(() => new Set(__game.world.offer.map((c) => c.category)).size), 3)
      const tick = await get(() => __game.world.tick); await page.waitForTimeout(300); assert.equal(await get(() => __game.world.tick), tick)
      const n = await get(() => __game.world.build.picks); await press(); await wait(() => !__game.world.offer); await page.waitForSelector('#cards', { state: 'hidden' })
      assert.equal(await get(() => __game.world.build.picks), n + 1); assert.equal(await page.isVisible('#cards'), false)
    }
    await picked(async () => {
      for (const card of await page.locator('.card').all()) { assert.ok(await card.locator('.pics svg').count() > 0); assert.ok((await card.locator('.fit p').innerText()).length > 5) }
      await shot('9-cards'); await page.keyboard.press('Digit2')
    })
    const wave = await get(() => __game.world.fight.wave); await wait(() => __game.world.fight.aliveCount > 0); assert.equal(await get(() => __game.world.fight.wave), wave + 1)
    await picked(async () => {
      const yaw = await get(() => __game.input.yaw); await page.mouse.move(300, 300); await page.mouse.move(700, 300); await page.waitForSelector('.card.on'); await heard('pick'); await shot('10-card-chosen')
      assert.equal(await get(() => __game.input.yaw), yaw); await page.mouse.down(); await page.mouse.up()
    })
  })
  await step('a shield is a blue line above the red health bar', async () => {
    // One of the random cards picked above may have been the Shield
    await get(() => { const w = __game.world; w.build.owned.delete('shield'); w.player.shield = 0 }); await page.waitForSelector('#shield', { state: 'hidden' })
    await get(() => { const w = __game.world; w.build.take({ type: 'utility', category: 'utility', id: 'shield', title: '', text: '' }); w.sinceHurt = 0; w.player.shield = 20 })
    await page.waitForSelector('#shield'); assert.match(await page.innerText('#shieldtext'), /^\d+$/)
    assert.ok(await get(() => document.querySelector('#shield').getBoundingClientRect().bottom <= document.querySelector('#life').getBoundingClientRect().top))
  })
  await step('Esc pauses the fight', async () => {
    await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu'); await shot('6-paused')
    const a = await get(() => __game.world.tick); await page.waitForTimeout(400); assert.equal(await get(() => __game.world.tick), a)
    assert.equal(await page.textContent('#play'), 'Continue'); await page.click('#play'); await wait(() => __game.mode === 'play')
    assert.ok(await get(() => __game.world.tick) >= a)
  })
  } else if (part === 'saves') {
  await step('a run survives closing the page: on the cards and in the middle of a wave; a new run or a debug fight leaves it alone, and death ends it', async () => {
    const ready = () => page.waitForSelector('#play:enabled', { timeout: 30000 }), menu = async () => { await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu') }
    const reload = async () => { await page.reload(); await ready() }, resume = async () => { await page.click('#resume'); await wait(() => __game.mode === 'play' && __game.world.wonFor < 0) }
    const clear = () => get(() => { const f = __game.world.fight; for (const m of f.machines) if (m.alive) m.damage(1e6); f.queue.length = f.due = 0 })
    const titles = () => page.locator('.card').allInnerTexts(), build = () => get(() => __game.world.build.summary())
    await get(() => localStorage.removeItem('gray-room:run:v1')); await reload(); assert.equal(await page.isVisible('#saved'), false); assert.equal(await page.innerText('#play'), 'Fight')
    await page.click('#play'); await wait(() => __game.world.fight?.wave === 1 && __game.world.fight.aliveCount > 0)
    await menu(); assert.match(await page.innerText('#keeping'), /once you clear its first wave/); await page.click('#play'); await wait(() => __game.mode === 'play')
    await clear(); await page.waitForSelector('#cards:not([hidden])'); const dealt = await titles()
    // Closed without pausing first
    await reload(); await page.waitForTimeout(300); await shot('20-saved'); assert.match(await page.innerText('#saved-text'), /^Vector, room 1, wave 2, 100 health\./); assert.equal(await page.innerText('#play'), 'New run')
    await resume(); await page.waitForSelector('#cards:not([hidden])'); assert.deepEqual(await titles(), dealt); await page.waitForTimeout(500); await page.keyboard.press('Digit1'); await wait(() => __game.world.build.picks === 1); const have = await build()
    await wait(() => __game.world.fight.wave === 2 && __game.world.fight.aliveCount > 0); await get(() => { __game.world.player.hp = 41 }); await menu(); await shot('21-keeping'); assert.match(await page.innerText('#keeping'), /start this wave again/); assert.equal(await page.isVisible('#saved'), false)
    await reload(); assert.match(await page.innerText('#saved-text'), /wave 2, \d+ health/)
    // A new run and a debug fight, both left again
    await page.click('#play'); await wait(() => __game.world.fight?.wave === 1); await menu(); assert.equal(await page.isVisible('#saved'), true); await shot('22-both')
    await page.click('#open-debug'); await page.selectOption('#s-room', '4'); await page.click('#restart'); await wait(() => __game.world.fight?.wave === 4 && __game.world.fight.aliveCount > 0); await clear(); await wait(() => !!__game.world.offer); await menu(); await page.selectOption('#s-room', ''); await page.click('#open-debug')
    await resume(); assert.deepEqual(await build(), have); assert.ok(await get(() => __game.world.player.hp) <= 41); await wait(() => __game.world.fight.wave === 2)
    await get(() => { __game.world.player.hp = 0.01 }); await wait(() => __game.world.deadFor > 0.7); await menu(); assert.equal(await page.isVisible('#saved'), false); await reload(); assert.equal(await page.isVisible('#saved'), false)
    await page.evaluate(() => localStorage.setItem('gray-room:run:v1', '{"kit":"vector","wave":3')); await reload(); assert.equal(await page.isVisible('#saved'), false)
    await page.click('#play'); await wait(() => __game.mode === 'play' && __game.world.fight?.wave === 1)
  })
  } else if (part === 'run') {
  await step('Fight starts', async () => { await page.click('#play'); await wait(() => __game.mode === 'play' && __game.world.fight?.wave === 1 && __game.world.fight.aliveCount > 0) })
  await step('the third wave leads to room 2, wave 9 to the boss, its end to the win screen; E goes on to cycle 2 and the Adder, then to cycle 3 and the Swordmaster, and a click starts a new run', async () => {
    const jump = (wave) => page.evaluate((n) => { const w = __game.world, f = w.fight; for (const m of f.machines) if (m.alive) m.damage(1e6); f.queue.length = f.due = 0; f.wave = n - 1; f.nextIn(0.1)
      const t = setInterval(() => { if (w.offer || w.wonFor >= 0) return clearInterval(t); w.player.hp = __game.tuning.health; if (f.wave === n) for (const m of f.machines) if (m.alive) m.damage(1e6) }, 30) }, wave)
    await jump(3); await wait(() => !!__game.world.offer && __game.world.fight.wave === 3); await page.waitForSelector('#cards:not([hidden])'); await page.waitForTimeout(500); await page.keyboard.press('Digit1')
    await wait(() => __game.world.room === 1 && !__game.world.offer); await page.waitForTimeout(700); await shot('11-room-2'); assert.equal(await page.innerText('#room'), '2'); assert.equal(await page.innerText('#wave'), '4')
    await get(() => __game.world.enter(2)); await jump(9); await wait(() => !!__game.world.offer && __game.world.fight.wave === 9); await page.waitForSelector('#cards:not([hidden])'); await page.waitForTimeout(500); await page.keyboard.press('Digit1')
    await wait(() => __game.world.room === 3); await get(() => { __game.tuning.health = __game.world.player.hp = 50000 }); await wait(() => __game.world.fight.boss?.state === 'guns'); await shot('11-boss'); await heard('boss'); assert.equal(await page.isVisible('#boss'), true); assert.equal(await page.isVisible('#wavebox'), false)
    await get(() => { const k = __game.world.fight.boss; k.hp = k.maxHp * 0.25 }); await wait(() => __game.world.fight.boss.state === 'beam'); assert.equal(await get(() => document.querySelector('#boss').className), 'charged'); await heard('last')
    await get(() => { __game.world.fight.boss.damage(1e9) }); await wait(() => __game.world.wonFor > 1.2); assert.equal(await page.isVisible('#boss'), false); await get(() => { __game.tuning.health = 100 }); await shot('12-won'); await heard('pick'); assert.equal(await page.innerText('#dead-title'), 'Run complete'); assert.match(await page.innerText('#unlocked'), /^(Deadeye|Reaver|Tinker) unlocked! Pick it in the menu\.$/)
    const picks = await get(() => __game.world.build.picks); await page.keyboard.press('KeyE'); await wait(() => __game.world.wonFor < 0 && __game.world.room === 0 && __game.world.fight.wave === 11 && __game.world.fight.aliveCount > 0); assert.equal(await get(() => __game.world.build.picks), picks); assert.equal(await page.innerText('#wave'), '10'); await shot('13-cycle-2')
    await get(() => __game.world.enter(2)); await jump(19); await wait(() => !!__game.world.offer && __game.world.fight.wave === 19); await page.waitForSelector('#cards:not([hidden])'); await page.waitForTimeout(500); await page.keyboard.press('Digit1')
    await wait(() => __game.world.room === 4); await get(() => { __game.tuning.health = __game.world.player.hp = 50000 }); await wait(() => __game.world.fight.boss?.kind === 'adder' && __game.world.fight.boss.attacking); await shot('14-adder'); await heard('boss'); assert.equal(await page.innerText('#boss span'), 'Adder')
    await get(() => { const a = __game.world.fight.boss; a.hp = a.maxHp * 0.25 }); await wait(() => __game.world.fight.bosses.length === 2); await page.waitForTimeout(300); await shot('15-split'); await heard('last'); assert.equal(await page.locator('#boss .bars > div:visible').count(), 2)
    await get(() => { const w = __game.world, p = w.player; w.fight.traps.plant(p.x, p.z, w.tuning, w.events) }); await wait(() => __game.world.player.stunFor > 0); await shot('16-stunned')
    await get(() => { __game.world.fight.bosses[0].damage(1e9) }); await page.waitForTimeout(400); await shot('17-half'); assert.equal(await get(() => __game.world.wonFor), -1); assert.match(await get(() => document.querySelectorAll('#boss b')[0].style.transform), /scaleX\(0\)/)
    await get(() => { __game.world.fight.boss.damage(1e9) }); await wait(() => __game.world.wonFor > 1.2); await get(() => { __game.tuning.health = 100 }); assert.equal(await page.innerText('#dead-title'), 'Run complete'); assert.match(await page.innerText('#go-on'), /cycle 3/)
    await page.keyboard.press('KeyE'); await wait(() => __game.world.wonFor < 0 && __game.world.room === 0 && __game.world.fight.wave === 21 && __game.world.fight.aliveCount > 0); assert.equal(await page.innerText('#wave'), '19'); await shot('17-cycle-3')
    await get(() => __game.world.enter(2)); await jump(29); await wait(() => !!__game.world.offer && __game.world.fight.wave === 29); await page.waitForSelector('#cards:not([hidden])'); await page.waitForTimeout(500); await page.keyboard.press('Digit1')
    await wait(() => __game.world.room === 5); await get(() => { __game.tuning.health = __game.world.player.hp = 50000 }); await wait(() => __game.world.fight.boss?.kind === 'swordmaster' && __game.world.fight.boss.attacking); await shot('17-swordmaster'); await heard('boss'); assert.equal(await page.innerText('#boss span'), 'Swordmaster')
    await get(() => { const k = __game.world.fight.boss; k.hp = k.maxHp * 0.25 }); await wait(() => __game.world.fight.boss.charged); await heard('last'); assert.equal(await get(() => document.querySelector('#boss').className), 'charged')
    await get(() => { __game.world.fight.boss.damage(1e9) }); await wait(() => __game.world.wonFor > 1.2); await get(() => { __game.tuning.health = 100 }); assert.equal(await page.isVisible('#go-on'), false)
    await page.mouse.click(400, 300); await wait(() => __game.world.wonFor < 0 && __game.world.room === 0 && __game.world.tick < 600); await wait(() => document.querySelector('#dead').hidden)
  })
  await step('unlocks survive a reload; a run with a debug shortcut does not count, every further real Kestrel unlocks another class', async () => {
    const ready = () => page.waitForSelector('#play:enabled', { timeout: 30000 }), menu = async () => { await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu') }
    const open = () => page.locator('#kits button:enabled').evaluateAll((all) => all.map((b) => b.firstChild.textContent))
    await page.reload(); await ready(); const first = await open(), id = first[1]?.toLowerCase(), locked = ['Deadeye', 'Reaver', 'Tinker'].filter((t) => !first.includes(t)); assert.equal(first.length, 2); for (const t of locked) assert.match(await page.innerText(`[data-kit=${t.toLowerCase()}]`), /unlocks a random class/); await shot('18-unlocked')
    const kill = async () => { await wait(() => __game.world.fight?.boss?.kind === 'kestrel'); await get(() => { __game.world.fight.boss.damage(1e9) }); await wait(() => __game.world.wonFor > 0.3) }
    await page.click(`[data-kit=${id}]`); await page.click('#open-debug'); await page.selectOption('#s-room', '10'); await page.click('#play'); await kill()
    assert.match(await page.innerText('#unlocked'), /does not count/); await menu(); assert.deepEqual(await open(), first); assert.equal(await page.innerText('#play'), 'Fight')
    // With the menu closed its choices are off: these fights start in room 1. Two more kills open the rest, in any order
    await page.click('#open-debug')
    while (locked.length) {
      if (locked.length === 1) assert.match(await page.innerText(`[data-kit=${locked[0].toLowerCase()}]`), /Destroy the Kestrel to unlock/)
      await page.click('#play'); await wait(() => __game.world.wonFor < 0 && __game.world.fight?.wave === 1); assert.equal(await get(() => __game.world.room), 0)
      await get(() => { const w = __game.world, f = w.fight; for (const m of f.machines) if (m.alive) m.damage(1e6); f.queue.length = f.due = 0; w.enter(3); f.wave = 9; f.nextIn(0.1) }); await kill()
      const got = (await page.innerText('#unlocked')).match(/^(\w+) unlocked! Pick it in the menu\.$/)?.[1]; assert.ok(locked.includes(got)); locked.splice(locked.indexOf(got), 1); if (!locked.length) await shot('19-all')
      await menu(); assert.equal((await open()).length, 4 - locked.length)
    }
    for (const [old, want] of [['1', ['Vector', 'Deadeye']], ['5', ['Vector', 'Deadeye', 'Reaver']]]) {
      // Saves from before the random order
      await page.evaluate((n) => { localStorage.removeItem('gray-room:unlocks'); localStorage.setItem('gray-room:kestrels', n) }, old); await page.reload(); await ready(); assert.deepEqual(await open(), want)
    }
    await page.click('#play'); await wait(() => __game.mode === 'play' && __game.world.wonFor < 0 && __game.world.tick > 0); assert.equal(await page.isVisible('#unlocked'), false)
  })
  await step('death screen, then a click starts again', async () => {
    await get(() => { __game.world.player.hp = 1 }); await wait(() => __game.world.deadFor > 0.7); await shot('7-dead')
    await page.mouse.click(400, 300); await wait(() => __game.world.deadFor < 0 && __game.world.player.hp === 100 && __game.world.tick < 600)
    assert.equal(await page.isVisible('#dead'), false)
  })
  } else if (part === 'settings') {
  const menu = async () => { await get(() => document.exitPointerLock()); await wait(() => __game.mode === 'menu') }
  const ready = () => page.waitForSelector('#play:enabled', { timeout: 30000 })
  const key = (action, place = 0) => page.locator(`[data-bind="${action} ${place}"]`)
  const note = () => page.innerText('#key-note')
  await step('field of view moves the picture, is kept, and comes over from the old tuning value', async () => {
    assert.equal(await page.isVisible('#build'), false); await page.click('#tab-settings')
    const lens = () => get(() => __game.view.camera.fov); const before = await lens()
    await page.locator('#s-fov').fill('120'); assert.equal(await page.innerText('#o-fov'), '120°'); await wait((b) => __game.view.camera.fov > b + 5, before)
    await page.reload(); await ready(); assert.equal(await page.inputValue('#s-fov'), '120')
    await get(() => { const s = JSON.parse(localStorage.getItem('gray-room:v1')); delete s.settings.fov; delete s.settings.keys; s.tuning.fov = 85; localStorage.setItem('gray-room:v1', JSON.stringify(s)) })
    await page.reload(); await ready(); assert.equal(await page.inputValue('#s-fov'), '85')
  })
  await step('the music has its own volume, and it is kept', async () => {
    await page.click('#tab-settings'); await page.locator('#s-music').fill('0.2'); assert.equal(await page.innerText('#o-music'), '20%'); await page.reload(); await ready()
    assert.equal(await page.inputValue('#s-music'), '0.2'); await page.click('#tab-settings'); await shot('30-music'); await page.locator('#s-music').fill('0'); assert.equal(await page.innerText('#o-music'), 'Off'); await page.click('#tab-controls')
  })
  await step('keys change, swap, cancel and are kept', async () => {
    await page.click('#change-keys'); await page.waitForTimeout(200); await shot('2-keys')
    await key('special').click(); assert.equal(await key('special').innerText(), 'Press…'); await page.keyboard.press('KeyF'); assert.equal(await key('special').innerText(), 'F'); assert.match(await note(), /Special is now on F/)
    await key('jump').click(); await page.keyboard.press('KeyR'); assert.equal(await key('reload').innerText(), 'Space'); await key('jump').click(); await page.keyboard.press('Space'); assert.equal(await key('jump').innerText(), 'Space'); assert.equal(await key('reload').innerText(), 'R')
    // Space must not press the button again when it is let go
    assert.equal(await page.locator('#key-list .waiting').count(), 0)
    await key('jump').click(); await page.keyboard.press('Escape'); assert.equal(await key('jump').innerText(), 'Space'); await key('jump').click(); await page.keyboard.press('ControlLeft'); assert.match(await note(), /cannot be used/); await shot('3-refused')
    await key('jump').click(); await page.keyboard.press('Backspace'); assert.match(await note(), /needs at least one key/)
    // A left click elsewhere cancels; on the button itself it is taken, and does not start over
    await key('alt').click(); await page.click('#keys-title'); assert.equal(await key('alt').innerText(), 'Right mouse')
    await key('alt').click(); await key('alt').click(); assert.equal(await key('alt').innerText(), 'Left mouse'); assert.equal(await key('fire').innerText(), 'Right mouse'); await page.waitForTimeout(80); assert.equal(await page.locator('#key-list .waiting').count(), 0)
    await key('movement').click(); await page.keyboard.press('KeyX'); await key('forward').click(); await page.keyboard.press('KeyI')
    await page.reload(); await ready(); assert.equal(await page.innerText('[data-keys="forward left back right"]'), 'I A S D'); assert.equal(await page.innerText('[data-keys=movement]'), 'X or Right Shift'); assert.equal(await page.innerText('[data-keys=special]'), 'F or G')
  })
  await step('the changed keys play, and the old ones no longer do', async () => {
    await page.click('#play'); await wait(() => __game.mode === 'play'); await get(() => { __game.world.fight.nextIn(1e9); __game.tuning.health = __game.world.player.hp = 1e6 })
    assert.equal(await page.locator('#keys [data-debug-key=KeyF]').getAttribute('hidden'), ''); assert.deepEqual([await page.innerText('#dash kbd'), await page.innerText('#special kbd')], ['X', 'F'])
    const z = await get(() => __game.world.player.z); await page.keyboard.down('KeyW'); await page.waitForTimeout(400); await page.keyboard.up('KeyW'); assert.ok(Math.abs(await get(() => __game.world.player.z) - z) < 0.1)
    await page.keyboard.down('KeyI'); await wait((from) => Math.abs(__game.world.player.z - from) > 2, z); await page.keyboard.up('KeyI')
    await page.keyboard.press('ShiftLeft'); await page.keyboard.press('KeyQ'); await page.waitForTimeout(300); assert.equal(await get(() => __game.world.player.dashJumpCooldown), 0); assert.equal(await get(() => __game.world.special.ready(__game.tuning)), 1)
    await page.keyboard.press('KeyX'); await wait(() => __game.world.player.dashJumpCooldown > 0); await page.keyboard.press('KeyF'); await wait(() => __game.world.special.ready(__game.tuning) < 1)
    await page.mouse.down(); await page.waitForTimeout(300); await page.mouse.up(); assert.equal(await get(() => __game.world.stats.shots), 0)
    await page.mouse.down({ button: 'right' }); await wait(() => __game.world.stats.shots > 1); await page.mouse.up({ button: 'right' }); await page.waitForTimeout(300); const shots = await get(() => __game.world.stats.shots); await page.waitForTimeout(300); assert.equal(await get(() => __game.world.stats.shots), shots)
  })
  await step('the pause screen shows the build and what it does, with the changed keys', async () => {
    await menu(); assert.match(await page.innerText('#build'), /Your build\s+Vector\s+No upgrades yet/)
    await page.click('#play'); await wait(() => __game.mode === 'play')
    await get(() => {
      const b = __game.world.build, tree = (category, id) => b.take({ type: 'tree', category, id }), stat = (up, down) => b.take({ type: 'stat', up, down })
      tree('weapon', 'railgun'); tree('weapon', 'railPierce'); tree('movement', 'jetPack'); tree('special', 'sticky'); tree('special', 'acid')
      for (const id of ['doubleJump', 'timedReload', 'finisher']) b.take({ type: 'utility', id }); stat('damage', 'health'); stat('damage', 'reload'); stat('runSpeed', 'melee'); stat('heal', 'magazine')
    })
    await menu(); const text = await page.innerText('#build'); await shot('4-paused')
    for (const want of [/Rifle\s+Railgun\s+Rifle hits charge a railgun\. Left mouse button fires it/, /Pierce/, /Hold X to fly/, /Press R again/, /\+10% weapon damage/, /−8% melee/]) assert.match(text, want)
    assert.equal(await page.isVisible('#owned'), false)
    await get(() => { document.querySelector('#themes [data-theme=light]').click() }); await page.waitForTimeout(200); await shot('5-paused-light')
    // Changing a key while paused changes the texts at once
    await page.click('#change-keys'); await page.waitForTimeout(100); await shot('6-keys-light'); await key('movement').click(); await page.keyboard.press('KeyC'); assert.match(await page.innerText('#build'), /Hold C to fly/)
    await page.setViewportSize({ width: 1000, height: 700 }); assert.equal(await page.isVisible('#build'), false); assert.match(await page.innerText('#owned'), /Upgrades: Railgun, Pierce/); await page.waitForTimeout(200); await shot('7-narrow')
    await page.setViewportSize({ width: 1920, height: 1080 }); await page.click('#open-debug'); assert.equal(await page.isVisible('#build'), true); await page.waitForTimeout(200); await shot('8-wide-debug'); await page.click('#open-debug'); await page.setViewportSize({ width: 1280, height: 720 })
  })
  await step('cards and the end screen name the changed keys', async () => {
    await page.click('#play'); await wait(() => __game.mode === 'play')
    await get(() => { __game.world.offer = [{ type: 'tree', category: 'weapon', id: 'lockOn', title: 'Lock-on', text: '{alt}: for 3 seconds, shots cannot miss.' }, { type: 'utility', category: 'utility', id: 'timedReload', title: 'Timed Reload', text: 'Press {reload} again.' }] })
    await wait(() => !document.querySelector('#cards').hidden); assert.match(await page.innerText('#card-row'), /Left mouse button: for 3 seconds[^]*Press R again/); await get(() => { __game.world.offer = null })
    await get(() => { __game.world.safeFor = 0; __game.world.player.hp = 0.0001; __game.world.deadFor = 0.1 }); await wait(() => !document.querySelector('#dead').hidden); assert.match(await page.innerText('#dead .next'), /R or Right mouse: go again/)
    await menu(); assert.match(await page.innerText('#build'), /Your last build/); await page.click('#keys-reset'); assert.equal(await key('movement').innerText(), 'Shift'); assert.equal(await page.innerText('#again-fire'), 'click')
  })
  }
  await step('no errors, no network requests', async () => { assert.deepEqual(errors, []); assert.deepEqual(requests, []) })
} catch (e) { await shot('failure'); console.error(e, errors); process.exitCode = 1 } finally { await browser.close() }
