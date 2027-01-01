import { GUN_SOUNDS } from './platform/guns'
import { KINDS, ROLES } from './content/machines'
import { cycleOf, isBoss, LAST_WAVE, roomOf, ROOMS, waveNumber, startAt } from './content/rooms'
import './ui/style.css'
import { Sound } from './platform/audio'
import { Director } from './platform/music'
import { READY, ReloadTrack } from './platform/reloads'
import { Input, type CardInput } from './platform/input'
import { detectRefresh, FrameLog } from './platform/perf'
import { readLayout, say } from './platform/keys'
import { dropRun, load, loadRun, loadUnlocks, PRESETS, save, saveRun, saveUnlocks } from './platform/settings'
import { drawUnlock, KITS, lockedKits, STARTER, type KitId } from './content/kits'
import { leftHand } from './render/arms'
import { View } from './render/view'
import { autopilot } from './sim/autopilot'
import { newCommand } from './sim/command'
import { DT, initPhysics } from './sim/physics'
import { Flamethrower } from './sim/flamethrower'
import type { RunState } from './sim/run'
import { World } from './sim/world'
import { Cards } from './ui/cards'
import { showDesktop } from './ui/desktop'
import { $ } from './ui/dom'
import { Hud } from './ui/hud'
import { buildKeySettings } from './ui/key-settings'
import { showOwned } from './ui/owned'
import { PerfOverlay } from './ui/perf-overlay'
import { showReport } from './ui/report'
import { buildTuningPanel } from './ui/tuning-panel'

type Mode = 'menu' | 'play' | 'tuning' | 'bench'
/** How loud the music stays while the game is paused. */
const PAUSED_MUSIC = 0.4
const MAX_STEPS = 12   // after a long stall, slow down briefly rather than freeze trying to catch up

async function start(): Promise<void> {
  const status = $('status'), canvas = $<HTMLCanvasElement>('game')
  const { settings, tuning } = load()
  const persist = () => save({ settings, tuning })

  const showTheme = () => { document.documentElement.dataset.theme = settings.theme }
  showTheme()
  const hz = await detectRefresh()
  await Promise.all([initPhysics(), readLayout(), document.fonts.load('800 200px "Big Shoulders"').catch(() => {})])

  let view: View
  try { view = new View(canvas, settings) } catch (e) {
    console.error(e)
    status.textContent = 'This browser could not start WebGL. Turn on hardware acceleration in its settings and reload.'
    status.className = 'bad'
    return
  }
  const input = new Input(canvas, settings), sound = new Sound(), hud = new Hud(settings)
  sound.setVolume(settings.volume); sound.setMusicVolume(settings.music); sound.setGun(settings.rifleSound)
  const recent = new FrameLog(480), overlay = new PerfOverlay(recent, hz)
  const cmd = newCommand()

  let mode: Mode = 'menu'
  let world = new World(tuning, { seed: 1 }), fresh = true
  view.attach(world)
  let bench: { log: FrameLog; until: number; minutes: number; elapsed: number; tick: number } | null = null
  const director = new Director()
  let acc = 0, last = 0, skip = 2, orbit = 0.4

  // Starts the next fight or range session with a chosen upgrade, so testing one does not depend on luck
  const trials = { weapon: $<HTMLSelectElement>('s-weapon'), movement: $<HTMLSelectElement>('s-movement'), special: $<HTMLSelectElement>('s-special') }
  const TREE_IDS = ['weapon', 'movement', 'special'] as const
  for (const tree of TREE_IDS) {
    trials[tree].addEventListener('change', () => { status.textContent = 'Starts with your next fight or target range.' })
  }
  $('s-room').addEventListener('change', () => { status.textContent = 'Starts with your next fight.' })
  // A closed debug menu has no effect, whatever is still selected in it
  const chosen = (tree: keyof typeof trials) => settings.debug ? trials[tree].value.split(' ').filter(Boolean) : []
  const startRoom = () => settings.debug ? Number($<HTMLSelectElement>('s-room').value) : 0
  let unlocked = loadUnlocks()
  const playable = (id: KitId) => !lockedKits(unlocked).includes(id) || (settings.debug && settings.allKits)
  const kitButtons = (Object.keys(KITS) as KitId[]).map((id) => {
    const b = $('kits').appendChild(document.createElement('button')); b.dataset.kit = id
    b.addEventListener('click', () => { if (settings.kit === id) return; settings.kit = id; persist(); showKit(); if (!fresh) status.textContent = `${KITS[id].title} starts with your next fight or target range.` })
    return b
  })
  const showKit = () => {
    if (!playable(settings.kit)) { settings.kit = STARTER; persist() }
    const kit = KITS[settings.kit]
    for (const b of kitButtons) {
      const id = b.dataset.kit as KitId, open = playable(id)
      b.setAttribute('aria-pressed', String(id === settings.kit)); b.disabled = !open
      b.textContent = KITS[id].title
      b.appendChild(document.createElement('small')).textContent = open ? KITS[id].brief : lockedKits(unlocked).length > 1 ? 'Each Kestrel you destroy unlocks a random class' : 'Destroy the Kestrel to unlock'
    }
    $('kit-text').textContent = kit.text; $('q-does').textContent = kit.special
    $('shift-does').textContent = settings.kit === 'vector' ? 'Dash, or your movement upgrade' : settings.kit === 'tinker' ? 'Send your drone at the machine under the crosshair' : settings.kit === 'reaver' ? 'Blink, the way you are moving, or your movement upgrade' : 'Dodge roll, the way you are moving, or your movement upgrade'
    // Only this class's upgrades can be tried, so none leaks into another class
    for (const tree of TREE_IDS) {
      const list = trials[tree], nodes = kit.trees[tree]
      list.replaceChildren(new Option('None', ''))
      for (const v of nodes) for (const n of [undefined, ...v.next!]) list.add(new Option(n ? `${v.title}: ${n.title}` : v.title, n ? `${v.id} ${n.id}` : v.id))
      list.parentElement!.hidden = !nodes.length
    }
    $('weapon-name').textContent = kit.tries.weapon; $('special-try').textContent = kit.tries.special
  }
  showKit()

  /** Whether this run counts: not when a debug shortcut helped it along. Only runs that count unlock classes and are saved. */
  let counts = false
  const setUnlocks = (list: KitId[]) => { unlocked = list; saveUnlocks(list); showKit() }
  const unlockOne = () => { const got = drawUnlock(unlocked); if (got) setUnlocks([...unlocked, got]); return got }
  const kestrelDown = () => {
    const note = $('unlocked')
    if (!counts) {
      note.hidden = !lockedKits(unlocked).length; note.className = 'off'
      note.textContent = 'This run used debug options, so it does not count towards unlocks.'
      return
    }
    // Another tab may have unlocked some since
    unlocked = [...new Set([...unlocked, ...loadUnlocks()])]
    const got = unlockOne()
    note.hidden = !got; note.className = ''
    if (got) note.textContent = `${KITS[got].title} unlocked! Pick it in the menu.`
  }

  // Saved run
  let kept: RunState | null = null
  /** Saves the run in progress, or deletes its save once it is over. */
  const keepRun = () => {
    if (!counts) return
    const run = world.saved()
    if (run) saveRun(run); else if (kept) dropRun(world.runId)
    kept = world.checkpoint
  }
  const over = () => world.deadFor >= 0 || world.wonFor >= 0
  const showSaved = () => {
    const live = !fresh && counts && !over(), run = loadRun(), other = run && !(live && run.id === world.runId) ? run : null
    $('saved').hidden = !other
    if (other) {
      // The game you are in comes first
      const paused = !fresh && !over()
      if (paused) $('restart').after($('saved')); else $('play').before($('saved'))
      $('resume').classList.toggle('big', !paused); $('resume').textContent = paused ? 'Back to saved run' : 'Continue saved run'
      const next = other.wave + 1, room = roomOf(next), cycle = cycleOf(next)
      $('saved-text').textContent = [KITS[other.kit].title, cycle ? `cycle ${cycle + 1}` : '', ROOMS[room]!.name ? `the ${ROOMS[room]!.name}` : `room ${room + 1}, wave ${waveNumber(next)}`, `${Math.ceil(other.hp)} health`].filter(Boolean).join(', ')
        + (!paused ? '. A new run replaces it once you clear a wave.' : live ? '. The run you are playing replaces it once you clear a wave.' : '.')
    }
    $('keeping').hidden = !live
    $('keeping').textContent = !world.checkpoint ? 'This run is saved once you clear its first wave.' : world.offer ? 'This run is saved. You can close the page.' : 'This run is saved. If you close the page, you start this wave again, but lost health stays lost.'
  }
  const showDebug = () => {
    $('debug').hidden = !settings.debug; $('open-debug').setAttribute('aria-expanded', String(settings.debug))
    $('open-debug').textContent = settings.debug ? 'Close debug' : 'Debug'
    document.body.classList.toggle('debug', settings.debug)
    showRestart(); showKit()
  }
  // The range's own button is in the debug menu, so without it this one leads back to a fight
  const showRestart = () => {
    $('restart').hidden = fresh || (!world.fight && settings.debug); $('restart').textContent = world.fight ? 'Restart run' : 'Start a fight'
  }
  $('open-debug').addEventListener('click', () => { settings.debug = !settings.debug; persist(); showDebug() })
  const allKits = $<HTMLInputElement>('s-all-kits')
  allKits.checked = settings.allKits
  allKits.addEventListener('change', () => { settings.allKits = allKits.checked; persist(); showKit() })
  $('unlock-next').addEventListener('click', () => void unlockOne())
  $('lock-kits').addEventListener('click', () => setUnlocks([]))

  let fightNext = true, wasFire = true
  const newWorld = (options: ConstructorParameters<typeof World>[1]) => {
    hud.reset(); $('unlocked').hidden = true; world.dispose(); world = new World(tuning, options); view.attach(world); acc = 0
  }
  const inWords = (text: string) => say(text, settings.keys)
  const setMode = (m: Mode) => {
    mode = m; skip = 2
    $('menu').hidden = m !== 'menu'; $('tuning').hidden = m !== 'tuning'; $('benchbar').hidden = m !== 'bench'
    $('hud').hidden = m !== 'play' && m !== 'tuning'
    document.body.classList.toggle('in-menu', m === 'menu'); document.body.classList.toggle('in-tuning', m === 'tuning'); document.body.classList.toggle('benching', m === 'bench')
    if (m === 'menu') {
      showSaved(); $('play').textContent = !fresh && !over() ? 'Continue' : $('saved').hidden ? 'Fight' : 'New run'; showRestart()
      $('play').classList.toggle('big', !!$('saved').hidden || (!fresh && !over()))
      showOwned(fresh ? null : world, inWords)
      document.body.classList.toggle('paused', !fresh)
      $('range').textContent = !fresh && !world.fight ? 'Start a fight' : 'Target range'
    }
  }

  const begin = (fight: boolean) => {
    fresh = false; wasFire = true; kept = null
    counts = fight && !startRoom() && TREE_IDS.every((tree) => !chosen(tree).length)
    newWorld({ seed: Date.now(), kit: settings.kit, fight, upgrades: fight, weapon: chosen('weapon'), movement: chosen('movement'), special: chosen('special'), ...(fight && startRoom() ? startAt(startRoom()) : {}) }); input.yaw = input.pitch = 0
  }
  /** Carries on with a saved run, as its class. */
  const resume = (run: RunState) => {
    fresh = false; wasFire = counts = fightNext = true; kept = run
    if (playable(run.kit)) { settings.kit = run.kit; persist(); showKit() }
    newWorld({ seed: Date.now(), fight: true, upgrades: true, run }); input.yaw = input.pitch = 0
  }
  /** start: 'fight' or 'range' begins a new game, 'saved' the saved run; without it, carries on with the current one. */
  const play = async (start?: 'fight' | 'range' | 'saved') => {
    sound.start()
    if (start) fightNext = start !== 'range'
    if (await input.lock()) {
      const run = start === 'saved' ? loadRun() : null
      if (run) resume(run)
      else if (fresh || start || world.deadFor >= 0 || world.wonFor >= 0) begin(fightNext)
      $('i-raw').textContent = input.raw ? 'Raw, no acceleration' : 'Uses your system’s mouse acceleration'
    } else {
      setMode('menu')
      status.textContent = 'The browser did not hand over the mouse. Wait a second and click again.'
      status.className = 'bad'
    }
  }
  input.onLockChange = (locked) => {
    if (locked) { status.textContent = 'Paused'; status.className = ''; setMode('play') }
    else if (mode === 'play') { keepRun(); setMode('menu') }
  }
  // The browser may close the page without another word
  addEventListener('pagehide', keepRun)
  $('resume').addEventListener('click', () => void play('saved'))
  $('play').addEventListener('click', () => void play(fresh ? 'fight' : undefined))
  $('restart').addEventListener('click', () => void play('fight'))
  $('range').addEventListener('click', () => void play(!fresh && !world.fight ? 'fight' : 'range'))
  canvas.addEventListener('click', () => { if (mode === 'tuning') void play() })
  const openTuning = () => { setMode('tuning'); input.unlock() }
  $('open-tuning').addEventListener('click', openTuning)
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey) return
    // A key you gave to something else is no longer a debug shortcut
    if (mode === 'play' && settings.debug && e.code === 'KeyT' && !input.uses('KeyT')) openTuning()
    else if (mode === 'tuning' && e.code === 'Escape') setMode('menu')
    else if (e.code === 'KeyF' && ((mode === 'play' && settings.debug && !input.uses('KeyF')) || mode === 'bench')) overlay.toggle()
    else if (mode === 'bench' && e.code === 'Escape') endBench('Stopped early')
  })
  buildTuningPanel(tuning, persist, () => setMode('menu'))

  // Stress test
  const endBench = (interrupted = '') => {
    if (!bench) return
    const b = bench; bench = null
    // If startup misread the display, trust the faster rate we actually reached
    const reached = b.log.summary(hz).avg, rate = reached > hz * 1.1 ? Math.round(reached) : hz
    showReport(b.log, { hz: rate, minutes: +(b.elapsed / 60).toFixed(1), gpu: view.gpu, pixels: view.pixels, interrupted,
      settings: `resolution ${Math.round(settings.resolution * 100)}%, ${settings.shadows} shadows, ${settings.effects} effects` })
    fresh = true
    newWorld({ seed: 1 }); setMode('menu')
    status.textContent = 'Ready'
  }
  const startBench = (minutes: number) => {
    sound.start()
    keepRun(); counts = false
    newWorld({ seed: 7, bots: 30, endlessAmmo: true })
    bench = { log: new FrameLog(Math.ceil(minutes * 60 * hz * 1.1)), until: minutes * 60, minutes, elapsed: -1.5, tick: 0 }
    Object.assign(cmd, IDLE)
    setMode('bench')
  }
  for (const b of $('bench-buttons').querySelectorAll('button')) b.addEventListener('click', () => startBench(Number(b.dataset.min)))
  $('bench-stop').addEventListener('click', () => endBench('Stopped early'))
  document.addEventListener('visibilitychange', () => { skip = 2; if (document.hidden) { sound.music(null, 0); keepRun(); endBench('The window was hidden, so the browser paused it') } })

  // Settings
  const bindRange = (id: string, out: string, key: 'sensitivity' | 'fov' | 'volume' | 'music' | 'resolution' | 'reticle', text: (v: number) => string, apply = () => {}) => {
    const el = $<HTMLInputElement>(id)
    const show = () => { el.value = String(settings[key]); $(out).textContent = text(settings[key]) }
    el.addEventListener('input', () => { settings[key] = Number(el.value); show(); apply(); persist(); showPreset() })
    return show
  }
  const pct = (v: number) => `${Math.round(v * 100)}%`, applyView = () => view.applySettings()
  const showRows = () => $('reticle').style.setProperty('--boost', String(settings.reticle))
  showRows()
  const shows = [
    bindRange('s-reticle', 'o-reticle', 'reticle', (v) => v ? pct(v) : 'Off', showRows),
    bindRange('s-fov', 'o-fov', 'fov', (v) => `${v}°`),
    bindRange('s-sens', 'o-sens', 'sensitivity', (v) => v.toFixed(2)),
    bindRange('s-vol', 'o-vol', 'volume', pct, () => sound.setVolume(settings.volume)),
    bindRange('s-music', 'o-music', 'music', (v) => v ? pct(v) : 'Off', () => sound.setMusicVolume(settings.music)),
    bindRange('s-res', 'o-res', 'resolution', pct, applyView),
  ]
  const themeButtons = [...$('themes').querySelectorAll('button')]
  const showThemes = () => {
    for (const b of themeButtons) b.setAttribute('aria-pressed', String(b.dataset.theme === settings.theme))
    showTheme(); applyView()
  }
  for (const b of themeButtons) b.addEventListener('click', () => { settings.theme = b.dataset.theme as 'dark' | 'light'; showThemes(); persist() })
  showThemes()
  const tabs = [...$('tabs').querySelectorAll('button')]
  const showTab = (name: string) => {
    for (const t of tabs) { const on = t.getAttribute('aria-controls') === name; t.setAttribute('aria-selected', String(on)); $(t.getAttribute('aria-controls')!).hidden = !on }
  }
  for (const t of tabs) t.addEventListener('click', () => showTab(t.getAttribute('aria-controls')!))
  showTab('controls')
  const showHints = () => { for (const el of document.querySelectorAll<HTMLElement>('[data-debug-key]')) el.hidden = input.uses(el.dataset.debugKey!) }
  // Texts on the pause screen name keys too
  buildKeySettings(settings.keys, () => { persist(); showHints(); if (mode === 'menu') showOwned(fresh ? null : world, inWords) })
  showHints()
  $('change-keys').addEventListener('click', () => { showTab('settings'); $('keys-title').scrollIntoView() })
  const shadow = $<HTMLInputElement>('s-shadow'), fx = $<HTMLInputElement>('s-fx')
  const hold = $<HTMLInputElement>('s-hold')
  hold.checked = settings.holdAim
  hold.addEventListener('change', () => { settings.holdAim = hold.checked; persist() })
  const presetButtons = [...$('presets').querySelectorAll('button')]
  const showPreset = () => {
    for (const b of presetButtons) {
      const p = PRESETS[b.dataset.preset as keyof typeof PRESETS]
      b.setAttribute('aria-pressed', String(p.resolution === settings.resolution && p.shadows === settings.shadows && p.effects === settings.effects))
    }
  }
  const showSettings = () => { shows.forEach((s) => s()); shadow.checked = settings.shadows === 'live'; fx.checked = settings.effects === 'full'; showPreset() }
  const gun = $<HTMLSelectElement>('s-gun')
  for (const g of GUN_SOUNDS) gun.add(new Option(g.label, g.id))
  gun.value = settings.rifleSound
  gun.addEventListener('change', () => { settings.rifleSound = gun.value; sound.setGun(gun.value); void sound.sample(); persist() })
  shadow.addEventListener('change', () => { settings.shadows = shadow.checked ? 'live' : 'baked'; applyView(); persist(); showPreset() })
  fx.addEventListener('change', () => { settings.effects = fx.checked ? 'full' : 'reduced'; applyView(); persist(); showPreset() })
  for (const b of presetButtons) b.addEventListener('click', () => {
    Object.assign(settings, PRESETS[b.dataset.preset as keyof typeof PRESETS]); applyView(); persist(); showSettings()
  })
  showSettings()

  const integrated = /Intel|UHD|Iris|Radeon\(TM\) (Graphics|\d+M)|SwiftShader|Basic Render/i.test(view.gpu) && !/Arc|RTX|GTX/i.test(view.gpu)
  if (integrated) $<HTMLDetailsElement>('system-box').open = true
  $('i-hz').textContent = `${hz} Hz`
  $('i-gpu').textContent = view.gpu + (integrated ? '. This looks like the slower built-in graphics: set your browser to High performance in Windows graphics settings.' : '')
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); endBench('The graphics driver reset'); input.unlock(); setMode('menu')
    status.textContent = 'The graphics driver reset. Reload the page to continue.'; status.className = 'bad'
  })

  const GUN = { vector: 'rifle', deadeye: 'revolver', reaver: 'shotgun', tinker: 'flame' } as const satisfies Record<KitId, string>
  const reloads = [new ReloadTrack(), new ReloadTrack()]
  /** The reload sounds that are due, for each gun you hold. */
  const hearReloads = (quiet: number) => {
    const { weapon, tuning: t } = world, left = leftHand(world), how = left?.shield?.here || left?.tossed ? 'swap' : 'hand'
    reloads.forEach((track, i) => {
      const w = i ? weapon.twin : weapon, k = w && w.reloading > 0 && !w.stowed ? w.reloaded + 0.001 : 0
      for (const clip of track.step(k, w?.reloadFull ?? 1, GUN[world.kit], how, w ? w.size(t) - w.ammo : 0)) sound.clip(clip, quiet, i ? -0.25 : 0.1)
    })
  }

  const hear = () => {
    let shots = 0, walls = 0, weaks = 0
    const { events, player } = world, quiet = mode === 'bench' ? 0.35 : 1
    for (let i = 0; i < events.count; i++) {
      const e = events.items[i]!
      const dx = e.x - player.x, dz = e.z - player.z, dist = Math.hypot(dx, dz) || 1
      const yaw = mode === 'bench' ? cmd.yaw : input.yaw
      const pan = Math.max(-0.8, Math.min(0.8, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / dist)), near = 1 / (1 + dist * 0.06)
      switch (e.type) {
        // Several can leave in one frame: three of them are loud enough
        case 'shot': if (world.reap) { if (++shots === 1) sound.shot(0.8 * quiet, 'shotgun') } else if (++shots <= 3) sound.shot((world.dual ? 0.7 : 0.55) * quiet, world.dual ? 'revolver' : undefined); break
        case 'hitWall': if (++walls <= 3) sound.play('wall', 0.5 * near * quiet, pan); break
        // Quiet as recorded, so it plays above full level; more weak points hit in the same frame only add a little
        case 'hitTarget': if (e.weak) sound.play('weak', (++weaks === 1 ? 1.3 : 0.3) * quiet); else sound.play('hit', 0.45 * quiet); if (mode === 'play') hud.hit(e.weak ? 'weak' : 'hit'); break
        case 'kill': sound.play(ROLES[KINDS[e.value]!] === 'heavy' ? 'bigKill' : 'kill', (0.45 + near * 0.5) * quiet, pan * 0.6); if (mode === 'play') hud.hit('kill'); break
        case 'reload': break   // hearReloads follows it
        case 'reloaded': {
          const ready = READY[GUN[world.kit]]
          if (!ready) sound.play('reloaded', 0.6 * quiet); else if (!reloads.some((r) => r.told)) sound.clip(ready, quiet, 0.1)
          break
        }
        case 'dry': case 'dash': sound.play(e.type, 0.6 * quiet); break
        case 'jump': case 'airjump': sound.play('jump', 0.5 * quiet, 0, 0.15); break
        case 'windup': sound.play('windup', 0.25 + near * 0.45, pan, 0.03); hud.point(e.x, e.z, false); break
        case 'raise': sound.play('raise', 0.35 + near * 0.5, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'rev': sound.play('rev', 0.35 + near * 0.5, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'rush': sound.play('rush', 0.4 + near * 0.5, pan * 0.8); break
        case 'crash': sound.play('crash', 0.35 + near * 0.6, pan * 0.7); break
        case 'load': sound.play('load', 0.35 + near * 0.5, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'lob': sound.play('lob', 0.35 + near * 0.5, pan * 0.8); break
        case 'whistle': sound.play('whistle', 0.15 + near * 0.6, pan, 0.04); break
        case 'shellLand': sound.play('explode', 0.25 + near * 0.5, pan * 0.7); break
        case 'stomp': sound.play('stomp', 0.4 + near * 0.6, pan * 0.6); break
        case 'fuse': sound.play('fuse', 0.4 + near * 0.5, pan, 0); hud.point(e.x, e.z, false); break
        case 'boom': sound.play('explode', 0.25 + near * 0.55, pan * 0.7, 0.12); break
        case 'sight': sound.play('sight', 0.25 + near * 0.4, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'sightLock': sound.play('sightLock', 0.3 + near * 0.4, pan, 0); break
        case 'hum': sound.play('hum', 0.4 + near * 0.5, pan * 0.7, 0); hud.point(e.x, e.z, false); break
        case 'discharge': sound.play('zap', 0.4 + near * 0.5, pan * 0.6); sound.play('explode', 0.2 + near * 0.5, pan * 0.6); break
        case 'rear': sound.play('raise', 0.45 + near * 0.5, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'coil': sound.play('coil', 0.7, pan * 0.4, 0); hud.point(e.x, e.z, false); break
        case 'hiss': sound.play('hiss', 0.2 + near * 0.3, pan, 0.08); break
        case 'plant': sound.play('arm', 0.2 + near * 0.4, pan, 0); break
        case 'trapOn': sound.play('zap', 0.08 + near * 0.25, pan); break
        case 'zapped': sound.play('zap', 0.95, 0, 0); hud.announce('Stunned', 0.6); break
        case 'split': sound.play('crash', 0.9, 0, 0); sound.play('raise', 0.8, 0, 0); hud.announce('It splits in two'); break
        case 'torch': sound.play('torch', 0.4 + near * 0.5, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'scorch': sound.play('flame', 0.35 + near * 0.6, pan * 0.8, 0.08); break
        case 'snipe': sound.play('snipe', 0.55, pan, 0); hud.point(e.x, e.z, false); break
        case 'snipeHot': sound.play('snipeHot', 0.5, pan, 0); hud.point(e.x, e.z, false); break
        case 'crack': sound.play('crack', 0.7, pan * 0.6, 0.04); break
        case 'screech': sound.play('screech', 0.3 + near * 0.5, pan, 0.05); hud.point(e.x, e.z, false); break
        case 'peck': sound.play('smack', 0.25 + near * 0.5, pan * 0.7, 0.1); break
        case 'crouch': sound.play('shing', 0.5 + near * 0.3, pan, 0.03); hud.point(e.x, e.z, false); break
        case 'bladeRaise': sound.play('shing', (e.value ? 0.3 : 0.5) + near * 0.2, pan, 0.08); hud.point(e.x, e.z, false); break
        case 'bladeDash': sound.play('leap', 0.9, pan * 0.5, 0.04); sound.play('swoosh', 0.8, pan * 0.5); break
        case 'bladeCut': case 'bladeSpin': sound.play('swoosh', 0.45 + near * 0.5, pan * 0.7, 0.1); break
        case 'bladeWave': sound.play('swoosh', 0.8, pan * 0.5, 0.05); sound.play('zap', 0.3, pan * 0.5); break
        case 'veil': sound.play('lock', 0.6, pan * 0.5, 0); sound.play('swoosh', 0.5, pan * 0.5); hud.announce('Threshold', 0.9); break
        case 'phase': {
          // Heard and pointed at where it comes out
          const away = Math.hypot(e.nx - world.player.x, e.nz - world.player.z) || 1, side = ((e.nx - world.player.x) * Math.cos(input.yaw) - (e.nz - world.player.z) * Math.sin(input.yaw)) / away
          sound.play('swoosh', 0.5, side * 0.8, 0.05); sound.play('lock', 0.35, side, 0); hud.point(e.nx, e.nz, false); break
        }
        case 'secondSword': sound.play('shing', 1, 0, 0); sound.play('raise', 0.7, 0, 0); hud.announce('Second sword'); break
        case 'charge': sound.play('charge', 0.2 + near * 0.4, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'bolt': sound.play('bolt', 0.2 + near * 0.4, pan); break
        case 'boltWall': sound.play('wall', 0.7 * near, pan); break
        case 'whiz': sound.play('whiz', 0.7, pan); break
        case 'explode': sound.play('explode', 0.4 + near * 0.5, pan * 0.6); break
        case 'throw': case 'bounce': case 'leap': sound.play(e.type, (e.type === 'leap' ? 0.9 : 0.6) * quiet, e.type === 'bounce' ? pan : 0); break
        case 'specialReady': sound.play('specialReady', 0.4, 0, 0); break
        case 'lunge': sound.play('lunge', 0.5 * near, pan); break
        case 'melee': sound.play('melee', 0.6); break
        case 'meleeHit': sound.play('smack', 0.8); if (mode === 'play') hud.hit('hit'); break
        case 'hurt': sound.play('hurt', 0.8); hud.hurt(); hud.point(e.x, e.z, true); break
        case 'heal': sound.play('heal', 0.35); hud.heal(); break
        case 'death': sound.play('death', 0.8, 0, 0); break
        case 'wave': sound.play('wave', 0.6, 0, 0); hud.announce(world.fight?.boss ? ROOMS[world.room]!.name! : `Wave ${waveNumber(e.value)}`); break
        case 'spin': sound.play('spin', 0.35 + near * 0.4, pan, 0.02); hud.point(e.x, e.z, false); break
        case 'dive': sound.play('dive', 0.5 + near * 0.3, pan * 0.6); hud.point(e.x, e.z, false); break
        case 'bomb': sound.play('lob', 0.6, pan * 0.5); break
        case 'track': sound.play('track', 0.5, pan * 0.5, 0); hud.point(e.x, e.z, false); break
        case 'beam': sound.play('beam', 0.6, pan * 0.4, 0); break
        case 'surge': sound.play('raise', 0.9, 0, 0); hud.announce('Supercharged'); break
        case 'arm': sound.play('arm', 0.35 + near * 0.35, 0, 0); break
        case 'shock': sound.play('zap', 0.3 + near * 0.6, pan * 0.6); break
        case 'drumLit': sound.play('fuse', 0.35 + near * 0.5, pan, 0); hud.point(e.x, e.z, false); break
        case 'drumBlast': sound.play('explode', 0.35 + near * 0.6, pan * 0.7, 0.1); break
        case 'steam': sound.play('steam', near * near * 0.7, pan, 0.03); break
        case 'vent': sound.play('vent', near * near * 0.9, pan, 0.05); break
        case 'saw': sound.play('saw', near * near * (e.value ? 0.5 : 0.2), pan, 0.02); break
        case 'sawCut': sound.play('crash', 0.2 + near * 0.4, pan * 0.7); break
        case 'fell': sound.play('leap', 0.7, 0, 0.02); break
        case 'room': sound.play('wave', 0.5, 0, 0); hud.arrive(e.value); input.yaw = input.pitch = 0; break
        case 'won': sound.play('revive', 0.8, 0, 0); break
        case 'stick': sound.play('smack', 0.35 * near + 0.1, pan); break
        case 'spread': sound.play('lock', 0.3, pan); break
        case 'return': sound.play('leap', 0.8, 0, 0.02); break
        case 'roll': sound.play('dash', 0.5); sound.play('land', 0.4); break
        case 'dual': sound.play('reloaded', 0.8); sound.play('lock', 0.35, -0.3, 0); break
        case 'dualEnd': sound.play('reload', 0.5); break
        case 'blink': sound.play('dash', 0.75, 0, 0.03); break
        case 'nova': sound.play('pop', 0.6); sound.play('slam', 0.4); break
        case 'tracer': sound.play('throw', 0.7); sound.play('track', 0.25, 0, 0); break
        case 'decoy': sound.play('lock', 0.3, 0, 0); break
        case 'vanish': sound.play('reload', 0.4); sound.play('lock', 0.3, 0, 0); break
        case 'stampede': sound.play('dash', 0.9); sound.play('raise', 0.4, 0, 0); break
        case 'knock': sound.play('smack', 0.5, pan); break
        case 'edge': sound.play('flash', 0.35); break
        case 'reap': sound.play('lock', 0.6, 0, 0); sound.play('raise', 0.4, 0, 0); break
        case 'reapEnd': sound.play('reload', 0.4); break
        case 'flash': sound.play('flash', 0.6); break
        case 'guard': sound.play('block', 0.4, 0, 0.04); break
        case 'guardBreak': sound.play('crash', 0.7); sound.play('block', 0.5, 0, 0); break
        case 'guardUp': sound.play('specialReady', 0.4, -0.3, 0); break
        case 'shieldThrow': sound.play('throw', 0.9); sound.play('block', 0.2, 0, 0.05); break
        case 'shieldBounce': sound.play('block', 0.25 + near * 0.4, pan); break
        case 'shieldCatch': sound.play('reloaded', 0.6, -0.3); break
        case 'swing': sound.play('throw', 0.25, 0, 0.05); break
        case 'slice': sound.play('melee', 0.95, 0, 0.06); break
        case 'draw': sound.play(e.value === 2 ? 'block' : 'reload', 0.3, 0.2, 0.03); break
        case 'feed': sound.play('reloaded', 0.45, 0.2, 0.05); break
        case 'dashCut': sound.play('dash', 0.8); sound.play('melee', 0.7, 0, 0.03); break
        case 'toss': sound.play('throw', 0.8); break
        case 'slam': sound.play('slam', 0.5 + Math.min(1, e.nx) * 0.4); break
        case 'jetStart': sound.play('dash', 0.5); break
        case 'jet': sound.play('jet', 0.4, 0, 0.12); break
        case 'rail': if (e.weak) sound.play('rail', 0.3 + 0.45 * world.rifle.power, 0, 0.03); break
        case 'scope': sound.play('dry', 0.35, 0, 0); break
        case 'crit': sound.play('smack', 0.5, 0, 0.03); break
        case 'execute': sound.play('smack', 0.8, 0, 0.02); sound.play('crash', 0.25, 0, 0.05); break
        case 'gold': sound.play(e.weak ? 'lock' : 'block', e.weak ? 0.4 : 0.7, 0, 0); break
        case 'launch': sound.play('launch', 0.6); break
        case 'pop': sound.play('pop', 0.2 + near * 0.45, pan * 0.6); break
        case 'mark': sound.play('mark', 0.45, 0, 0); break
        case 'missile': sound.play('missile', 0.4, -0.3, 0.1); break
        case 'missileHit': sound.play('pop', 0.25 + near * 0.4, pan * 0.6, 0.1); break
        case 'lock': sound.play('lock', 0.5, 0, 0); break
        case 'altReady': sound.play('lock', 0.35, 0.2, 0); break
        case 'block': sound.play('block', 0.8, 0, 0.03); break
        case 'revive': sound.play('revive', 0.8, 0, 0); hud.announce(e.value ? 'Second Wind' : 'Revived'); break
        case 'shieldUp': sound.play('specialReady', 0.3, 0, 0); break
        case 'shieldDown': sound.play('crash', 0.3); break
        case 'waveClear': if (mode === 'play' && e.value === LAST_WAVE) kestrelDown(); sound.play('clear', 0.6, 0, 0); hud.announce(world.fight && isBoss(world.fight.wave) && ROOMS[world.room]!.name ? `${ROOMS[world.room]!.name} destroyed` : 'Clear'); break
        case 'flame': { const cold = world.rifle instanceof Flamethrower && world.rifle.frost; sound.play(cold ? 'gas' : 'flame', (e.weak ? 0.55 : 0.42) * quiet, 0.1, e.weak ? 0.03 : 0.1); break }
        case 'icicle': sound.play('launch', 0.4); sound.play('gas', 0.4); break
        case 'frozen': sound.play('flash', 0.3 * near + 0.1, pan); break
        case 'mend': sound.play('reloaded', 0.35, pan); break
        case 'boost': sound.play('clang', 0.5, 0, 0.03); sound.play('upgrade', 0.35, 0, 0); break
        case 'hammer': sound.play('melee', 0.7); break
        case 'hammerHit': sound.play('clang', 0.6, 0, 0.05); break
        case 'turretThrow': sound.play('throw', 0.7); break
        case 'turretBuild': sound.play('ratchet', 0.15 + near * 0.4, pan, 0); break
        case 'turretUp': sound.play('specialReady', 0.15 + near * 0.25, pan, 0); break
        case 'turretShot': if (world.turrets?.has('cannon')) sound.play('launch', 0.15 + near * 0.35, pan); else sound.play('pew', (e.weak ? 0.2 : 0.1) + near * (e.weak ? 0.4 : 0.2), pan); break
        case 'arc': sound.play('zip', 0.15 * near + 0.05, pan); break
        case 'turretDown': if (e.value) sound.play('reload', 0.5, pan); else { sound.play('crash', 0.3 + near * 0.4, pan); hud.announce('Turret destroyed', 0.9) } break
        case 'summonHurt': sound.play('wall', 0.2 + near * 0.5, pan); break
        case 'droneShot': sound.play('zip', 0.04 + near * 0.1, pan); break
        case 'droneDown': sound.play('pop', 0.15 + near * 0.35, pan); break
        case 'droneUp': sound.play('specialReady', 0.2, pan, 0); break
        case 'order': sound.play('lock', 0.4, 0, 0); break
        case 'noOrder': sound.play('dry', 0.5); break
        case 'droneDive': sound.play('leap', 0.15 + near * 0.3, pan); break
        case 'droneDrop': sound.play('throw', 0.3 * near, pan); break
        case 'droneCharge': sound.play('dash', 0.2 + near * 0.35, pan); break
        case 'droneWave': sound.play('slam', 0.15 + near * 0.35, pan); break
        case 'well': sound.play('dive', 0.12 + near * 0.2, pan); break
        case 'giveShield': sound.play('specialReady', 0.25, pan, 0); break
        case 'giveDamage': sound.play('upgrade', 0.3, pan, 0); break
        case 'land': sound.play('land', Math.min(0.9, e.value * 0.06) * quiet); break
      }
    }
    hearReloads(quiet)
  }

  const cards = new Cards((i) => { world.choose(i); sound.play('upgrade', 0.6, 0, 0); input.onCard = null }, inWords)
  const toCards = (e: CardInput) => cards.input(e)

  const frame = (now: number) => {
    requestAnimationFrame(frame)
    const begun = performance.now()
    const gap = last ? now - last : 1000 / hz
    last = now
    const dt = Math.min(gap / 1000, 0.1)

    const choosing = !!world.offer
    cards.update(world, mode === 'play')
    input.onCard = mode === 'play' && choosing ? toCards : null
    const moving = !choosing && mode !== 'tuning' && !(mode === 'menu' && !fresh)
    let again = false
    if (moving) {
      acc += dt
      let steps = 0
      while (acc >= DT) {
        if (++steps > MAX_STEPS) { acc = 0; break }
        acc -= DT
        if (mode === 'play') {
          input.read(cmd)
          if ((world.deadFor > 0.5 || world.wonFor > 1) && (cmd.reload || (cmd.fire && !wasFire))) again = true
          else if (world.wonFor > 1 && cmd.melee) { world.goOn(); $('unlocked').hidden = true; cmd.melee = false }
          wasFire = cmd.fire
        }
        else if (bench) autopilot(bench.tick++, cmd, world.player.x, world.player.z)
        else Object.assign(cmd, IDLE)
        world.step(cmd)
      }
    }
    if (bench) {
      bench.elapsed += dt
      // Extra explosions on top of the gunfire: a fight busier than any planned room
      if (Math.floor(bench.elapsed * 5) !== Math.floor((bench.elapsed - dt) * 5)) {
        const t = world.targets[Math.floor(Math.random() * world.targets.length)]!
        view.effects.burst(t.x, t.y + 1, t.z, 0, 0.6, 0, 60, 6, 0.12, 0xff4a1c)
      }
    }
    if (moving) { view.react(world, world.tuning); hear(); world.events.clear() }
    if (world.checkpoint !== kept) keepRun()
    if (again) begin(true)
    sound.music(fresh || mode === 'bench' ? null : director.at(world), mode === 'play' ? 1 : PAUSED_MUSIC)

    const inMenuScene = mode === 'menu' && fresh
    if (inMenuScene) orbit += dt * 0.06
    const live = mode === 'play'
    view.render(world, world.tuning, acc / DT, moving ? dt : 0, live || !bench ? input.yaw : cmd.yaw, live || !bench ? input.pitch : cmd.pitch,
      !inMenuScene, inMenuScene ? orbit : undefined)
    input.zoom = view.magnified
    if (view.footstep && live) sound.play('step', 0.35, 0, 0.12)
    if (mode === 'play' || mode === 'tuning') hud.update(world, world.tuning, mode === 'play' && !choosing ? dt : 0, input.yaw)

    const work = performance.now() - begun
    if (skip > 0) skip--
    else {
      recent.add(gap, work)
      if (bench && bench.elapsed > 0) bench.log.add(gap, work)
    }
    if (mode === 'play' || mode === 'bench') overlay.update(dt, view.renderer.info.render.calls, view.pixels)
    if (bench) {
      const left = Math.max(0, Math.ceil(bench.until - bench.elapsed)), text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
      if ($('bench-left').textContent !== text) $('bench-left').textContent = text
      if (bench.elapsed >= bench.until) endBench()
    }
  }

  if ('__test' in window) Object.assign(window, { __game: { get world() { return world }, get mode() { return mode }, input, view, sound, tuning, startBench, recent } })
  setMode('menu')
  status.textContent = 'Ready'
  for (const b of document.querySelectorAll('button:disabled')) (b as HTMLButtonElement).disabled = false
  showDebug()
  showDesktop()
  requestAnimationFrame(frame)
}
const IDLE = newCommand()

start().catch((e: unknown) => {
  console.error(e)
  $('status').textContent = `Could not start: ${e instanceof Error ? e.message : String(e)}`
  $('status').className = 'bad'
})
