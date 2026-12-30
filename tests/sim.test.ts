import { beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_TUNING } from '../src/content/tuning'
import { newCommand, type Command } from '../src/sim/command'
import { initPhysics, STEP_HZ } from '../src/sim/physics'
import { World } from '../src/sim/world'

beforeAll(() => initPhysics())

const make = (extra = {}, tuning = {}) => new World({ ...DEFAULT_TUNING, ...tuning }, { seed: 7, ...extra })
function run(w: World, seconds: number, cmd: Partial<Command> = {}, each?: () => void) {
  const c = { ...newCommand(), ...cmd }
  for (let i = 0; i < Math.round(seconds * STEP_HZ); i++) {
    w.step(c); c.jump = c.movement = c.reload = false; each?.()
  }
}
const count = (w: World, type: string) => w.events.items.slice(0, w.events.count).filter((e) => e.type === type).length

describe('movement', () => {
  it('rests on the floor without drifting or bouncing', () => {
    const w = make(); run(w, 1)
    expect(w.player.grounded).toBe(true)
    const y = w.player.y; let worst = 0
    run(w, 1, {}, () => { worst = Math.max(worst, Math.abs(w.player.y - y)) })
    expect(worst).toBeLessThan(0.005)
    expect(Math.abs(w.player.y)).toBeLessThan(0.05)
  })
  it('reaches run speed quickly and stops quickly', () => {
    const w = make(); run(w, 0.4); run(w, 0.4, { forward: 1 })
    expect(-w.player.vz).toBeGreaterThan(9); expect(-w.player.vz).toBeLessThanOrEqual(9.51)
    run(w, 0.5); expect(Math.hypot(w.player.vx, w.player.vz)).toBeLessThan(0.1)
  })
  it('is no faster diagonally', () => {
    const w = make(); run(w, 0.3); run(w, 0.8, { forward: 1, right: 1 })
    expect(Math.hypot(w.player.vx, w.player.vz)).toBeLessThanOrEqual(9.51)
  })
  it('has one jump by default; a second needs the upgrade', () => {
    for (const airJumps of [0, 1]) {
      const w = make({}, airJumps ? { airJumps } : {}); run(w, 0.5); const floor = w.player.y; let top = 0
      const see = () => { top = Math.max(top, w.player.y - floor) }
      run(w, 0.3, { jump: true }, see); run(w, 1.2, { jump: true }, see)
      expect(count(w, 'airjump')).toBe(airJumps)
      if (airJumps) expect(top).toBeGreaterThan(2.4); else { expect(top).toBeGreaterThan(1.4); expect(top).toBeLessThan(1.6) }
    }
  })
  it('dash lasts a full second on the ground and does not jump by itself', () => {
    const w = make(); w.player.teleport(-3, 0.05, 27); run(w, 0.3); const z = w.player.z, floor = w.player.y; let t = 0
    run(w, 1.2, { movement: true, forward: 1 }, () => { if (w.player.dashTimer > 0) { t++; expect(-w.player.vz).toBeCloseTo(DEFAULT_TUNING.dashJumpSpeed, 0) } expect(Math.abs(w.player.y - floor)).toBeLessThan(0.03) })
    process.stdout.write(`dash: ${(t / STEP_HZ).toFixed(2)} s, ${(z - w.player.z).toFixed(1)} m after 1.2 s\n`)
    expect(t / STEP_HZ).toBeCloseTo(1, 1); expect(count(w, 'leap')).toBe(0)
  })
  it.each([0.05, 0.5, 0.9])('jump cancels the dash %s s in and keeps its speed', (at) => {
    const w = make(); w.player.teleport(-3, 0.05, 27); run(w, 0.3)
    run(w, at, { movement: true }); run(w, 0.1, { jump: true })
    expect(count(w, 'leap')).toBe(1); expect(w.player.dashTimer).toBe(0); expect(w.player.grounded).toBe(false)
    expect(-w.player.vz).toBeGreaterThan(DEFAULT_TUNING.dashJumpSpeed - 0.5); run(w, 0.05, { jump: true }); expect(count(w, 'airjump')).toBe(0)
  })
  it('dash cooldown starts when the dash is over', () => {
    const w = make({}, { dashJumpSpeed: 10 }); run(w, 0.3); run(w, 1.05, { movement: true })
    expect(w.player.dashJumpCooldown).toBeGreaterThan(1.4); run(w, 1, { movement: true }); expect(count(w, 'dash')).toBe(1)
    run(w, 0.6); run(w, 0.1, { movement: true }); expect(count(w, 'dash')).toBe(2)
  })
  it('dash can be steered, falls off ledges and ends against a wall', () => {
    const w = make(); w.player.teleport(-10, 0.05, 24); run(w, 0.3); run(w, 0.1, { movement: true, forward: 1 }); run(w, 0.7, { right: 1 })
    expect(w.player.vx).toBeGreaterThan(DEFAULT_TUNING.dashJumpSpeed - 1); expect(Math.abs(w.player.vz)).toBeLessThan(2)
    const ledge = make(); ledge.player.teleport(-15, 3.05, -10); run(ledge, 0.3); run(ledge, 0.9, { movement: true, right: 1 }); expect(ledge.player.y).toBeLessThan(0.2)
    const wall = make(); wall.player.teleport(20, 0.05, 20); run(wall, 0.3); run(wall, 0.5, { movement: true, right: 1 }); expect(wall.player.dashTimer).toBe(0)
  })
  it('reports how high each jump gets you', () => {
    const top = (cmd: () => Partial<Command>[]) => { const w = make({}, { airJumps: 1 }); w.player.teleport(-3, 0.05, 26); run(w, 0.3); const f = w.player.y; let m = 0
      for (const c of cmd()) run(w, c.movement ? 0.2 : w.player.vy > 9 ? 0.48 : 0.335, c, () => { m = Math.max(m, w.player.y - f) }); return m }
    const one = top(() => [{ jump: true }, {}]), two = top(() => [{ jump: true }, { jump: true }, {}]), dash = top(() => [{ movement: true }, { jump: true }, {}]), dashTwo = top(() => [{ movement: true }, { jump: true }, { jump: true }, {}])
    process.stdout.write(`heights: jump ${one.toFixed(2)}, double ${two.toFixed(2)}, dash jump ${dash.toFixed(2)}, dash jump + second ${dashTwo.toFixed(2)} m\n`)
    let i = 0, land = 0
    const early = make(); early.player.teleport(-3, 0.05, 27); run(early, 0.3); const z2 = early.player.z; run(early, 0.1, { movement: true })
    run(early, 1.3, { jump: true }, () => { if (!land && ++i > 30 && early.player.grounded) land = z2 - early.player.z })
    process.stdout.write(`leap distance after a 0.1 s dash: ${land.toFixed(1)} m\n`)
    expect(two).toBeGreaterThan(2.9); expect(two).toBeLessThan(3.1)
    expect(Math.abs(dash - two)).toBeLessThan(0.15)
  })
  it('dash goes where the keys point, but only starts from the ground', () => {
    const w = make(); run(w, 0.3); const x = w.player.x; run(w, 0.3, { movement: true, right: 1 }); expect(w.player.x - x).toBeGreaterThan(4)
    const air = make(); run(air, 0.3); run(air, 0.15, { jump: true }); run(air, 0.1, { movement: true }); expect(count(air, 'dash')).toBe(0)
    run(air, 1); expect(count(air, 'dash')).toBe(0)
    const landing = make(); run(landing, 0.3); run(landing, 0.55, { jump: true }); expect(landing.player.grounded).toBe(false); run(landing, 0.25, { movement: true }); expect(count(landing, 'dash')).toBe(1)
  })
  it.each([['ramp', -19, 9], ['stairs', 21, 4]])('walks up the %s onto the platform', (_n, x, z) => {
    const w = make(); w.player.teleport(x, 0.05, z); run(w, 0.3)
    let slowest = 99, t = 0
    run(w, 1.7, { forward: 1 }, () => { if (++t > 60) slowest = Math.min(slowest, -w.player.vz) })
    expect(w.player.y).toBeGreaterThan(2.95)
    expect(slowest).toBeGreaterThan(8)
  })
  it('stays on the ramp and stairs going down', () => {
    for (const x of [-19, 19]) {
      const w = make(); w.player.teleport(x, 3.05, -7); run(w, 0.3)
      let air = 0
      run(w, 1.5, { forward: -1 }, () => { if (!w.player.grounded) air++ })
      expect(air).toBeLessThan(12); expect(w.player.y).toBeLessThan(0.1)
    }
  })
  it('cannot leave the room, even leaping into walls and corners', () => {
    for (const yaw of [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]) {
      const w = make({}, { dashJumpCooldown: 0, dashJumpSpeed: 45, runSpeed: 18 }); const c = newCommand()
      Object.assign(c, { yaw, forward: 1 })
      for (let i = 0; i < 6 * STEP_HZ; i++) { c.movement = true; c.jump = i % 100 === 0; w.step(c) }
      expect(Math.abs(w.player.x)).toBeLessThan(24); expect(Math.abs(w.player.z)).toBeLessThan(28)
      expect(w.player.y).toBeGreaterThan(-0.1)
    }
  })
})

describe('gun', () => {
  const aimed = () => { const w = make(); w.player.teleport(-3.5, 0.05, 9); run(w, 0.3); return w }
  it('hits exactly where the crosshair points', () => {
    const w = aimed(); run(w, 0.02, { fire: true, pitch: Math.atan2(1.0 - 1.62, 6) })
    expect(w.stats).toMatchObject({ shots: 1, hits: 1, weakHits: 0 })
  })
  it('deals bonus damage to the weak point', () => {
    const w = aimed(); run(w, 0.02, { fire: true })
    expect(w.stats.weakHits).toBe(1); expect(w.targets[0]!.hp).toBe(50)
  })
  it('destroys targets, which then come back', () => {
    const w = aimed(); run(w, 0.6, { fire: true, pitch: -0.05 })
    expect(w.stats.kills).toBe(1); expect(w.targets[0]!.alive).toBe(false)
    run(w, 1.7); expect(w.targets[0]!.alive).toBe(true); expect(w.targets[0]!.hp).toBe(100)
  })
  it.each([7, 10, 13.5])('fires at %s shots per second', (fireRate) => {
    const w = make({ endlessAmmo: true }, { fireRate }); run(w, 0.2); run(w, 10, { fire: true, yaw: Math.PI })
    expect(Math.abs(w.stats.shots - fireRate * 10)).toBeLessThanOrEqual(1)
  })
  it('empties the magazine, reloads and carries on', () => {
    const w = make(); run(w, 3.05, { fire: true, yaw: Math.PI })
    expect(w.stats.shots).toBe(30); expect(w.weapon.reloading).toBeGreaterThan(0)
    run(w, 1.2, { yaw: Math.PI }); expect(w.weapon.ammo).toBe(30)
  })
})
