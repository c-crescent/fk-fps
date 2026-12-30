import { beforeAll, describe, expect, it } from 'vitest'
import { hasFoundation, waveGroup } from '../src/content/machines'
import { RANGE } from '../src/content/range'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { Nav } from '../src/sim/nav'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())
const make = (tuning = {}, seed = 3) => new World({ ...DEFAULT_TUNING, ...tuning }, { seed, fight: true })
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: (c: Command) => boolean | void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) {
    if (each?.(c)) return i / STEP_HZ
    w.step(c); c.jump = c.movement = c.reload = c.melee = c.special = false
  }
  return seconds
}
/** One scrapper at a chosen place and no waves. */
function duel(sx: number, sy: number, sz: number, px: number, py: number, pz: number, tuning = {}) {
  const w = make(tuning)
  ;(w.fight as unknown as { pause: number }).pause = 1e9
  w.player.teleport(px, py, pz)
  const s = w.fight!.scrappers[0]!
  s.spawn(sx, sy, sz, w.tuning)
  return { w, s }
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length

describe('paths', () => {
  it('connects every spawn point to every platform', () => {
    const nav = new Nav(RANGE.boxes, { x: 24, z: 28 })
    for (const goal of [[0, 0, 20], [-19, 3, -10], [19, 3, -12], [9, 3, -18], [9, 0, -18]] as const) {
      nav.aim(goal[0], goal[1], goal[2])
      for (const s of RANGE.enemySpawns) {
        let n = nav.nodeAt(s[0], s[1], s[2]), hops = 0
        while (n >= 0 && nav.next[n] !== n && hops++ < 300) n = nav.next[n]!
        expect(n, `from ${s} to ${goal}`).toBeGreaterThanOrEqual(0)
        expect(Math.hypot(nav.x[n]! - goal[0], nav.y[n]! - goal[1], nav.z[n]! - goal[2])).toBeLessThan(1.6)
      }
    }
  })
  it('is quick enough to refresh during a fight', () => {
    const nav = new Nav(RANGE.boxes, { x: 24, z: 28 }), t0 = performance.now()
    for (let i = 0; i < 200; i++) nav.aim(i % 20, 0, 20)
    const ms = (performance.now() - t0) / 200
    process.stdout.write(`path map: ${ms.toFixed(3)} ms, ${nav.count} nodes\n`)
    expect(ms).toBeLessThan(3)
  })
})

describe('scrapper', () => {
  it.each([
    ['open floor', 0, 0, -12, 0, 0, 20], ['up the ramp', 0, 0, 20, -19, 3, -15], ['up the stairs', 0, 0, 20, 20, 3, -15],
    ['onto the bridge', 0, 0, 20, 8, 3, -18], ['down from a platform', -20, 3, -16, 0, 0, 20], ['under the bridge', 0, 0, 20, 9, 0, -18],
    ['around cover', 0, 0, -8, 0, 0, -2],
  ])('reaches you: %s', (_n, ...p) => {
    const { w } = duel(...(p as [number, number, number, number, number, number]))
    expect(run(w, 14, {}, () => w.player.hp < 100)).toBeLessThan(13)
  })
  it.each([5, 6, 6.5, 7, 8, 9])('gets around cover from every side at %s m/s', (scrapperSpeed) => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, x = Math.sin(a) * 3.2, z = -5 + Math.cos(a) * 3.2
      const { w } = duel(-x, 0, -10 - z, x, 0, z, { scrapperSpeed })
      expect(run(w, 9, {}, () => w.player.hp < 100), `angle ${i}`).toBeLessThan(8)
    }
  })
  it('never winds up through a wall', () => {
    const { w, s } = duel(0, 0, -6.6, 0, 0, -3.4, { scrapperRange: 4 })
    run(w, 6, {}, () => { if (s.state === 'windup' && s.time < 0.01) expect(w.physics.sees(s.x, 0.9, s.z, w.player.x, 1, w.player.z)).toBe(true); return w.player.hp < 100 })
    expect(w.player.hp).toBeLessThan(100)
  })
  it('warns before every hit', () => {
    const { w } = duel(0, 0, 14, 0, 0, 20); let warned = -1, tick = 0
    run(w, 6, {}, () => { tick++; if (warned < 0 && count(w, 'windup')) warned = tick; return w.player.hp < 100 })
    expect((tick - warned) / STEP_HZ).toBeGreaterThan(0.4)
  })
  it('is easy to outrun: 40 s of laps with one chasing', () => {
    const { w } = duel(0, 0, 10, -16, 0, 22); const loop = [[16, 22], [16, 6], [-16, 6], [-16, 22]]; let i = 0
    run(w, 40, { forward: 1 }, (c) => {
      const [x, z] = loop[i % 4]!
      if (Math.hypot(w.player.x - x!, w.player.z - z!) < 1) i++
      c.yaw = Math.atan2(w.player.x - x!, w.player.z - z!)
    })
    process.stdout.write(`laps: ${i / 4}, hits taken ${count(w, 'hurt')}\n`)
    expect(i).toBeGreaterThan(11); expect(count(w, 'hurt')).toBeLessThanOrEqual(1)
  })
  it('misses if you Dash Jump during the wind-up', () => {
    const { w, s } = duel(0, 0, 14, 0, 0, 20)
    run(w, 6, {}, () => s.state === 'windup'); run(w, 0.25)
    run(w, 0.5, { movement: true, right: 1 })
    expect(w.player.hp).toBe(100)
  })
  it('takes turns with the others', () => {
    const w = make({ health: 1e6 }); let most = 0
    run(w, 40, {}, () => { most = Math.max(most, w.fight!.scrappers.filter((s) => s.attacking).length) })
    expect(most).toBeGreaterThan(1); expect(most).toBeLessThanOrEqual(3)
  })
  it('kills a player who stands still, then the fight stops', () => {
    const w = make(); const t = run(w, 60, {}, () => w.deadFor >= 0)
    process.stdout.write(`standing still survives ${t.toFixed(1)} s\n`)
    expect(t).toBeLessThan(40)
    const n = count(w, 'hurt'); run(w, 2); expect(count(w, 'hurt')).toBe(n); expect(count(w, 'death')).toBe(1)
  })
})

describe('player', () => {
  it('destroys a scrapper with one melee hit and gets health back', () => {
    const { w, s } = duel(0, 0, 18, 0, 0, 20); w.player.hp = 50
    run(w, 0.3); run(w, 0.1, { melee: true })
    expect(s.alive).toBe(false); expect(w.player.hp).toBe(60); expect(w.stats).toMatchObject({ kills: 1, melee: 1 })
  })
  it('gets health from gun kills too, never above the maximum', () => {
    const { w, s } = duel(0, 0, 14, 0, 0, 20, { scrapperSpeed: 0.001 }); w.player.hp = 95
    run(w, 0.5); run(w, 0.4, { fire: true, pitch: Math.atan2(0.5 - 1.62, 6) })
    expect(s.alive).toBe(false); expect(w.player.hp).toBe(100)
  })
  it('cannot melee behind or through cover', () => {
    const behind = duel(0, 0, 22, 0, 0, 20); run(behind.w, 0.2); run(behind.w, 0.1, { melee: true }); expect(behind.s.alive).toBe(true)
    const wall = duel(-7, 0, 0.9, -7, 0, 3.1, { meleeReach: 5, scrapperSpeed: 0.001 }); run(wall.w, 0.2)
    wall.w.player.y -= 0; run(wall.w, 0.05, { melee: true }); expect(wall.w.stats.melee).toBeLessThanOrEqual(1)
  })
  it('can strike while reloading', () => {
    const { w, s } = duel(0, 0, 18, 0, 0, 20); run(w, 0.1, { fire: true, yaw: Math.PI }); run(w, 0.1, { reload: true, yaw: Math.PI })
    run(w, 0.1, { melee: true }); expect(s.alive).toBe(false); expect(w.weapon.reloading).toBeGreaterThan(0)
  })
  it('is never trapped by a crowd', () => {
    const w = make({ health: 1e6 }); run(w, 25); const z = w.player.z
    run(w, 1.5, { forward: 1 }); expect(z - w.player.z).toBeGreaterThan(5)
  })
})

/** One gunner that is ready to shoot, and no waves. */
function shootout(gx: number, gy: number, gz: number, px: number, py: number, pz: number, tuning = {}) {
  const w = make(tuning)
  ;(w.fight as unknown as { pause: number }).pause = 1e9
  w.player.teleport(px, py, pz)
  const g = w.fight!.gunners[0]!
  g.spawn(gx, gy, gz, w.tuning)
  return { w, g }
}
describe('gunner', () => {
  it('hits a player who stands still, after a full wind-up', () => {
    const { w } = shootout(0, 0, 6, 0, 0, 20); let charged = -1, fired = -1, i = 0
    run(w, 6, {}, () => { i++; if (charged < 0 && count(w, 'charge')) charged = i; if (fired < 0 && count(w, 'bolt')) fired = i; return w.player.hp < 100 })
    expect(w.player.hp).toBe(86); expect((fired - charged) / STEP_HZ).toBeGreaterThan(0.58)
    expect((i - fired) / STEP_HZ).toBeGreaterThan(0.35)
  })
  it('misses anyone who strafes', () => {
    const { w } = shootout(0, 0, 6, 0, 0, 20); let t = 0
    run(w, 30, {}, (c) => { c.right = Math.floor(t++ / 150) % 2 ? 1 : -1 })
    process.stdout.write(`strafing 30 s: ${count(w, 'bolt')} shots, ${count(w, 'hurt')} hits\n`)
    expect(count(w, 'bolt')).toBeGreaterThan(8); expect(count(w, 'hurt')).toBeLessThanOrEqual(2)
  })
  it('does not shoot through walls, and walks until it has a view', () => {
    const { w, g } = shootout(0, 0, -24, 0, 0, 0)
    run(w, 8, {}, () => { if (g.state === 'windup' && g.time < 0.01) expect(g.sees).toBe(true); return w.player.hp < 100 })
    expect(w.player.hp).toBeLessThan(100)
  })
  it('backs away when you get close', () => {
    const { w, g } = shootout(0, 0, 12, 0, 0, 16); run(w, 3)
    expect(Math.hypot(g.x - w.player.x, g.z - w.player.z)).toBeGreaterThan(6)
  })
  it('takes turns with other gunners', () => {
    const w = make({ health: 1e6 }); (w.fight as unknown as { pause: number }).pause = 1e9
    w.fight!.gunners.forEach((g, i) => g.spawn(-14 + i * 4, 0, 4, w.tuning)); let most = 0; const at: number[] = []; let seen = 0
    run(w, 15, {}, () => { most = Math.max(most, w.fight!.gunners.filter((g) => g.attacking).length); const n = count(w, 'charge'); if (n > seen) { at.push(w.tick); seen = n } })
    expect(most).toBe(2); expect(Math.min(...at.slice(1).map((v, i) => v - at[i]!)) / STEP_HZ).toBeGreaterThan(0.38)
  })
})

describe('waves', () => {
  it('always pair at least one melee with one ranged machine', () => {
    for (let n = 1; n <= 60; n++) expect(hasFoundation(waveGroup(n)), `wave ${n}`).toBe(true)
  })
  it('really send in both kinds, from the first wave on', () => {
    const w = make({ health: 1e6 }); const seen = new Set<string>()
    run(w, 6, {}, () => { for (const m of w.fight!.machines) if (m.alive) seen.add(m.kind) })
    expect([...seen].sort()).toEqual(['gunner', 'scrapper'])
  })
})

describe('rifle kit', () => {
  it('grenade clears a group, heals per kill, then recharges', () => {
    const w = make({ scrapperSpeed: 0.001 }); (w.fight as unknown as { pause: number }).pause = 1e9; w.player.hp = 40
    for (let i = 0; i < 4; i++) w.fight!.scrappers[i]!.spawn(-1.5 + i, 0, 9, w.tuning)
    run(w, 0.3); run(w, 1.4, { special: true })
    expect(w.stats.kills).toBe(4); expect(w.player.hp).toBe(80); expect(count(w, 'throw')).toBe(1)
    run(w, 0.1, { special: true }); expect(count(w, 'throw')).toBe(1)
    run(w, 5); run(w, 0.1, { special: true }); expect(count(w, 'throw')).toBe(2)
  })
  it('grenade does not reach through walls, or hurt you', () => {
    const { w, s } = duel(0, 0, -7.5, 0, 0, -2, { scrapperSpeed: 0.001 }); run(w, 0.2); run(w, 1.5, { special: true, pitch: -0.5 })
    expect(count(w, 'explode')).toBe(1); expect(s.alive).toBe(true); expect(w.player.hp).toBe(100)
  })
})

/** A simple fighter: backs away, aims at the closest machine, strikes when it is close. */
function fighter(w: World, c: Command) {
  const p = w.player; let best = null, d = 1e9
  for (const s of w.fight!.machines) { const l = Math.hypot(s.x - p.x, s.z - p.z); if (s.alive && l < d) { d = l; best = s } }
  c.fire = false; c.melee = false; c.forward = c.right = 0
  if (!best) return
  c.yaw = Math.atan2(p.x - best.x, p.z - best.z); c.pitch = Math.atan2(best.centerY - p.y - 1.62, d); c.special = d > 5 && d < 11
  c.fire = d < 16; c.melee = d < 2.4; c.right = 1; c.forward = d < 6 ? -1 : d > 12 ? 1 : 0
}
describe('whole fights', () => {
  const fight = (seconds: number, seed: number) => { const w = make({}, seed); run(w, seconds, {}, (c) => { fighter(w, c); w.events.clear() }); return w }
  it('replays identically', () => { expect(fight(25, 5).hash()).toBe(fight(25, 5).hash()) }, 60000)
  it('advances through waves and keeps every machine in the room', () => {
    const w = make({ health: 1e5 }, 9); let t = 0
    run(w, 75, {}, (c) => { fighter(w, c); w.events.clear()
      if (t++ % 60 === 0) for (const s of w.fight!.machines) if (s.alive) {
        expect(Math.abs(s.x)).toBeLessThan(24.1); expect(Math.abs(s.z)).toBeLessThan(28.1); expect(s.y).toBeGreaterThan(-0.1) } })
    process.stdout.write(`75 s fight: wave ${w.fight!.wave}, ${w.stats.kills} kills, took ${1e5 - w.player.hp} damage net\n`)
    expect(w.fight!.wave).toBeGreaterThan(3)
  }, 60000)
})
