import { beforeAll, describe, expect, it } from 'vitest'
import { BOSS_ROOM, LAST_WAVE, ROOMS } from '../src/content/rooms'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { CHARGE_AT, POD, type Kestrel, type KestrelState } from '../src/sim/kestrel'
import type { Machine } from '../src/sim/machine'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command) => boolean | void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) { if (each?.(c)) return i / STEP_HZ; w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = c.alt = false }
  return seconds
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length
/** Only the Kestrel, no Scrappers. */
function duel(x = 0, z = 19, tuning = {}, boss = true, room = BOSS_ROOM, seed = 3): { w: World; k: Kestrel } {
  const w = new World({ ...DEFAULT_TUNING, health: 1e6, ...tuning }, { seed, fight: true, room }), k = w.fight!.kestrels[0]!
  w.fight!.nextIn(1e9); w.player.teleport(x, 0.05, z); k.boss = boss; k.spawn(0, 0, z > 0 ? -12 : 12, w.tuning)
  return { w, k }
}
const lost = (w: World) => w.tuning.health - w.player.hp
/** Runs until a state begins. */
const until = (w: World, k: Kestrel, state: KestrelState, seconds = 40, cmd: Partial<Command> = {}) => { const t = run(w, seconds, cmd, () => k.state === state); expect(t, `never reached ${state}`).toBeLessThan(seconds); w.player.hp = w.tuning.health }
const HIDING: [number, number][] = [[0, 19], [0, 0], [11, 1.8], [13, 0], [-5.5, 11.5], [-5.5, -7.6], [21.4, 21.4], [-21.4, 0], [5.5, 21]]
const nearestTower = (w: World, k: Kestrel) => Math.min(99, ...w.physics.towers.map((b) => Math.hypot(Math.max(0, Math.abs(k.x - b.x) - b.hx), Math.max(0, Math.abs(k.z - b.z) - b.hz))))

describe('Kestrel: flight', () => {
  it.each(HIDING)('player at %d, %d: keeps attacking, bombs, stays clear of walls and pillars', (x, z) => {
    const { w, k } = duel(x, z), seen = new Set<string>(); let near = 99, attacks = 0, was = false, idle = 0, longest = 0
    run(w, 45, {}, () => {
      seen.add(k.state); if (k.attacking && !was) attacks++; was = k.attacking; idle = k.attacking ? 0 : idle + 1; longest = Math.max(longest, idle)
      if (k.state !== 'spawn') { near = Math.min(near, nearestTower(w, k)); if (k.y > 5.2 || k.y < 4.5) throw new Error(`height ${k.y}`) }
      if (Math.abs(k.x) > 19.1 || Math.abs(k.z) > 19.1) throw new Error('left the arena')
    })
    process.stdout.write(`kestrel vs ${x},${z}: ${attacks} attacks, longest pause ${(longest / 120).toFixed(1)} s, pillar gap ${near.toFixed(1)} m, ${lost(w).toFixed(0)} damage in 45 s standing still\n`)
    expect(seen).toContain('run'); expect(near).toBeGreaterThan(2.2); expect(attacks).toBeGreaterThan(8); expect(longest / 120).toBeLessThan(8)
  }, 60000)
  it('stays in bounds against a moving player, also as an enemy in the other rooms', () => {
    for (const room of [0, 1, 2, 3]) {
      const { w, k } = duel(0, ROOMS[room]!.spawn[2], {}, room === 3, room); let i = 0, attacks = 0, was = false
      run(w, 40, {}, (c) => { c.yaw = i / 300; c.forward = i % 400 < 260 ? 1 : 0; c.right = Math.sin(i / 90) > 0 ? 1 : -1; c.jump = i++ % 170 === 0; if (k.attacking && !was) attacks++; was = k.attacking
        const { x, z } = ROOMS[room]!.walls; if (Math.abs(k.x) > x - 2.9 || Math.abs(k.z) > z - 2.9 || !Number.isFinite(k.x)) throw new Error(`left room ${room}`)
        if (k.state !== 'spawn' && nearestTower(w, k) < 1.2) throw new Error(`inside a pillar in room ${room}`) })
      expect(attacks, `room ${room}`).toBeGreaterThan(5)
    }
  }, 60000)
})

describe('Kestrel: bombing run', () => {
  it('flies straight past you, locks its heading and flies on with its back to you for over a second', () => {
    for (const [x, z] of HIDING) {
      const { w, k } = duel(x, z); until(w, k, 'run'); const yaw = k.yaw; let close = 99, back = 0
      run(w, 5, {}, () => {
        if (k.state !== 'run' && k.state !== 'away') return true
        expect(k.yaw).toBe(yaw); const dx = w.player.x - k.x, dz = w.player.z - k.z, d = Math.hypot(dx, dz); close = Math.min(close, d)
        if ((dx * Math.sin(k.yaw) + dz * Math.cos(k.yaw)) / d < -0.3) back++
      })
      expect(close, `${x},${z}`).toBeLessThan(12); expect(back / 120, `${x},${z}`).toBeGreaterThan(1)
      // Then it needs time to come round
      const turned = run(w, 5, {}, () => Math.abs(Math.atan2(Math.sin(Math.atan2(w.player.x - k.x, w.player.z - k.z) - k.yaw), Math.cos(Math.atan2(w.player.x - k.x, w.player.z - k.z) - k.yaw))) < 0.4); expect(turned).toBeGreaterThan(0.3)
    }
  }, 60000)
  it('one marked circle, then five small ones; the first one lands where you were', () => {
    const { w, k } = duel(0, 0); until(w, k, 'run'); run(w, 5, {}, () => count(w, 'bomb') > 0); run(w, 0.02)
    const on = () => w.fight!.shells.items.filter((s) => s.on); expect(on().length).toBe(1); const b = on()[0]!; expect(b.radius).toBe(3.4); expect(Math.hypot(b.x, b.z)).toBeLessThan(0.1)
    run(w, 1.4); expect(on().length).toBe(5); expect(lost(w)).toBe(25); for (const s of on()) { expect(s.radius).toBe(1.6); expect(s.y).toBeCloseTo(0, 1) }
    run(w, 1); expect(on().length).toBe(0); expect(lost(w)).toBe(25)   // the middle is safe from the pieces
  })
  it('running out of the big circle in any direction is possible in time', () => {
    for (const yaw of [0, 1, 2, 3, 4, 5]) { const { w, k } = duel(0, 0); until(w, k, 'run'); run(w, 5, {}, () => count(w, 'bomb') > 0); run(w, 1.35, { yaw, forward: 1 }); expect(lost(w), `yaw ${yaw}`).toBe(0) }
  })
  it('hiding behind a pillar brings the bomb', () => {
    const { w, k } = duel(0, 19); until(w, k, 'hover')
    // Always steps to the far side of a pillar
    const t = run(w, 20, {}, () => { const dx = 11 - k.x, dz = -k.z, l = Math.hypot(dx, dz) || 1; if (k.state === 'hover' || k.state === 'setup') { w.player.x = w.player.px = 11 + (dx / l) * 2.1; w.player.z = w.player.pz = (dz / l) * 2.1 } return count(w, 'bomb') > 0 }); expect(t).toBeLessThan(20)
  })
})

describe('Kestrel: guns', () => {
  it('warns, then fires ten shots; standing still hurts, strafing does not', () => {
    const still = duel(0, 6); until(still.w, still.k, 'spin'); const wind = run(still.w, 3, {}, () => still.k.state === 'guns'); expect(wind).toBeCloseTo(0.6, 1); run(still.w, 1.8); expect(count(still.w, 'bolt')).toBe(10); expect(lost(still.w)).toBeGreaterThan(40)
    let worst = 0
    for (const right of [-1, 1]) for (const seed of [3, 4, 5]) { const { w, k } = duel(0, 6, {}, true, BOSS_ROOM, seed); until(w, k, 'spin'); const yaw = Math.atan2(w.player.x - k.x, w.player.z - k.z); run(w, 2.6, { yaw, right }); worst = Math.max(worst, lost(w)) }
    expect(worst).toBeLessThanOrEqual(8)
  })
  it('pillars stop the shots, and it never starts firing without seeing you', () => {
    const { w, k } = duel(11, 1.8); let blind = 0, was: KestrelState = 'spawn'
    run(w, 40, {}, () => { if (k.state === 'spin' && was !== 'spin' && !w.physics.sees(k.x, k.y + 0.45, k.z, w.player.x, w.player.y + 1.2, w.player.z)) blind++; was = k.state }); expect(blind).toBeLessThanOrEqual(1)
  })
  it('turns slowly while firing, so passing underneath gets you behind it', () => {
    const { w, k } = duel(0, 6); until(w, k, 'spin'); const yaw = Math.atan2(k.x - w.player.x, k.z - w.player.z) + Math.PI; let best = 1
    run(w, 1.8, { yaw, forward: 1, movement: true }, () => { const dx = w.player.x - k.x, dz = w.player.z - k.z; best = Math.min(best, (dx * Math.sin(k.yaw) + dz * Math.cos(k.yaw)) / (Math.hypot(dx, dz) || 1)) }); expect(best).toBeLessThan(-0.2)
  })
})

describe('Kestrel: supercharged', () => {
  const hot = (x = 0, z = 6, tuning = {}) => { const d = duel(x, z, tuning); until(d.w, d.k, 'hover'); d.k.hp = d.k.maxHp * (CHARGE_AT - 0.01); until(d.w, d.k, 'track'); return d }
  it('starts at 30% health in the boss fight, never as a normal enemy', () => {
    const { w, k } = duel(0, 6); run(w, 12); expect(k.charged).toBe(false); expect(count(w, 'track')).toBe(0); k.hp = k.maxHp * 0.31; run(w, 6); expect(k.charged).toBe(false)
    k.hp = k.maxHp * 0.29; until(w, k, 'surge', 8); expect(k.alive).toBe(true); const seen = new Set<string>(); run(w, 25, {}, () => { seen.add(k.state) }); for (const s of ['guns', 'beam', 'run']) expect(seen).toContain(s)
    const n = duel(0, 6, {}, false); expect(n.k.hp).toBe(900); n.k.hp = 50; run(n.w, 30); expect(n.k.charged).toBe(false); expect(count(n.w, 'track')).toBe(0)
  })
  it('the line follows you, stops for 0.4 s, then fires exactly there', () => {
    const { w, k } = hot(); run(w, 0.8, { right: 1 }); expect(lost(w)).toBe(0); until(w, k, 'lock'); const a = { ...k.ray }, yaw = k.yaw; run(w, 0.39); expect({ ...k.ray }).toEqual(a); run(w, 0.05); expect(k.state).toBe('beam'); run(w, 0.5)
    expect(k.yaw).toBe(yaw); expect(lost(w)).toBeGreaterThanOrEqual(25)
  })
  it('the beam follows slowly: stopping after one step gets you hit, moving on does not', () => {
    for (const right of [-1, 1]) for (const z of [6, 0, 14]) {
      const go = (seconds: number) => { const { w, k } = hot(0, z); until(w, k, 'lock'); const yaw = Math.atan2(w.player.x - k.x, w.player.z - k.z), heading = k.yaw; run(w, seconds, { yaw, right }); run(w, 2.3 - seconds, {}, () => k.state === 'hover'); expect(k.state === 'hover' || k.yaw === heading).toBe(true); return lost(w) }
      expect(go(0.42), `one step, z ${z}`).toBeGreaterThan(0); expect(go(2.2), `moving on, z ${z}`).toBe(0)
    }
  })
  it('turns no faster than its limit', () => {
    const { w, k } = hot(); until(w, k, 'beam'); const r = k.ray; w.player.x = w.player.px = 8; let last = { ...r }, most = 0
    run(w, 1.5, {}, () => { most = Math.max(most, Math.acos(Math.min(1, last.dx * r.dx + last.dy * r.dy + last.dz * r.dz)) * STEP_HZ * 180 / Math.PI); last = { ...r }; expect(Math.hypot(r.dx, r.dy, r.dz)).toBeCloseTo(1, 5) }); expect(most).toBeGreaterThan(15); expect(most).toBeLessThan(18.5)
  })
  it('stops at pillars', () => {
    const { w, k } = hot(); let t = 0
    // Steps behind the nearest pillar while the line still follows
    const b = w.physics.towers.reduce((m, o) => (Math.hypot(o.x - k.x, o.z - k.z) < Math.hypot(m.x - k.x, m.z - k.z) ? o : m)), l = Math.hypot(b.x - k.x, b.z - k.z)
    run(w, 3, {}, () => { w.player.x = w.player.px = b.x + ((b.x - k.x) / l) * 2.2; w.player.z = w.player.pz = b.z + ((b.z - k.z) / l) * 2.2; if (k.state === 'beam') t++; return k.state === 'hover' })
    expect(t).toBeGreaterThan(100); expect(lost(w)).toBe(0)
  })
  it('getting behind it during the laser is possible', () => { const { w, k } = hot(); until(w, k, 'lock'); const yaw = k.yaw; run(w, 2.1); expect(k.yaw).toBe(yaw); expect(k.state).toBe('beam') })
})

describe('Kestrel: being hit', () => {
  it('a gun pod can be hit at any time from wherever you stand', () => {
    const { w, k } = duel(0, 0); until(w, k, 'hover'); let open = 0, all = 0; const byState = new Map<string, [number, number]>()
    run(w, 60, { right: 1 }, (c) => {
      c.yaw += 0.002; if (w.tick % 10) return
      const p = w.player, eye = p.y + 1.6; if (!w.physics.sees(p.x, eye, p.z, k.x, k.y + 0.3, k.z)) return
      const hit = [1, -1].some((side) => [-0.6, 0, 0.6].some((f) => { const s = Math.sin(k.yaw), co = Math.cos(k.yaw), dx = k.x + co * side * POD.side + s * (POD.forward + f) - p.x, dy = k.y + POD.up - eye, dz = k.z - s * side * POD.side + co * (POD.forward + f) - p.z, l = Math.hypot(dx, dy, dz)
        const c1 = w.physics.castPast(p.x, eye, p.z, dx / l, dy / l, dz / l, 60)?.collider.handle; return c1 === k.head.handle || c1 === k.twin!.handle }))
      all++; if (hit) open++; const b = byState.get(k.state) ?? [0, 0]; b[0] += hit ? 1 : 0; b[1]++; byState.set(k.state, b)
    })
    process.stdout.write(`a pod in view ${(100 * open / all).toFixed(1)}% of the time: ${[...byState].map(([n, [a, b]]) => `${n} ${Math.round(100 * a / b)}%`).join(', ')}\n`); expect(open / all).toBeGreaterThan(0.98)
  })
  it('both pods count as weak, the body does not', () => {
    for (const [side, weak] of [[POD.side, 1], [-POD.side, 1], [0, 0]] as const) {
      const { w, k } = duel(0, 0); until(w, k, 'hover'); k.step = () => {}; const p = w.player, x = k.x + Math.cos(k.yaw) * side, z = k.z - Math.sin(k.yaw) * side, d = Math.hypot(x - p.x, z - p.z)
      w.tuning.spread = 0; run(w, 0.05, { yaw: Math.atan2(p.x - x, p.z - z), pitch: Math.atan2(k.y + (side ? POD.up : 0.6) - p.y - 1.62, d), fire: true }); expect(w.stats.hits).toBeGreaterThan(0); expect(w.stats.weakHits > 0 ? 1 : 0, `side ${side}`).toBe(weak)
    }
  })
  it('cannot be pushed, and grenades, marks and slowing work on it', () => { const { w, k } = duel(0, 0); until(w, k, 'hover'); (k as Machine).shove(50, 0, 1); const x = k.x; run(w, 0.1); expect(Math.abs(k.x - x)).toBeLessThan(1.2); k.slowFor = k.frostFor = k.markFor = 5; const hp = k.hp; k.damage(10); expect(hp - k.hp).toBeGreaterThan(10); run(w, 6); expect(k.alive).toBe(true) })
})

describe('the boss fight', () => {
  const boss = (tuning = {}, seed = 5) => new World({ ...DEFAULT_TUNING, health: 1e6, ...tuning }, { seed, fight: true, upgrades: true, wave: LAST_WAVE })
  it('sends group after group, some of which shoot, whether or not you deal with them, never a crowd', () => {
    const w = boss(), f = w.fight!; let most = 0, came = 0, was = 0; const seen = new Set<string>(), others = () => f.machines.filter((m) => m.alive && m.kind !== 'kestrel')
    run(w, 40, {}, () => { const now = others(); for (const m of now) seen.add(m.kind); most = Math.max(most, now.length); if (now.length > was) came += now.length - was; was = now.length })
    expect(most).toBeGreaterThan(4); expect(most).toBeLessThanOrEqual(7); expect([...seen].sort()).toEqual(['gunner', 'scrapper'])
    run(w, 40, {}, () => { const now = others(); if (now.length > was) came += now.length - was; was = now.length; if (w.tick % 900 === 0) for (const m of now) m.damage(1e6) })
    expect(w.room).toBe(BOSS_ROOM); expect(f.boss?.alive).toBe(true); expect(came).toBeGreaterThanOrEqual(18)
  })
  it('ends when the Kestrel falls: Scrappers fall too, nothing stays in the air, and the run is won', () => {
    const w = boss({ health: 100 }), f = w.fight!; run(w, 12, {}, () => { w.player.hp = 100 }); w.player.hp = 1; f.boss!.damage(1e9); run(w, 0.05); expect(f.boss).toBeNull(); expect(f.aliveCount).toBe(0); expect(f.bolts.items.some((b) => b.on) || f.shells.items.some((s) => s.on)).toBe(false)
    run(w, 2); expect(w.deadFor).toBe(-1); expect(w.wonFor).toBeGreaterThan(0); expect(count(w, 'won')).toBe(1); run(w, 10); expect(f.aliveCount).toBe(0)
  })
  it('replays identically', () => { const go = () => { const w = boss(); let i = 0; run(w, 30, {}, (c) => { c.yaw = i++ / 200; c.forward = 1; c.fire = i % 3 === 0 }); return w.hash() }; expect(go()).toBe(go()) })
  it('a simple player who strafes and shoots can win: how long does it take?', () => {
    const out: string[] = []
    for (const [name, aim, gun] of [['body only', 0, 0], ['always a gun', 0, 1], ['a gun, a third misses', 0.33, 1], ['a gun, two thirds miss', 0.66, 1]] as const) {
      const w = boss({}, 8), k = w.fight!.kestrels[0]!; let i = 0
      const t = run(w, 200, {}, (c) => { i++; const near = Math.cos(k.yaw) * (w.player.x - k.x) - Math.sin(k.yaw) * (w.player.z - k.z) > 0 ? POD.side : -POD.side, dx = k.x + gun * (Math.cos(k.yaw) * near + Math.sin(k.yaw) * POD.forward) - w.player.x, dy = k.y + (gun ? POD.up : 0.75) - w.player.y - 1.62, dz = k.z + gun * (Math.cos(k.yaw) * POD.forward - Math.sin(k.yaw) * near) - w.player.z, off = i % 90 < 90 * aim ? 0.5 : 0
        c.yaw = Math.atan2(-dx, -dz) + off; c.pitch = Math.atan2(dy, Math.hypot(dx, dz)); c.fire = k.alive; c.right = Math.sin(i / 260) > 0 ? 1 : -1; c.forward = Math.hypot(dx, dz) > 12 ? 1 : 0; c.reload = w.weapon.ammo === 0; return w.wonFor >= 0 })
      out.push(`${name}: ${t.toFixed(0)} s, ${lost(w).toFixed(0)} damage taken, ${w.stats.weakHits} weak hits`); expect(t).toBeLessThan(200)
    }
    process.stdout.write(`boss without upgrades. ${out.join('; ')}\n`)
  }, 60000)
})
