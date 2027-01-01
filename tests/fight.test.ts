import { beforeAll, describe, expect, it } from 'vitest'
import { arrivalOrder, CYCLE_2, hasFoundation, KINDS, ROLES, THREAT, STEEP_EVERY, threatOf, waveBudget, waveGroup, waveStep } from '../src/content/machines'
import { RANGE } from '../src/content/range'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { CANNON } from '../src/sim/mortar'
import { Nav } from '../src/sim/nav'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { tilted } from '../src/sim/stomper'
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

/** One stomper and no waves. */
function giant(sx: number, sy: number, sz: number, px: number, py: number, pz: number, tuning = {}) {
  const w = make(tuning)
  ;(w.fight as unknown as { pause: number }).pause = 1e9
  w.player.teleport(px, py, pz)
  const s = w.fight!.stompers[0]!
  s.spawn(sx, sy, sz, w.tuning)
  return { w, s }
}
describe('stomper', () => {
  it('hits a player who stays on the floor, after a long warning', () => {
    const { w } = giant(0, 0, 10, 0, 0, 20); let raised = -1, i = 0
    run(w, 6, {}, () => { i++; if (raised < 0 && count(w, 'raise')) raised = i; return w.player.hp < 100 })
    expect(w.player.hp).toBe(75); expect((i - raised) / STEP_HZ).toBeGreaterThan(1.2)
  })
  it.each([14, 9, 3])('one normal jump clears the ring from %s m away, with time to spare', (far) => {
    let safe = 0
    for (let lead = 0; lead <= 0.7; lead += 0.05) {
      const { w, s } = giant(0, 0, 20 - far, 0, 0, 20, { stomperSpeed: 0.01, stomperRest: 99 }); let jumped = false
      run(w, 4, {}, (c) => {
        const r = w.fight!.shocks.items[0]!
        // Close up, the jump has to start before the foot lands
        const until = r.on ? (Math.hypot(r.x, 20 - r.z) - r.r) / 14 : s.state === 'raise' ? 0.9 - s.time + (far - 1.5) / 14 : 9
        if (!jumped && until < lead) { jumped = true; c.jump = true }
      })
      if (jumped && w.player.hp === 100) safe++
    }
    process.stdout.write(`ring from ${far} m: jump window about ${(safe * 0.05).toFixed(2)} s\n`)
    expect(safe).toBeGreaterThanOrEqual(7)
  })
  it('the ring does not reach players on a platform', () => {
    const { w } = giant(-10, 0, -10, -16, 3, -10); w.fight!.shocks.fire(-10, 0, -10, DEFAULT_TUNING.shockRange); run(w, 1.2); expect(w.player.hp).toBe(100)
  })
  it.each([['across the room', 0, 0, -12, 0, 0, 20], ['up the ramp', 0, 0, 14, -19, 3, -15], ['up the stairs', 0, 0, 14, 20, 3, -15], ['around cover', 0, 0, -9, 0, 0, -1.5], ['past the pillars', 14, 0, -9, -12, 0, 17]])(
    'walks to you: %s', (_n, sx, sy, sz, px, py, pz) => {
      const { w } = giant(sx, sy, sz, px, py, pz)
      expect(run(w, 28, {}, () => w.player.hp < 100)).toBeLessThan(27)
    })
  it('has its weak point on the front only', () => {
    const aim = (behind: boolean) => {
      const { w, s } = giant(0, 0, 14, 0, 0, 20, { stomperSpeed: 0.01, shockDamage: 0 }); run(w, 1.5)
      if (behind) { w.player.teleport(0, 0, 8); run(w, 1 / STEP_HZ) }
      const hp = s.hp; run(w, 1 / STEP_HZ, { fire: true, yaw: behind ? Math.PI : 0, pitch: Math.atan2(1.5 - 1.62, 5) }); return hp - s.hp
    }
    expect(aim(false)).toBe(50); expect(aim(true)).toBe(20)
  })
  it('is rooted while it rears up, even with the player pushing and circling', () => {
    const { w, s } = giant(0, 0, 12, 0, 0, 20, { shockDamage: 0 }); let steps = 0, sx = 0, sz = 0, yaw = 0
    run(w, 8, { forward: 1, right: 0.5 }, (c) => {
      c.yaw = Math.atan2(w.player.x - s.x, w.player.z - s.z)     // keep running at it
      if (s.state !== 'raise') { steps = 0; return }
      if (steps++ === 0) { sx = s.x; sz = s.z; yaw = s.yaw }
      expect(Math.hypot(s.x - sx, s.z - sz)).toBeLessThan(0.002); expect(s.yaw).toBe(yaw)
    })
    expect(count(w, 'raise')).toBeGreaterThan(1)
  })
  it('carries its weak point up with it', () => {
    const { w, s } = giant(0, 0, 14, 0, 0, 20, { stomperSpeed: 0.01, shockDamage: 0 })
    run(w, 5, {}, () => s.state === 'raise' && s.time > 0.6)
    const core = tilted(1.5, 0.9, s.tilt); expect(core.y).toBeGreaterThan(2.2)
    const hp = s.hp; run(w, 1 / STEP_HZ, { fire: true, pitch: Math.atan2(core.y - 1.62, 6 - core.z) }); expect(hp - s.hp).toBe(50)
  })
  it('is solid to the player', () => {
    const { w, s } = giant(0, 0, 14, 0, 0, 20, { stomperSpeed: 0.01, shockDamage: 0 }); run(w, 0.3); run(w, 1.5, { forward: 1 })
    expect(w.player.z).toBeGreaterThan(s.z + 0.9)
  })
  it('can be shot and bumped into across its whole width, but not beyond', () => {
    for (const [side, hit] of [[1.3, true], [-1.3, true], [1.7, false]] as const) {
      const { w, s } = giant(0, 0, 14, side, 0, 20, { stomperSpeed: 0.01, shockDamage: 0 }); s.yaw = 0; run(w, 1 / STEP_HZ)
      s.yaw = 0; w.player.teleport(side, 0, 20); run(w, 1 / STEP_HZ, { fire: true, pitch: -0.05 }); expect(s.hp < 800, `side ${side}`).toBe(hit)
    }
  })
  it('never traps a player who runs around it', () => {
    const { w, s } = giant(0, 0, 14, 0, 0, 18, { shockDamage: 0 }); let still = 0, worst = 0, deepest = 9
    run(w, 20, { right: 1, forward: 0.6 }, (c) => {
      c.yaw = Math.atan2(w.player.x - s.x, w.player.z - s.z)
      deepest = Math.min(deepest, Math.hypot(w.player.x - s.x, w.player.z - s.z))
      still = Math.hypot(w.player.x - w.player.px, w.player.z - w.player.pz) * STEP_HZ < 0.5 ? still + 1 : 0; worst = Math.max(worst, still)
    })
    process.stdout.write(`circling a stomper: longest standstill ${(worst / STEP_HZ).toFixed(2)} s, closest ${deepest.toFixed(2)} m\n`)
    expect(deepest).toBeGreaterThan(1); w.player.vx = 0
    const x = w.player.x, z = w.player.z; run(w, 1, { back: 1 } as never, (c) => { c.yaw = Math.atan2(w.player.x - s.x, w.player.z - s.z); c.forward = -1 })
    expect(Math.hypot(w.player.x - x, w.player.z - z)).toBeGreaterThan(3)
  })
  it('two never stand inside each other', () => {
    const w = make({ health: 1e6 }); (w.fight as unknown as { pause: number }).pause = 1e9
    const [a, b] = w.fight!.stompers; a!.spawn(-1.5, 0, 8, w.tuning); b!.spawn(1.5, 0, 8, w.tuning); w.player.teleport(0, 0, 22); run(w, 8)
    expect(Math.hypot(a!.x - b!.x, a!.z - b!.z)).toBeGreaterThan(2.6)
  })
  it('only one attacks at a time', () => {
    const w = make({ health: 1e6 }); (w.fight as unknown as { pause: number }).pause = 1e9
    w.fight!.stompers.forEach((s, i) => s.spawn(-8 + i * 8, 0, 8, w.tuning)); let most = 0
    run(w, 14, {}, () => { most = Math.max(most, w.fight!.stompers.filter((s) => s.attacking).length) })
    expect(most).toBe(1); expect(count(w, 'stomp')).toBeGreaterThan(4)
  })
})

/** One ram and no waves. */
function bull(sx: number, sy: number, sz: number, px: number, py: number, pz: number, tuning = {}) {
  const w = make(tuning); (w.fight as unknown as { pause: number }).pause = 1e9
  w.player.teleport(px, py, pz)
  const r = w.fight!.rams[0]!; r.spawn(sx, sy, sz, w.tuning)
  return { w, r }
}
describe('ram', () => {
  it('hits a player who stays put, after a full warning', () => {
    const { w } = bull(0, 0, 6, 0, 0, 20); let rev = -1, i = 0
    run(w, 8, {}, () => { i++; if (rev < 0 && count(w, 'rev')) rev = i; return w.player.hp < 100 })
    expect(w.player.hp).toBe(70); expect((i - rev) / STEP_HZ).toBeGreaterThan(1.3)
  })
  it.each([2, 4, 8, 14, 22])('running sideways dodges it from %s m, even starting after it locks on', (far) => {
    for (const right of [-1, 1]) {
      let late = 0
      for (let wait = 0; wait < 1; wait += 0.05) {
        const { w, r } = bull(0, 0, 24 - far, 0, 0, 24, { ramRest: 99 }); let since = -1
        run(w, 5, {}, (c) => { if (r.state === 'aim' && r.time > 1 - 0.3 && since < 0) since = 0; if (since >= 0) { c.right = since >= wait ? right : 0; since += 1 / STEP_HZ } return since > 2.5 })
        expect(count(w, 'rush')).toBe(1)
        if (w.player.hp === 100) late = wait; else break
      }
      if (right === 1) process.stdout.write(`ram from ${far} m: can wait ${late.toFixed(2)} s after it locks\n`)
      expect(late).toBeGreaterThanOrEqual(0.05)
    }
  })
  it('goes exactly where the lane said', () => {
    const { w, r } = bull(3, 0, 4, 0, 0, 20); let yaw = 0, ox = 0, oz = 0, off = 0, seen = 0
    run(w, 6, { right: 1 }, () => {
      if (r.state === 'aim') { yaw = r.yaw; ox = r.x; oz = r.z }
      if (r.state === 'rush') { seen++; expect(r.yaw).toBe(yaw); off = Math.max(off, Math.abs((r.x - ox) * Math.cos(yaw) - (r.z - oz) * Math.sin(yaw))) }
    })
    expect(seen).toBeGreaterThan(20); expect(off).toBeLessThan(0.1)
  })
  it('crashes into walls with its nose still inside the room, then recovers', () => {
    const { w, r } = bull(0, 0, 12, 0, 0, 26, { rushDamage: 0 }); let nose = 0
    run(w, 9, {}, () => { nose = Math.max(nose, Math.abs(r.z + Math.cos(r.yaw) * 1.3), Math.abs(r.x + Math.sin(r.yaw) * 1.3) + 4) })
    expect(count(w, 'crash')).toBeGreaterThan(0); expect(nose).toBeLessThan(28.05); expect(count(w, 'rev')).toBeGreaterThan(1)
  })
  it('never charges at a player behind cover', () => {
    const { w, r } = bull(0, 0, -9, 0, 0, -1.5)
    run(w, 12, {}, () => { if (r.state === 'aim' && r.time < 0.01) expect(w.physics.sees(r.x, 0.8, r.z, w.player.x, 0.8, w.player.z)).toBe(true); return w.player.hp < 100 })
    expect(w.player.hp).toBeLessThan(100)
  })
  it.each([['across the room', 0, 0, -12, 0, 0, 20], ['up the ramp', 0, 0, 14, -19, 3, -15], ['up the stairs', 0, 0, 14, 20, 3, -15], ['past the pillars', 14, 0, -9, -12, 0, 17], ['from a corner', -20, 0, -25, 20, 0, 25], ['down from a platform', -20, 3, -16, 0, 0, 20]])(
    'gets to you: %s', (_n, sx, sy, sz, px, py, pz) => {
      const { w } = bull(sx, sy, sz, px, py, pz)
      expect(run(w, 26, {}, () => w.player.hp < 100)).toBeLessThan(25)
    })
  it('gets to a still player from anywhere to anywhere', () => {
    const spots = [[-12, 17], [12, 6.5], [0, -1.5], [-22.5, 26.5], [23, 0], [-7, 4], [8.5, 17], [-10, 8.5]] as const, late: string[] = []; let slowest = 0
    for (const [px, pz] of spots) for (const from of [[-20, 0, -25], [21, 0, 12], [0, 0, -12], [-12, 0, -4]] as const) {
      const { w } = bull(from[0], from[1], from[2], px, 0, pz), took = run(w, 40, {}, () => w.player.hp < 100)
      slowest = Math.max(slowest, took); if (took >= 40) late.push(`${from} to ${px},${pz}`)
    }
    process.stdout.write(`ram reaching a still player: slowest ${slowest.toFixed(1)} s\n`); expect(late).toEqual([])
  }, 60000)
  it('has its engine at the back only', () => {
    const shot = (behind: boolean) => {
      const { w, r } = bull(0, 0, 14, 0, 0, 20, { rushDamage: 0, ramWindup: 99 }); run(w, 1)
      if (behind) w.player.teleport(0, 0, 8)
      run(w, 1 / STEP_HZ); const hp = r.hp, gap = Math.abs(r.z - w.player.z) - (behind ? 1.7 : 1.3)
      run(w, 1 / STEP_HZ, { fire: true, yaw: behind ? Math.PI : 0, pitch: Math.atan2(0.95 - 1.62, gap) }); return hp - r.hp
    }
    expect(shot(false)).toBe(20); expect(shot(true)).toBe(50)
  })
  it('never traps or drags a player who hugs it', () => {
    for (const [forward, right] of [[1, 0.6], [1, 0], [1, -1]] as const) {
      const { w, r } = bull(0, 0, 10, 0, 0, 20, { rushDamage: 0 })
      run(w, 25, { forward, right }, (c) => { c.yaw = Math.atan2(w.player.x - r.x, w.player.z - r.z); expect(Math.abs(w.player.x)).toBeLessThan(24); expect(w.player.y).toBeGreaterThan(-0.1) })
      const x = w.player.x, z = w.player.z; run(w, 1, {}, (c) => { c.yaw = Math.atan2(w.player.x - r.x, w.player.z - r.z); c.forward = -1; c.right = 0.5 })
      expect(Math.hypot(w.player.x - x, w.player.z - z), `${forward},${right}`).toBeGreaterThan(2)
    }
  })
  it('no big machine can hold a player, in 90 messy close encounters', () => {
    const steer: [number, number][] = [[1, 0], [1, 0.3], [1, 0.6], [1, -1], [1, -0.3], [1, 1.5]]; let worst = 0
    for (let k = 0; k < 90; k++) {
      const rnd = (n: number) => { const v = Math.sin(k * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v) }
      const w = make({ rushDamage: 0, shockDamage: 0 }, k + 1); (w.fight as unknown as { pause: number }).pause = 1e9
      w.player.teleport(-8 + 16 * rnd(1), 0.05, 14 + 8 * rnd(2))
      const m = [w.fight!.rams, w.fight!.mortars, w.fight!.stompers][k % 3]![0]!; m.spawn(-6 + 12 * rnd(3), 0, -1 + 8 * rnd(4), w.tuning); let still = 0
      run(w, 12, {}, (c) => {
        const p = w.player; still = Math.hypot(p.x - p.px, p.z - p.pz) * STEP_HZ < 0.3 ? still + 1 : 0
        // Pushes at it until stopped for a moment, then tries to leave
        const [f, r] = still > 40 ? ([[-1, 0.5], [-1, -0.5], [0, 1], [0, -1]] as const)[Math.floor(still / 40) % 4]! : steer[k % 6]!
        c.forward = f; c.right = r; c.yaw = Math.atan2(p.x - m.x, p.z - m.z); worst = Math.max(worst, still)
        expect(Math.abs(p.x)).toBeLessThan(24); expect(Math.abs(p.z)).toBeLessThan(28); expect(p.y).toBeGreaterThan(-0.1)
      })
    }
    process.stdout.write(`close encounters: longest stop ${(worst / STEP_HZ).toFixed(2)} s\n`); expect(worst).toBeLessThan(130)
  }, 60000)
  it('cannot be stood on, and lets go of a player who lands on it', () => {
    const { w, r } = bull(0, 0, 10, 0, 0, 24, { ramWindup: 99 }); run(w, 0.7); w.player.teleport(r.x, 3, r.z); run(w, 1.2)
    expect(w.player.y).toBeLessThan(0.1); expect(Math.hypot(w.player.x - r.x, w.player.z - r.z)).toBeGreaterThan(1.1)
  })
  it('takes turns with the stomper', () => {
    const w = make({ health: 1e6 }); (w.fight as unknown as { pause: number }).pause = 1e9
    w.fight!.stompers[0]!.spawn(-8, 0, 8, w.tuning); w.fight!.rams.forEach((r, i) => r.spawn(4 + i * 6, 0, 4, w.tuning)); let most = 0
    run(w, 25, {}, () => { most = Math.max(most, [...w.fight!.stompers, ...w.fight!.rams].filter((m) => m.attacking).length) })
    expect(most).toBe(1); expect(count(w, 'stomp')).toBeGreaterThan(1); expect(count(w, 'rush')).toBeGreaterThan(1)
  })
})

/** One mortar and no waves. */
function gun(sx: number, sy: number, sz: number, px: number, py: number, pz: number, tuning = {}) {
  const w = make(tuning); (w.fight as unknown as { pause: number }).pause = 1e9
  w.player.teleport(px, py, pz)
  const m = w.fight!.mortars[0]!; m.spawn(sx, sy, sz, w.tuning)
  return { w, m }
}
describe('mortar', () => {
  it('hits a player who stays put, with every shell and a long warning', () => {
    const { w } = gun(0, 0, 4, 0, 0, 20, { mortarRest: 99 }); let load = -1, i = 0, first = -1
    run(w, 7, {}, () => { i++; if (load < 0 && count(w, 'load')) load = i; if (first < 0 && w.player.hp < 100) first = i })
    expect(w.player.hp).toBe(25); expect((first - load) / STEP_HZ).toBeGreaterThan(2.2); expect(count(w, 'shellLand')).toBe(3)
  })
  it('marks each spot for the full fall time and never moves the mark', () => {
    const { w } = gun(0, 0, 4, 0, 0, 20, { shellDamage: 0 }); const seen = new Map<string, number>()
    run(w, 7, { right: 1 }, () => { w.fight!.shells.items.forEach((s, i) => { if (s.on) { const k = `${i}:${s.x}:${s.z}`; seen.set(k, (seen.get(k) ?? 0) + 1) } }) })
    expect(seen.size).toBeGreaterThanOrEqual(3); for (const n of [...seen.values()].slice(0, 3)) expect(n / STEP_HZ).toBeGreaterThan(1.35)
  })
  it.each([0.3, 0.6, 0.9])('walking out of the first circle is easy, even %s s late', (wait) => {
    const { w } = gun(0, 0, 4, 0, 0, 20, { mortarShells: 1, mortarRest: 99 }); let since = -1
    run(w, 6, {}, (c) => { if (since < 0 && w.fight!.shells.items.some((s) => s.on)) since = 0; if (since >= 0) { c.right = since > wait ? 1 : 0; since += 1 / STEP_HZ } })
    expect(count(w, 'shellLand')).toBe(1); expect(w.player.hp).toBe(100)
  })
  it('catches a player who runs in a straight line less often than one who turns, never the other way round', () => {
    const hits = (turn: boolean) => { const { w } = gun(0, 0, -20, -20, 0, 24, { health: 1e4 }); run(w, 30, { forward: 1 }, (c) => { const k = w.tick / STEP_HZ; c.yaw = turn ? Math.floor(k / 0.7) * 2.1 : -Math.PI / 2 + Math.floor(k / 4) * Math.PI }); return count(w, 'hurt') }
    const straight = hits(false), turning = hits(true)
    process.stdout.write(`mortar over 30 s: ${straight} hits running straight, ${turning} hits changing direction\n`); expect(turning).toBeLessThanOrEqual(straight + 1)
  })
  it('shells you behind cover, but a floor above protects you', () => {
    const { w } = gun(0, 0, -20, 0, 0, -3.4); run(w, 6); expect(w.player.hp).toBeLessThan(100)
    const under = make(); (under.fight as unknown as { pause: number }).pause = 1e9; under.player.teleport(9, 0.05, -18); run(under, 0.2)
    const high = make(); (high.fight as unknown as { pause: number }).pause = 1e9; high.player.teleport(9, 3.05, -18); run(high, 0.2)
    under.fight!.shells.fire(0, 2, 20, under.player, 0, under.tuning); high.fight!.shells.fire(0, 2, 20, high.player, 0, high.tuning)
    expect(under.fight!.shells.items[0]!.y).toBeCloseTo(0, 1); expect(high.fight!.shells.items[0]!.y).toBeCloseTo(3, 1)
  })
  it('lays its marks along slopes', () => {
    const w = make(); (w.fight as unknown as { pause: number }).pause = 1e9; w.player.teleport(-19, 1.8, 2); run(w, 0.4)
    w.fight!.shells.fire(0, 2, 20, w.player, 0, w.tuning); const s = w.fight!.shells.items[0]!
    expect(s.slopeZ).toBeCloseTo(-3 / 8, 1); expect(Math.abs(s.slopeX)).toBeLessThan(0.05)
  })
  it('a Dash Jump over the blast is safe', () => {
    const w = make(); (w.fight as unknown as { pause: number }).pause = 1e9; run(w, 0.3)
    w.fight!.shells.fire(0, 2, 0, w.player, 0, w.tuning); run(w, 1); w.player.teleport(w.player.x, 2.4, w.player.z); w.player.vy = 7; run(w, 0.5); expect(count(w, 'shellLand')).toBe(1); expect(w.player.hp).toBe(100)
  })
  it('backs away and holds its fire up close', () => {
    const { w, m } = gun(0, 0, 14, 0, 0, 18); run(w, 2.5, {}, () => { if (m.state === 'load' && m.time < 0.01) expect(Math.hypot(m.x - w.player.x, m.z - w.player.z)).toBeGreaterThan(6.9) })
    expect(Math.hypot(m.x - w.player.x, m.z - w.player.z)).toBeGreaterThan(7)
    const chased = gun(0, 0, 14, 0, 0, 17); let near = 0
    run(chased.w, 5, { forward: 1 }, (c) => { const p = chased.w.player; c.yaw = Math.atan2(p.x - chased.m.x, p.z - chased.m.z); if (Math.hypot(p.x - chased.m.x, p.z - chased.m.z) < 3) near++ })
    expect(near).toBeGreaterThan(200); expect(count(chased.w, 'lob')).toBe(0)
  })
  it('has its cannon as the weak point, from base to muzzle and from every side', () => {
    for (const a of [0, 1.6, 3.14, 4.7]) for (const t of [-0.3, 0, 0.6]) {
      const { w, m } = gun(0, 0, 14, 0, 0, 20, { mortarSpeed: 0.001, mortarWindup: 99 }); run(w, 0.8); m.yaw = m.pyaw = a; run(w, 1 / STEP_HZ); m.yaw = a
      const f = CANNON.z + Math.sin(CANNON.tilt) * t, up = CANNON.y + Math.cos(CANNON.tilt) * t, hx = m.x + Math.sin(a) * f, hz = m.z + Math.cos(a) * f
      const hp = m.hp, gap = Math.hypot(hx - w.player.x, hz - w.player.z)
      run(w, 1 / STEP_HZ, { fire: true, yaw: Math.atan2(w.player.x - hx, w.player.z - hz), pitch: Math.atan2(up - 1.62, gap) }); expect(hp - m.hp, `from ${a} at ${t}`).toBe(50)
    }
  })
})

describe('waves', () => {
  it('never go quiet partway, however fast you are, and still pause between waves', () => {
    for (const wave of [2, 5, 9, 12]) for (const pace of [0.05, 0.4]) {
      const w = make({ health: 1e6, startWave: wave }), f = w.fight!
      let next = 0, quiet = 0, longest = 0, pause = 0, started = false, now = 0
      run(w, 90, {}, () => {
        now += 1 / STEP_HZ
        if (f.wave > wave) return true
        if (f.aliveCount) started = true
        // Destroys one machine every `pace` seconds, as soon as it stands
        if (now >= next) { const m = f.machines.find((x) => x.alive && x.time > 0.05); if (m) { m.damage(1e6); next = now + pace } }
        if (started && !f.aliveCount) { if (f.remaining) { quiet += 1 / STEP_HZ; longest = Math.max(longest, quiet) } else pause += 1 / STEP_HZ } else quiet = 0
      })
      expect(longest, `wave ${wave} at ${pace}`).toBeLessThan(0.05); expect(pause).toBeGreaterThan(2.3)
    }
  })
  it('come in groups that overlap, and keep coming for a player who only runs away', () => {
    const w = make({ health: 1e6, startWave: 5 }), f = w.fight!, total = threatOf(waveGroup(5)); run(w, 5)
    const first = f.fieldPoints; expect(first).toBeLessThan(total * 0.6); expect(first).toBeGreaterThan(total * 0.3)
    run(w, 6); expect(f.fieldPoints).toBe(first)
    run(w, 6); expect(f.fieldPoints).toBeGreaterThan(first); run(w, 16); expect(f.fieldPoints).toBe(total)
    const q = make({ health: 1e6, startWave: 5 }), g = q.fight!; run(q, 5); const n = g.machines.filter((m) => m.alive)
    while (g.fieldPoints > first * 0.5) n.pop()!.damage(1e6)
    const left = g.aliveCount; run(q, 0.1); expect(g.aliveCount).toBeGreaterThan(left)
  })
  it('spend their points exactly, in whole machines', () => {
    for (let n = 1; n <= 60; n++) {
      const g = waveGroup(n); expect(threatOf(g), `wave ${n}`).toBe(waveBudget(n))
      for (const v of Object.values(g)) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0) }
      if (n <= 16) process.stdout.write(`plan ${n} | ${g.scrapper} | ${g.gunner} | ${g.stomper} | ${g.ram} | ${g.mortar} | ${threatOf(g)} | +${n > 1 ? waveStep(n) : 0}\n`)
    }
  })
  it('ramp: steps keep growing, steep ones come every third wave and bring the new machines', () => {
    for (let n = 2; n <= 18; n++) {
      if (n === CYCLE_2) continue   // a new cycle starts a little below where the last one ended
      if (n % STEEP_EVERY === 0) expect(waveStep(n), `wave ${n}`).toBeGreaterThan(1.5 * waveStep(n - 1))
      if (n > 1 + STEEP_EVERY && (n < CYCLE_2 || n > CYCLE_2 + STEEP_EVERY)) expect(waveStep(n), `wave ${n}`).toBeGreaterThanOrEqual(waveStep(n - STEEP_EVERY) + (n < CYCLE_2 ? 1 : 0))
    }
    for (const kind of ['stomper', 'ram', 'mortar'] as const) {
      let n = 1; while (!waveGroup(n)[kind]) n++
      expect(n % STEEP_EVERY).toBe(0); expect(waveGroup(n)[kind]).toBe(1); expect(waveGroup(n + 1)[kind], `${kind} after its debut`).toBe(2)
    }
  })
  it('of cycle 2: every new machine comes on a steep wave, with at most three big kinds and 60% of the points for them', () => {
    for (const [kind, wave, many] of [['squib', 12, 3], ['lancer', 15, 2], ['magnet', 18, 1]] as const) { for (let n = 1; n < wave; n++) expect(waveGroup(n)[kind]).toBe(0); expect(waveGroup(wave)[kind]).toBe(many) }
    for (let n = CYCLE_2; n <= 18; n++) {
      const g = waveGroup(n), big = KINDS.filter((k) => ROLES[k] === 'heavy' && g[k]); expect(big.length, `wave ${n}`).toBeLessThanOrEqual(3); expect(g.kestrel).toBe(1)
      expect(big.reduce((sum, k) => sum + g[k] * THREAT[k], 0) / threatOf(g), `wave ${n}`).toBeLessThanOrEqual(0.6)
    }
    expect([10, 11, 12, 13, 14, 15, 16, 17, 18].map(waveBudget)).toEqual([62, 66, 78, 83, 88, 102, 107, 112, 128])
  })

  it('of cycle 3: still at most three big kinds and 60% of the points for them, and never weaker than the wave three before', () => {
    for (let n = 19; n <= 27; n++) {
      const g = waveGroup(n), big = KINDS.filter((k) => ROLES[k] === 'heavy' && g[k]); expect(big.length, `wave ${n}`).toBeLessThanOrEqual(3); expect(g.kestrel).toBe(1)
      expect(big.reduce((sum, k) => sum + g[k] * THREAT[k], 0) / threatOf(g), `wave ${n}`).toBeLessThanOrEqual(0.6)
      if (n > 21) expect(waveBudget(n), `wave ${n}`).toBeGreaterThan(waveBudget(n - 3))
    }
    expect([19, 20, 21, 22, 23, 24, 25, 26, 27].map(waveBudget)).toEqual([94, 99, 113, 115, 118, 127, 130, 134, 144])
  })

  it('bring the first mortar in wave 9, and can start later for testing', () => {
    expect(waveGroup(8).mortar).toBe(0); expect(waveGroup(9).mortar).toBe(1)
    const w = make({ startWave: 7 }); run(w, 2); expect(w.fight!.wave).toBe(7)
  })
  it('bring the first ram in wave 6', () => { expect(waveGroup(5).ram).toBe(0); expect(waveGroup(6).ram).toBe(1) })
  it('bring the first stomper in wave 3, with small machines around it', () => {
    expect(waveGroup(2).stomper).toBe(0); expect(waveGroup(3).stomper).toBe(1)
    const order = arrivalOrder(waveGroup(3)); expect(order[0]).not.toBe('stomper'); expect(order.at(-1)).not.toBe('stomper')
  })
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
    run(w, 6); run(w, 0.1, { special: true }); expect(count(w, 'throw')).toBe(2)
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
